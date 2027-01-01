import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import { OPP_STAGES, oppStageLabel, normalizeOppStage } from '../constants'
import { Field, Actions, Badge, CompanySearchSelect } from '../ui'
import QuotationPanel from './QuotationPanel'
import { latestActiveQuote, removedItemsFromQuotes, quoteCustomerTotal, syncUpgradeQty, saveQuotation } from '../lib/quotations'

export function OpportunityDetail({ opportunity, contacts = [], onClose, onSaved, goCompany, onBack, onCopied }) {
  const close = onClose || onBack
  const [row, setRow] = useState(null)
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState('')
  const [showQuote, setShowQuote] = useState(true)
  const [loadedContacts, setLoadedContacts] = useState([])
  const [dispatchForm, setDispatchForm] = useState({
    label: '', location: '', invoice_no: '', invoice_date: '', invoice_id: '', dc_no: '', dc_date: '', dispatched_date: '',
    transport_cost: '', other_cost: '', notes: '', lines: {},
    dispatch_type: 'courier', awb_no: '', office_name: '', operator_name: '', other_specify: '',
  })
  const [editingDispatch, setEditingDispatch] = useState(null)
  const [dispatchBusy, setDispatchBusy] = useState(false)
  const [liveQuotes, setLiveQuotes] = useState([])
  const [reinstateBusy, setReinstateBusy] = useState(false)
  const [copyOpen, setCopyOpen] = useState(false)
  const [copyName, setCopyName] = useState('')
  const [copyBusy, setCopyBusy] = useState(false)
  const [copyCompanyId, setCopyCompanyId] = useState('')
  const [copyContactId, setCopyContactId] = useState('')
  const [copyContacts, setCopyContacts] = useState([])

  async function refreshQuotes() {
    if (!opportunity?.id) { setLiveQuotes([]); return }
    const { data } = await supabase.from('opportunities').select('id, metadata, deal_size').eq('id', opportunity.id).maybeSingle()
    let quotes = Array.isArray(data?.metadata?.quotes) ? data.metadata.quotes : []
    let qtyFixed = false
    quotes = quotes.map(q => {
      const items = syncUpgradeQty(q.quotation_items || [])
      const dirty = items.some((it, i) => it !== (q.quotation_items || [])[i])
      if (dirty) qtyFixed = true
      return dirty ? { ...q, quotation_items: items } : q
    })
    if (qtyFixed && data) {
      const meta = { ...(data.metadata || {}), quotes }
      await supabase.from('opportunities').update({ metadata: meta }).eq('id', opportunity.id)
    }
    setLiveQuotes(quotes)
    if (data) {
      setRow(r => r ? { ...r, metadata: { ...(r.metadata || {}), ...(data.metadata || {}), quotes }, deal_size: data.deal_size ?? r.deal_size } : r)
    }
  }

  useEffect(() => {
    if (!opportunity) { setRow(null); setLiveQuotes([]); return }
    setRow({
      ...opportunity,
      stage: normalizeOppStage(opportunity.stage) || opportunity.stage,
      name: opportunity.name || '',
      deal_size: opportunity.deal_size ?? '',
      expected_close: opportunity.expected_close_date || opportunity.expected_close || '',
      next_action: opportunity.metadata?.next_action || opportunity.next_action || '',
      next_action_due: opportunity.metadata?.next_action_due || opportunity.next_action_due || '',
      solution: opportunity.pain_points || opportunity.metadata?.solution || opportunity.solution || '',
      primary_contact_id: opportunity.primary_contact_id || '',
      lost_reason: opportunity.lost_reason || '',
      purchase_order_no: opportunity.metadata?.purchase_order_no || opportunity.purchase_order_no || '',
      invoice_no: opportunity.metadata?.invoice_no || opportunity.invoice_no || '',
      invoice_date: opportunity.metadata?.invoice_date || opportunity.invoice_date || '',
      invoices: (Array.isArray(opportunity.metadata?.invoices) && opportunity.metadata.invoices.length)
        ? opportunity.metadata.invoices.map(i => ({ id: i.id || ('inv_' + Math.random().toString(36).slice(2, 8)), invoice_no: i.invoice_no || '', invoice_date: i.invoice_date || '' }))
        : [{ id: 'inv_1', invoice_no: opportunity.metadata?.invoice_no || opportunity.invoice_no || '', invoice_date: (opportunity.metadata?.invoice_date || opportunity.invoice_date || '') }],
    })
  }, [opportunity?.id])

  useEffect(() => { refreshQuotes() }, [opportunity?.id])

  useEffect(() => {
    const companyId = opportunity?.company_id
    if (!companyId) { setLoadedContacts([]); return }
    if (Array.isArray(contacts) && contacts.length > 0) { setLoadedContacts([]); return }
    let cancelled = false
    ;(async () => {
      let data = null
      let res = await supabase.from('contacts').select('id, full_name, job_title, role, email, contact_status, company_id, metadata').eq('company_id', companyId)
      if (res.error) {
        ;({ data } = await supabase.from('contacts').select('id, full_name, job_title, role, email, company_id, metadata').eq('company_id', companyId))
      } else {
        data = res.data
      }
      if (cancelled) return
      const rows = (data || []).filter(c => {
        const st = (c.contact_status || 'active').toLowerCase()
        return st === 'active' || !c.contact_status
      })
      setLoadedContacts(rows)
    })()
    return () => { cancelled = true }
  }, [opportunity?.company_id, opportunity?.id, contacts])

  const contactOptions = (Array.isArray(contacts) && contacts.length > 0)
    ? contacts
    : (Array.isArray(opportunity?._contacts) && opportunity._contacts.length > 0)
      ? opportunity._contacts
      : loadedContacts
  const stage = normalizeOppStage(row?.stage) || row?.stage || 'requirement'

  async function saveDeal(e) {
    e?.preventDefault?.()
    if (!row?.id || saving) return
    if (!(row.primary_contact_id || '').trim()) {
      setFlash('Primary contact is required — select the person this quotation / deal is addressed to.')
      return
    }
    const stageNorm = normalizeOppStage(row.stage) || row.stage
    if (stageNorm === 'won' && !(row.purchase_order_no || '').trim()) {
      setFlash('Purchase order no is required when stage is Won (1 opportunity = 1 PO).')
      return
    }
    const wonInvoices = (row.invoices || []).filter(i => (i.invoice_no || '').trim())
    if (stageNorm === 'won' && !wonInvoices.length) {
      setFlash('Invoice number is required on the opportunity before Won. Enter it above — it is copied to the dispatch.')
      return
    }
    if (stageNorm === 'won' && (row.metadata?.dispatches || []).length) {
      const missing = (row.metadata.dispatches || []).filter(d => !(d.invoice_no || '').trim())
      if (wonInvoices.length > 1 && missing.length) {
        setFlash('Each dispatch needs an invoice. Pick one from the dropdown on the dispatch.')
        return
      }
    }
    setSaving(true)
    const meta = {
      ...(row.metadata || {}),
      next_action: row.next_action || null,
      next_action_due: row.next_action_due || null,
      solution: row.solution || null,
      purchase_order_no: (stageNorm === 'won' || stageNorm === 'approved' || stageNorm === 'confirmed') ? ((row.purchase_order_no || '').trim() || null) : (row.metadata?.purchase_order_no || null),
      invoices: (stageNorm === 'won' || row.metadata?.deal_type === 'rental')
        ? (row.invoices || []).filter(i => (i.invoice_no || '').trim() || i.invoice_date).map(i => ({ id: i.id, invoice_no: (i.invoice_no || '').trim(), invoice_date: i.invoice_date || null, generated: !!(i.invoice_no || '').trim() }))
        : (row.metadata?.invoices || []),
      rental_complete: row.metadata?.deal_type === 'rental' ? !!row.metadata?.rental_complete : (row.metadata?.rental_complete || false),
      invoice_no: stageNorm === 'won' ? (((row.invoices || []).find(i => (i.invoice_no || '').trim()) || {}).invoice_no || (row.invoice_no || '')).trim() || null : (row.metadata?.invoice_no || null),
      invoice_date: stageNorm === 'won' ? (((row.invoices || []).find(i => (i.invoice_no || '').trim()) || {}).invoice_date || row.invoice_date || null) : (row.metadata?.invoice_date || null),
    }
    if (stageNorm === 'won' && wonInvoices.length === 1) {
      const only = wonInvoices[0]
      meta.dispatches = (meta.dispatches || row.metadata?.dispatches || []).map(d => ({
        ...d,
        invoice_no: (d.invoice_no || '').trim() || only.invoice_no,
        invoice_date: d.invoice_date || only.invoice_date || null,
      }))
    }
    const payload = {
      name: row.name,
      stage: stageNorm,
      deal_size: row.deal_size != null && row.deal_size !== '' ? Number(row.deal_size) : null,
      expected_close_date: row.expected_close || null,
      primary_contact_id: row.primary_contact_id || null,
      pain_points: row.solution || null,
      lost_reason: stageNorm === 'lost' ? (row.lost_reason || null) : null,
      metadata: meta,
    }
    let { error } = await supabase.from('opportunities').update(payload).eq('id', row.id)
    if (error && /expected_close_date|column/i.test(error.message)) {
      payload.expected_close = payload.expected_close_date
      delete payload.expected_close_date
      ;({ error } = await supabase.from('opportunities').update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (error) { setFlash(error.message); return }
    if (stageNorm === 'won' && row.company_id) {
      const billed = String(meta.invoice_date || new Date().toISOString()).slice(0, 10)
      await supabase.from('companies').update({ last_billed_at: billed }).eq('id', row.company_id)
    }
    setFlash('Saved')
    if (onSaved) onSaved()
  }

  function quotesForOrder() {
    return liveQuotes.length ? liveQuotes : (row?.metadata?.quotes || [])
  }

  function productLinesForDispatch() {
    const latest = latestActiveQuote(quotesForOrder())
    if (!latest) return []
    const items = (latest.quotation_items || []).filter(it => (it.line_type || 'product') === 'product')
    const usedById = {}
    const usedByName = {}
    for (const d of (row.metadata?.dispatches || [])) {
      if (editingDispatch && d.id === editingDispatch) continue
      for (const ln of (d.lines || [])) {
        const qty = Number(ln.qty) || 0
        const id = String(ln.item_id || '')
        if (id) usedById[id] = (usedById[id] || 0) + qty
        const name = String(ln.product_name || '').trim().toLowerCase()
        if (name) usedByName[name] = (usedByName[name] || 0) + qty
      }
    }
    return items.map(it => {
      const total = Number(it.quantity) || 1
      const name = String(it.product_name || '').trim().toLowerCase()
      const used = usedById[String(it.id)] || (name ? usedByName[name] : 0) || 0
      const remaining = Math.max(0, total - used)
      return { id: String(it.id), product_name: it.product_name || 'Item', brand: it.brand || '', total, remaining }
    })
  }

  function cleanLine(src, id, parentId) {
    return {
      id,
      parent_id: parentId,
      line_type: src.line_type || 'product',
      product_name: src.product_name || '',
      specification: src.specification || '',
      brand: src.brand || '',
      model_part_no: src.model_part_no || '',
      vendor: src.vendor || '',
      quantity: Number(src.quantity) || 1,
      transfer_price: src.transfer_price ?? src.cost_price ?? '',
      customer_price: src.customer_price ?? src.unit_price ?? '',
      margin_pct: src.margin_pct ?? '',
      min_margin_pct: src.min_margin_pct ?? '',
      billing: src.billing || 'on_bill',
      charge_kind: src.charge_kind || '',
      notes: src.notes || '',
      optionality: src.optionality === 'optional' ? 'optional' : 'mandatory',
      gst_pct: src.gst_pct ?? '',
    }
  }

  async function reinstateItem(item) {
    if (stage === 'won') { setFlash('Reinstate is locked — opportunity is Won.'); return }
    if (!row?.id || reinstateBusy || !item) return
    setReinstateBusy(true)
    const { data: opp, error: loadErr } = await supabase.from('opportunities').select('id, metadata').eq('id', row.id).single()
    if (loadErr || !opp) { setReinstateBusy(false); setFlash(loadErr?.message || 'Could not load opportunity'); return }
    const meta = { ...(opp.metadata || {}) }
    const quotes = Array.isArray(meta.quotes) ? meta.quotes.slice() : []
    const latest = latestActiveQuote(quotes)
    if (!latest) { setReinstateBusy(false); setFlash('No quotation to reinstate into.'); return }
    const items = [...(latest.quotation_items || [])]
    const newId = 'li_' + Math.random().toString(36).slice(2, 10)
    const restored = cleanLine(item, newId, null)
    items.push(restored)
    const source = quotes.find(q => q.id === item._from_quote_id)
    if (source && (item.line_type || 'product') === 'product') {
      for (const up of (source.quotation_items || [])) {
        if (up.line_type !== 'upgrade' || String(up.parent_id) !== String(item.id)) continue
        const upId = 'li_' + Math.random().toString(36).slice(2, 10)
        const copy = cleanLine(up, upId, newId)
        copy.quantity = restored.quantity
        items.push(copy)
      }
    }
    const synced = syncUpgradeQty(items)
    const total = quoteCustomerTotal(synced)
    const updatedQuotes = quotes.map(q => q.id === latest.id
      ? { ...q, quotation_items: synced, total_value: total, updated_at: new Date().toISOString() }
      : q)
    meta.quotes = updatedQuotes
    const { error } = await supabase.from('opportunities').update({ metadata: meta, deal_size: total }).eq('id', row.id)
    setReinstateBusy(false)
    if (error) { setFlash(error.message); return }
    setRow(r => ({ ...r, metadata: meta, deal_size: total }))
    setLiveQuotes(updatedQuotes)
    setFlash('Added back as a new line (qty ' + restored.quantity + ' from v' + (item._from_version || 1) + '). Did not change existing lines.')
    if (onSaved) onSaved()
  }

  function openCopy() {
    setCopyName('Copy of ' + (row?.name || 'opportunity'))
    setCopyCompanyId(row?.company_id || '')
    setCopyContactId(row?.primary_contact_id || '')
    setCopyOpen(true)
  }
  useEffect(() => {
    if (!copyOpen || !copyCompanyId) { setCopyContacts([]); return }
    let cancelled = false
    ;(async () => {
      let data = null
      let res = await supabase.from('contacts').select('id, full_name, job_title, role, contact_status').eq('company_id', copyCompanyId)
      if (res.error) {
        ;({ data } = await supabase.from('contacts').select('id, full_name, job_title, role').eq('company_id', copyCompanyId))
      } else {
        data = res.data
      }
      if (cancelled) return
      const rows = (data || []).filter(c => {
        const st = (c.contact_status || 'active').toLowerCase()
        return st === 'active' || !c.contact_status
      })
      setCopyContacts(rows)
      if (copyContactId && !rows.some(c => c.id === copyContactId)) setCopyContactId('')
    })()
    return () => { cancelled = true }
  }, [copyOpen, copyCompanyId])


  async function copyAsNew() {
    if (!row?.id || copyBusy) return
    const name = (copyName || '').trim()
    if (!name) { setFlash('Enter a name for the new opportunity.'); return }
    setCopyBusy(true)
    const quotes = quotesForOrder()
    const latest = latestActiveQuote(quotes)
    const companyId = copyCompanyId || row.company_id
    if (!companyId) { setCopyBusy(false); setFlash('Choose a company for the new opportunity.'); return }
    const payload = {
      company_id: companyId,
      name,
      stage: latest ? 'quotation' : 'requirement',
      deal_size: latest?.total_value ?? null,
      requirement_description: row.requirement_description || opportunity?.requirement_description || name,
      pain_points: row.solution || null,
      primary_contact_id: copyContactId || null,
      state: 'active',
      metadata: { solution: row.solution || null, copied_from: row.id },
    }
    let { data: created, error } = await supabase.from('opportunities').insert(payload).select('id, name, company_id, stage').single()
    if (error && /primary_contact|column/i.test(error.message || '')) {
      delete payload.primary_contact_id
      ;({ data: created, error } = await supabase.from('opportunities').insert(payload).select('id, name, company_id, stage').single())
    }
    if (error || !created) { setCopyBusy(false); setFlash(error?.message || 'Could not copy opportunity'); return }
    if (latest) {
      const items = syncUpgradeQty((latest.quotation_items || []).map(it => ({ ...it })))
      const { error: qErr } = await saveQuotation({
        opportunityId: created.id,
        companyId: created.company_id,
        status: 'draft',
        validity_date: latest.validity_date,
        delivery_tat: latest.delivery_tat,
        payment_terms: latest.payment_terms,
        transport_terms: latest.transport_terms,
        delivery_location: latest.delivery_location,
        special_terms: latest.special_terms,
        notes: latest.notes,
        items,
      })
      if (qErr) { setCopyBusy(false); setFlash('Opportunity copied, quote failed: ' + (qErr.message || '')); return }
    }
    setCopyBusy(false)
    setCopyOpen(false)
    setFlash('Copied as new: ' + name + '. Original is unchanged.')
    if (onCopied) onCopied(created)
    else if (onSaved) onSaved()
  }

  async function addDispatch(e) {
    e.preventDefault()
    if (saving) return
    if (!row?.id || dispatchBusy) return
    if (!(dispatchForm.label || '').trim()) { setFlash(stage === 'approved' ? 'Dispatch label is required (e.g. Site A / DC 1).' : 'Dispatch label is required (e.g. Site A / Invoice 1).'); return }
    const lines = []
    for (const [itemId, qtyStr] of Object.entries(dispatchForm.lines || {})) {
      const qty = Number(qtyStr)
      if (!qty || qty <= 0) continue
      const pl = productLinesForDispatch().find(p => p.id === itemId)
      if (pl && qty > pl.remaining) { setFlash(`Qty for ${pl.product_name} exceeds remaining (${pl.remaining}).`); return }
      lines.push({ item_id: itemId, product_name: pl?.product_name || '', qty })
    }
    if (!lines.length) { setFlash('Enter qty on at least one product.'); return }
    setDispatchBusy(true)
    const list = Array.isArray(row.metadata?.dispatches) ? row.metadata.dispatches.slice() : []
    const oppInvoices = (row.invoices || []).filter(i => (i.invoice_no || '').trim())
    let invNo = ''
    let invDate = null
    if (stage === 'won') {
      if (!oppInvoices.length) { setDispatchBusy(false); setFlash('Enter the invoice on the opportunity first. It is copied to the dispatch.'); return }
      if (oppInvoices.length === 1) {
        invNo = oppInvoices[0].invoice_no
        invDate = oppInvoices[0].invoice_date || null
      } else {
        const picked = oppInvoices.find(i => i.id === dispatchForm.invoice_id) || oppInvoices.find(i => i.invoice_no === dispatchForm.invoice_no)
        if (!picked) { setDispatchBusy(false); setFlash('Select which invoice this dispatch is for.'); return }
        invNo = picked.invoice_no
        invDate = picked.invoice_date || null
      }
    }
    const entry = {
      id: editingDispatch || ('dsp_' + Math.random().toString(36).slice(2, 10)),
      label: dispatchForm.label.trim(),
      location: (dispatchForm.location || '').trim(),
      dc_no: (dispatchForm.dc_no || '').trim(),
      dc_date: dispatchForm.dc_date || null,
      invoice_no: invNo,
      invoice_date: invDate,
      invoice_id: dispatchForm.invoice_id || '',
      dispatched_date: dispatchForm.dispatched_date || null,
      transport_cost: dispatchForm.transport_cost !== '' ? Number(dispatchForm.transport_cost) : null,
      other_cost: dispatchForm.other_cost !== '' ? Number(dispatchForm.other_cost) : null,
      notes: (dispatchForm.notes || '').trim(),
      dispatch_type: dispatchForm.dispatch_type || 'courier',
      awb_no: (dispatchForm.awb_no || '').trim(),
      office_name: (dispatchForm.office_name || '').trim(),
      operator_name: (dispatchForm.operator_name || '').trim(),
      other_specify: (dispatchForm.other_specify || '').trim(),
      lines,
    }
    if (editingDispatch) {
      const idx = list.findIndex(d => d.id === editingDispatch)
      if (idx >= 0) list[idx] = entry
      else list.push(entry)
    } else list.push(entry)
    const meta = { ...(row.metadata || {}), dispatches: list }
    const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', row.id)
    setDispatchBusy(false)
    if (error) { setFlash(error.message); return }
    setRow(r => ({ ...r, metadata: meta }))
    setDispatchForm({
      label: '', location: '', invoice_no: '', invoice_date: '', invoice_id: '', dc_no: '', dc_date: '', dispatched_date: '',
      transport_cost: '', other_cost: '', notes: '', lines: {},
      dispatch_type: 'courier', awb_no: '', office_name: '', operator_name: '', other_specify: '',
    })
    setEditingDispatch(null)
    setFlash(editingDispatch ? 'Dispatch updated' : 'Dispatch added')
    if (onSaved) onSaved()
  }

  function startEditDispatch(d) {
    setEditingDispatch(d.id)
    const lines = {}
    for (const ln of (d.lines || [])) lines[String(ln.item_id)] = String(ln.qty)
    setDispatchForm({
      label: d.label || '',
      location: d.location || '',
      invoice_no: d.invoice_no || '',
      invoice_date: d.invoice_date || '',
      invoice_id: d.invoice_id || '',
      dc_no: d.dc_no || '',
      dc_date: d.dc_date || '',
      dispatched_date: d.dispatched_date || '',
      transport_cost: d.transport_cost != null ? String(d.transport_cost) : '',
      other_cost: d.other_cost != null ? String(d.other_cost) : '',
      notes: d.notes || '',
      lines,
      dispatch_type: d.dispatch_type || 'courier',
      awb_no: d.awb_no || '',
      office_name: d.office_name || '',
      operator_name: d.operator_name || '',
      other_specify: d.other_specify || '',
    })
  }

  async function softDeleteOpportunity() {
    if (!row?.id) return
    if (!confirm('Move this opportunity to Deleted items? You can restore it later.')) return
    const { error } = await supabase.from('opportunities').update({ state: 'deleted' }).eq('id', row.id)
    if (error) { setFlash(error.message); return }
    if (onSaved) onSaved()
    if (close) close()
  }

  if (!row) return <div className="loading">Loading…</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 600 }}>{opportunity?.companies?.name || 'Opportunity'}</div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{row.name || 'Opportunity'}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={openCopy}>Copy as new</button>
          {goCompany && row.company_id && (
            <button type="button" className="btn" onClick={() => goCompany(row.company_id)}>Open company</button>
          )}
          <button type="button" className="btn" onClick={() => setShowQuote(s => !s)}>{showQuote ? 'Hide quotations' : 'Show quotations'}</button>
          {close && <button type="button" className="btn" onClick={close}>← Back to list</button>}
          <button type="button" className="btn" style={{ color: '#b91c1c' }} onClick={softDeleteOpportunity}>Delete → Trash</button>
        </div>
      </div>

      {flash && <div className="notice" style={{ marginBottom: 10 }}>{flash}</div>}
      {copyOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 80, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => !copyBusy && setCopyOpen(false)}>
          <div className="card" style={{ width: 480, maxWidth: '96vw', padding: 16 }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>Copy as new opportunity</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>Choose the company and primary contact. Latest quote is copied as a new draft with a new number. PO, invoice and dispatch are not copied. The original is not changed.</div>
            <Field label="New opportunity name">
              <input className="input" value={copyName} onChange={e => setCopyName(e.target.value)} />
            </Field>
            <Field label="Company *">
              <CompanySearchSelect
                value={copyCompanyId}
                onChange={id => { setCopyCompanyId(id); setCopyContactId('') }}
                required
              />
            </Field>
            <Field label="Primary contact">
              <select className="input" value={copyContactId} onChange={e => setCopyContactId(e.target.value)}>
                <option value="">— Select primary contact —</option>
                {copyContacts.map(c => (
                  <option key={c.id} value={c.id}>{c.full_name}{c.job_title ? ` · ${c.job_title}` : ''}</option>
                ))}
              </select>
              {copyCompanyId && !copyContacts.length && (
                <div style={{ fontSize: 12, color: '#b45309', marginTop: 6 }}>No active contacts on this company. You can still copy; add a contact later.</div>
              )}
            </Field>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="btn" disabled={copyBusy} onClick={() => setCopyOpen(false)}>Cancel</button>
              <button type="button" className="btn primary" disabled={copyBusy} onClick={copyAsNew}>{copyBusy ? 'Copying…' : 'Save as new'}</button>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={saveDeal} className="card" style={{ padding: 14, marginBottom: 14, borderLeft: '4px solid #0d9488', background: '#f0fdfa' }}>
        <div style={{ fontWeight: 800, marginBottom: 10, color: '#0f766e' }}>1. Deal details</div>
        <Field label="Company">
          <input className="input" value={opportunity?.companies?.name || opportunity?.companies?.legal_name || ''} readOnly tabIndex={-1} style={{ background: '#fff', color: '#0f172a', fontWeight: 700 }} />
        </Field>
        <Field label="Deal name">
          <input className="input" value={row.name || ''} readOnly tabIndex={-1} style={{ background: '#fff', color: '#0f172a', fontWeight: 600 }} />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Stage">
            <select className="input" value={row.stage || 'requirement'} onChange={e => setRow({ ...row, stage: e.target.value })}>
              {OPP_STAGES.map(s => <option key={s} value={s}>{oppStageLabel(s)}</option>)}
            </select>
          </Field>
          <Field label="Deal size">
            <input className="input" type="number" value={row.deal_size ?? ''} onChange={e => setRow({ ...row, deal_size: e.target.value })} />
          </Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Expected close">
            <input className="input" type="date" value={row.expected_close || ''} onChange={e => setRow({ ...row, expected_close: e.target.value })} />
          </Field>
          <Field label="Next action due">
            <input className="input" type="date" value={row.next_action_due || ''} onChange={e => setRow({ ...row, next_action_due: e.target.value })} />
          </Field>
        </div>
        <Field label="Next action">
          <input className="input" value={row.next_action || ''} onChange={e => setRow({ ...row, next_action: e.target.value })} />
        </Field>
        <Field label="Solution">
          <textarea className="input" rows={2} value={row.solution || ''} onChange={e => setRow({ ...row, solution: e.target.value })} />
        </Field>
        <Field label="Primary contact *">
          <select className="input" required value={row.primary_contact_id || ''} onChange={e => setRow({ ...row, primary_contact_id: e.target.value })}>
            <option value="">— Select primary contact —</option>
            {contactOptions.map(c => <option key={c.id} value={c.id}>{c.full_name}{c.job_title ? ` · ${c.job_title}` : ''}</option>)}
          </select>
        </Field>
        <Field label="Purchase order no">
          <input className="input" value={row.purchase_order_no || ''} onChange={e => setRow({ ...row, purchase_order_no: e.target.value })} />
        </Field>
        <Field label="Invoices">
          {(row.invoices || []).map((inv, idx) => (
            <div key={inv.id} style={{ display: 'grid', gridTemplateColumns: '1fr 140px auto', gap: 8, marginBottom: 6 }}>
              <input className="input" placeholder="Invoice no" value={inv.invoice_no || ''} onChange={e => {
                const next = (row.invoices || []).slice()
                next[idx] = { ...next[idx], invoice_no: e.target.value }
                setRow({ ...row, invoices: next })
              }} />
              <input className="input" type="date" value={inv.invoice_date || ''} onChange={e => {
                const next = (row.invoices || []).slice()
                next[idx] = { ...next[idx], invoice_date: e.target.value }
                setRow({ ...row, invoices: next })
              }} />
              <button type="button" className="btn" onClick={() => setRow({ ...row, invoices: (row.invoices || []).filter((_, i) => i !== idx) })}>×</button>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => setRow({ ...row, invoices: [...(row.invoices || []), { id: 'inv_' + Math.random().toString(36).slice(2, 8), invoice_no: '', invoice_date: '' }] })}>+ Invoice</button>
        </Field>
        {stage === 'lost' && (
          <Field label="Lost reason">
            <input className="input" value={row.lost_reason || ''} onChange={e => setRow({ ...row, lost_reason: e.target.value })} />
          </Field>
        )}
        <Actions saving={saving} onCancel={() => {}} label="Save deal" />
      </form>

      {showQuote && (
        <div style={{ marginBottom: 14 }}>
          <QuotationPanel
            opportunityId={row.id}
            companyId={row.company_id}
            quotes={liveQuotes}
            onRefresh={refreshQuotes}
            onTotalChange={(total) => { if (total != null) setRow(r => ({ ...r, deal_size: total })) }}
          />
        </div>
      )}
    </div>
  )
}

export default OpportunityDetail
