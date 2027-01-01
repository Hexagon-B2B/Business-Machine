import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import { OPP_STAGES, oppStageLabel, normalizeOppStage } from '../constants'
import { Field, Actions, Badge, CompanySearchSelect } from '../ui'
import QuotationPanel from './QuotationPanel'
import { latestActiveQuote, removedItemsFromQuotes, quoteCustomerTotal, syncUpgradeQty, saveQuotation } from '../lib/quotations'


function emptyTransport() {
  return {
    from_location: '', to_location: '',
    pickup: { by: 'us', operator: '', cost: '' },
    send_to_office: { method: 'own', cost: '', notes: '' },
    packing: { needed: false, cost: '', done_by: 'us' },
    transporter: { name: '', cost: '' },
    destination_extra: { description: '', cost: '', notes: '' },
    customer_charge: '',
  }
}
function transportChargeItems(t) {
  const items = []
  function add(name, cost, vendor) {
    const c = Number(cost)
    if (!c || c <= 0 || Number.isNaN(c)) return
    items.push({
      id: 'tmp_' + Math.random().toString(36).slice(2, 9),
      line_type: 'charge',
      charge_kind: 'transport',
      product_name: name,
      quantity: 1,
      transfer_price: c,
      customer_price: c,
      vendor: vendor || '',
      billing: 'on_bill',
    })
  }
  const p = t.pickup || {}
  if (p.by === 'other') add('Pickup — ' + (p.operator || 'Other'), p.cost, p.operator)
  else if (Number(p.cost) > 0) add('Pickup — Us', p.cost)
  const s = t.send_to_office || {}
  if (s.method !== 'direct') add('Send to transporter office' + (s.method ? ' (' + s.method + ')' : ''), s.cost)
  const pk = t.packing || {}
  if (pk.needed) add('Packing' + (pk.done_by === 'transporter' ? ' (transporter)' : ''), pk.cost)
  const tr = t.transporter || {}
  add('Transport to destination' + (tr.name ? ' — ' + tr.name : ''), tr.cost, tr.name)
  const de = t.destination_extra || {}
  if ((de.description || '').trim() || Number(de.cost) > 0) add('Destination extra — ' + ((de.description || 'Exceptional').trim()), de.cost)
  const sum = items.reduce((n, it) => n + Number(it.transfer_price), 0)
  const chargeRaw = t.customer_charge
  const charge = chargeRaw !== '' && chargeRaw != null && !Number.isNaN(Number(chargeRaw)) ? Number(chargeRaw) : sum
  if (items.length && sum > 0 && Math.abs(charge - sum) > 0.009) {
    const ratio = charge / sum
    items.forEach(it => { it.customer_price = Math.round(Number(it.transfer_price) * ratio * 100) / 100 })
  }
  return items
}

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
      transport: { ...emptyTransport(), ...(opportunity.metadata?.transport || {}) },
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
    const isTransport = (row.metadata?.deal_type === 'transport')
    const meta = {
      ...(row.metadata || {}),
      transport: isTransport ? (row.transport || emptyTransport()) : (row.metadata?.transport || null),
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
    if (isTransport) {
      const items = transportChargeItems(row.transport || emptyTransport())
      if (items.length) {
        const latest = latestActiveQuote(quotesForOrder())
        const qOpts = {
          opportunityId: row.id,
          companyId: row.company_id,
          status: 'draft',
          items,
        }
        if (latest && String(latest.status || '') === 'draft') qOpts.updateQuoteId = latest.id
        const { error: qErr } = await saveQuotation(qOpts)
        if (qErr) setFlash('Saved deal. Quote lines failed: ' + (qErr.message || ''))
        else {
          const total = items.reduce((n, it) => n + Number(it.customer_price || 0), 0)
          await supabase.from('opportunities').update({ deal_size: total }).eq('id', row.id)
          setRow(r => r ? { ...r, deal_size: total } : r)
          await refreshQuotes()
          setFlash('Saved — transport costs written as quote charges')
        }
      } else setFlash('Saved')
    } else setFlash('Saved')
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
      created_at: editingDispatch ? ((list.find(d => d.id === editingDispatch) || {}).created_at || new Date().toISOString()) : new Date().toISOString(),
    }
    const next = editingDispatch ? list.map(d => d.id === editingDispatch ? entry : d) : [...list, entry]
    const meta = { ...(row.metadata || {}), dispatches: next }
    const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', row.id)
    setDispatchBusy(false)
    if (error) { setFlash(error.message); return }
    setRow(r => ({ ...r, metadata: meta }))
    setEditingDispatch(null)
    setDispatchForm({ label: '', location: '', invoice_no: '', invoice_date: '', invoice_id: '', dc_no: '', dc_date: '', dispatched_date: '', transport_cost: '', other_cost: '', notes: '', lines: {}, dispatch_type: 'courier', awb_no: '', office_name: '', operator_name: '', other_specify: '' })
    setFlash(editingDispatch ? 'Dispatch updated' : 'Dispatch saved')
    if (onSaved) onSaved()
  }

  function openEditDispatch(d) {
    const lines = {}
    for (const ln of (d.lines || [])) lines[ln.item_id] = ln.qty
    setEditingDispatch(d.id)
    setDispatchForm({
      label: d.label || '', location: d.location || '', invoice_no: d.invoice_no || '', invoice_date: d.invoice_date || '',
      invoice_id: d.invoice_id || '', dc_no: d.dc_no || '', dc_date: d.dc_date || '', dispatched_date: d.dispatched_date || '',
      transport_cost: d.transport_cost ?? '', other_cost: d.other_cost ?? '', notes: d.notes || '', lines,
      dispatch_type: d.dispatch_type || 'courier', awb_no: d.awb_no || '', office_name: d.office_name || '',
      operator_name: d.operator_name || '', other_specify: d.other_specify || '',
    })
  }

  async function saveDispatchInvoice(id, invoice_no, invoice_date) {
    if (!row?.id) return
    const list = (row.metadata?.dispatches || []).map(d => d.id === id
      ? { ...d, invoice_no: (invoice_no || '').trim(), invoice_date: invoice_date || null }
      : d)
    const meta = { ...(row.metadata || {}), dispatches: list }
    const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', row.id)
    if (error) { setFlash(error.message); return }
    setRow(r => ({ ...r, metadata: meta }))
    setFlash('Invoice saved on this dispatch')
    if (onSaved) onSaved()
  }

  async function removeDispatch(id) {
    if (!row?.id) return
    const list = (row.metadata?.dispatches || []).filter(d => d.id !== id)
    const meta = { ...(row.metadata || {}), dispatches: list }
    const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', row.id)
    if (error) { setFlash(error.message); return }
    setRow(r => ({ ...r, metadata: meta }))
    if (onSaved) onSaved()
  }

  async function softDeleteOpportunity() {
    if (!row?.id) return
    if (!window.confirm('Move this opportunity to Trash?')) return
    setSaving(true)
    const { error } = await supabase.from('opportunities').update({ state: 'deleted', deleted_at: new Date().toISOString() }).eq('id', row.id)
    setSaving(false)
    if (error) { setFlash(error.message); return }
    if (close) close()
    if (onSaved) onSaved()
  }

  if (!row) return <div className="loading" style={{ padding: 24 }}>Loading…</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{row.name || 'Opportunity'}</div>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
            {opportunity?.companies?.name || opportunity?.companies?.legal_name || 'Company'}
          </div>
          <div style={{ fontSize: 12, color: '#64748b' }}>{oppStageLabel(stage)} · Deal details · Quotations{(opportunity?.metadata?.deal_type === 'rental') ? ' · Rental (' + ({ monthly: 'Monthly', quarterly: 'Quarterly', half_year: 'Half year' }[opportunity.metadata.rental_cycle] || 'Monthly') + ')' : ''}{(opportunity?.metadata?.deal_type === 'transport') ? ' · Transport' : ''}</div>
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
        {row.metadata?.deal_type === 'transport' && (
          <div style={{ margin: '8px 0 14px', padding: 12, background: '#fff', border: '1px solid #99f6e4', borderRadius: 10 }}>
            <div style={{ fontWeight: 800, color: '#0f766e', marginBottom: 10 }}>Transport stages</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="From location">
                <input className="input" value={row.transport?.from_location || ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), from_location: e.target.value } }))} />
              </Field>
              <Field label="To location">
                <input className="input" value={row.transport?.to_location || ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), to_location: e.target.value } }))} />
              </Field>
            </div>
            <div style={{ fontWeight: 700, fontSize: 13, margin: '6px 0 4px' }}>1. Pickup</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <Field label="By">
                <select className="input" value={row.transport?.pickup?.by || 'us'} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), pickup: { ...(r.transport?.pickup || {}), by: e.target.value } } }))}>
                  <option value="us">Us</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              {(row.transport?.pickup?.by || 'us') === 'other' && (
                <Field label="Operator">
                  <input className="input" value={row.transport?.pickup?.operator || ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), pickup: { ...(r.transport?.pickup || {}), operator: e.target.value } } }))} />
                </Field>
              )}
              <Field label="Cost (transfer price)">
                <input className="input" type="number" value={row.transport?.pickup?.cost ?? ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), pickup: { ...(r.transport?.pickup || {}), cost: e.target.value } } }))} />
              </Field>
            </div>
            <div style={{ fontWeight: 700, fontSize: 13, margin: '6px 0 4px' }}>2. Send to transporter office</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="How">
                <select className="input" value={row.transport?.send_to_office?.method || 'own'} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), send_to_office: { ...(r.transport?.send_to_office || {}), method: e.target.value } } }))}>
                  <option value="own">Own vehicle</option>
                  <option value="porter">Porter</option>
                  <option value="other">Other</option>
                  <option value="direct">Direct from client (skip)</option>
                </select>
              </Field>
              <Field label="Cost (transfer price)">
                <input className="input" type="number" disabled={(row.transport?.send_to_office?.method || '') === 'direct'} value={row.transport?.send_to_office?.cost ?? ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), send_to_office: { ...(r.transport?.send_to_office || {}), cost: e.target.value } } }))} />
              </Field>
            </div>
            <div style={{ fontWeight: 700, fontSize: 13, margin: '6px 0 4px' }}>3. Packing</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
              <Field label="Needed">
                <select className="input" value={row.transport?.packing?.needed ? 'yes' : 'no'} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), packing: { ...(r.transport?.packing || {}), needed: e.target.value === 'yes' } } }))}>
                  <option value="no">No</option>
                  <option value="yes">Yes</option>
                </select>
              </Field>
              {row.transport?.packing?.needed && (
                <>
                  <Field label="Cost (transfer price)">
                    <input className="input" type="number" value={row.transport?.packing?.cost ?? ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), packing: { ...(r.transport?.packing || {}), cost: e.target.value } } }))} />
                  </Field>
                  <Field label="Done by">
                    <select className="input" value={row.transport?.packing?.done_by || 'us'} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), packing: { ...(r.transport?.packing || {}), done_by: e.target.value } } }))}>
                      <option value="us">Us</option>
                      <option value="transporter">Transporter</option>
                    </select>
                  </Field>
                </>
              )}
            </div>
            <div style={{ fontWeight: 700, fontSize: 13, margin: '6px 0 4px' }}>4. Transporter to destination</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Transporter name">
                <input className="input" value={row.transport?.transporter?.name || ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), transporter: { ...(r.transport?.transporter || {}), name: e.target.value } } }))} />
              </Field>
              <Field label="Cost (transfer price)">
                <input className="input" type="number" value={row.transport?.transporter?.cost ?? ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), transporter: { ...(r.transport?.transporter || {}), cost: e.target.value } } }))} />
              </Field>
            </div>
            <div style={{ fontWeight: 700, fontSize: 13, margin: '6px 0 4px' }}>5. Additional cost at destination (exceptional)</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Description">
                <input className="input" value={row.transport?.destination_extra?.description || ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), destination_extra: { ...(r.transport?.destination_extra || {}), description: e.target.value } } }))} />
              </Field>
              <Field label="Cost (transfer price)">
                <input className="input" type="number" value={row.transport?.destination_extra?.cost ?? ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), destination_extra: { ...(r.transport?.destination_extra || {}), cost: e.target.value } } }))} />
              </Field>
            </div>
            <Field label="Customer charge (leave blank to use sum of costs)">
              <input className="input" type="number" value={row.transport?.customer_charge ?? ''} onChange={e => setRow(r => ({ ...r, transport: { ...(r.transport || emptyTransport()), customer_charge: e.target.value } }))} />
            </Field>
            <div style={{ fontSize: 11, color: '#64748b' }}>Saving writes these costs as quotation charge lines (transfer price). Existing quote math and P&L rules apply.</div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Stage">
            <select
              className="input"
              value={stage || 'requirement'}
              onChange={e => setRow({ ...row, stage: e.target.value })}
              style={{ color: '#0f172a', background: '#fff' }}
            >
              {OPP_STAGES.map(s => (
                <option key={s} value={s}>{oppStageLabel(s) || s}</option>
              ))}
            </select>
            <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {OPP_STAGES.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRow({ ...row, stage: s })}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 8,
                    border: s === stage ? '2px solid #1d4ed8' : '1px solid #cbd5e1',
                    background: s === stage ? '#dbeafe' : '#ffffff',
                    color: '#0f172a',
                    fontSize: 12,
                    fontWeight: s === stage ? 700 : 500,
                    cursor: 'pointer',
                    lineHeight: 1.2,
                  }}
                >
                  {oppStageLabel(s) || s}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
              Click a stage button (or use the list) to move this opportunity, then Save deal details.
            </div>
          </Field>
          <Field label="Deal size"><input className="input" type="number" value={row.deal_size ?? ''} onChange={e => setRow({ ...row, deal_size: e.target.value })} /></Field>
        </div>
        {stage === 'lost' && (
          <Field label="Lost reason *">
            <input className="input" required value={row.lost_reason || ''} onChange={e => setRow({ ...row, lost_reason: e.target.value })} />
          </Field>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Expected close">
            <input className="input" type="date" value={String(row.expected_close || '').slice(0, 10)} onChange={e => setRow({ ...row, expected_close: e.target.value })} />
          </Field>
          <Field label="Next action due">
            <input className="input" type="date" value={String(row.next_action_due || '').slice(0, 10)} onChange={e => setRow({ ...row, next_action_due: e.target.value })} />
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
            {contactOptions.map(c => (
              <option key={c.id} value={c.id}>{c.full_name}{c.job_title ? ` · ${c.job_title}` : ''}</option>
            ))}
          </select>
          {!contactOptions.length && (
            <div style={{ fontSize: 12, color: '#b45309', marginTop: 6 }}>No contacts on this company yet. Open the company and add a contact first.</div>
          )}
        </Field>
        {(stage === 'confirmed' || stage === 'approved' || stage === 'won') && (
          <div style={{ marginTop: 8 }}>
            <Field label={stage === 'won' ? 'Purchase order no *' : 'Purchase order no'}>
              <input className="input" required={stage === 'won'} value={row.purchase_order_no || ''} onChange={e => setRow({ ...row, purchase_order_no: e.target.value })} placeholder={stage === 'confirmed' ? 'Optional — enter PO if received' : (stage === 'approved' ? 'Optional on DC — enter if the PO has arrived' : '')} />
            </Field>
            {(stage === 'won' || (row.metadata && row.metadata.deal_type === 'rental')) && <div style={{ marginTop: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>{(row.metadata && row.metadata.deal_type === 'rental') ? 'Rental invoices (one per billing cycle, same PO)' : 'Invoices (one PO can have several)'}</div>
                <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => setRow(r => ({ ...r, invoices: [...(r.invoices || []), { id: 'inv_' + Math.random().toString(36).slice(2, 8), invoice_no: '', invoice_date: '', generated: false }] }))}>+ Add invoice</button>
              </div>
              {(row.metadata && row.metadata.deal_type === 'rental') && (
                <div style={{ fontSize: 12, color: '#475569', marginBottom: 8, padding: '6px 8px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6 }}>
                  Rental · {({ monthly: 'Monthly', quarterly: 'Quarterly', half_year: 'Half year' }[row.metadata.rental_cycle] || 'Monthly')}. Build the billing schedule from Rental billing in the left menu. Each billed period is its own P&L line under this PO. To-bill periods stay off P&L.
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <input type="checkbox" checked={!!(row.metadata && row.metadata.rental_complete)} onChange={e => setRow(r => ({ ...r, metadata: { ...(r.metadata || {}), rental_complete: e.target.checked } }))} />
                    Complete end bill generated
                  </label>
                </div>
              )}
              {(row.invoices || []).map((inv, idx) => (
                <div key={inv.id || idx} style={{ display: 'grid', gridTemplateColumns: '1fr 160px auto', gap: 8, marginBottom: 8, alignItems: 'end' }}>
                  <Field label={idx === 0 ? 'Invoice no' : `Invoice no ${idx + 1}`}>
                    <input className="input" value={inv.invoice_no || ''} onChange={e => setRow(r => ({ ...r, invoices: (r.invoices || []).map(x => x.id === inv.id ? { ...x, invoice_no: e.target.value } : x) }))} />
                  </Field>
                  <Field label="Invoice date">
                    <input className="input" type="date" value={String(inv.invoice_date || '').slice(0, 10)} onChange={e => setRow(r => ({ ...r, invoices: (r.invoices || []).map(x => x.id === inv.id ? { ...x, invoice_date: e.target.value } : x) }))} />
                  </Field>
                  <button type="button" className="btn" style={{ fontSize: 12, color: '#991b1b', marginBottom: 2 }} disabled={(row.invoices || []).length <= 1} onClick={() => setRow(r => ({ ...r, invoices: (r.invoices || []).filter(x => x.id !== inv.id) }))}>Remove</button>
                </div>
              ))}
            </div>}
          </div>
        )}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 8 }}>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} style={{ background: '#0d9488', borderColor: '#0f766e', color: '#fff', fontWeight: 700 }}>
            {saving ? 'Saving...' : 'Save deal details'}
          </button>
        </div>
      </form>

      {(() => {
        const quotes = quotesForOrder()
        const latest = latestActiveQuote(quotes)
        const removed = removedItemsFromQuotes(quotes)
        const active = (latest?.quotation_items || []).filter(it => (it.line_type || 'product') === 'product' || it.line_type === 'upgrade' || it.line_type === 'charge')
        return (
          <div style={{ marginTop: 16, padding: 14, border: '1px solid #e2e8f0', borderRadius: 10, background: '#fff' }}>
            <div style={{ fontWeight: 800, marginBottom: 4 }}>Order lines (latest quote{latest ? ` v${latest.version || 1}` : ''})</div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>
              PO, invoice and dispatch use only these lines and quantities from the latest quote. Removed lines are kept below and are not in the total.
            </div>
            {!active.length ? (
              <div style={{ fontSize: 12, color: '#94a3b8' }}>No active lines yet.</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, marginBottom: 8 }}>
                <thead><tr><th style={{ textAlign: 'left', padding: 4 }}>Item</th><th style={{ textAlign: 'left', padding: 4 }}>Type</th><th style={{ textAlign: 'right', padding: 4 }}>Qty</th></tr></thead>
                <tbody>
                  {active.map(it => {
                    const products = active.filter(p => (p.line_type || 'product') === 'product')
                    const parent = it.line_type === 'upgrade'
                      ? (products.find(p => String(p.id) === String(it.parent_id)) || (products.length === 1 ? products[0] : null))
                      : null
                    const qty = parent ? (Number(parent.quantity) || 1) : (it.quantity ?? 1)
                    return (
                    <tr key={it.id}>
                      <td style={{ padding: 4 }}>{[it.brand, it.product_name].filter(Boolean).join(' · ') || 'Item'}</td>
                      <td style={{ padding: 4, color: '#64748b' }}>{it.line_type || 'product'}</td>
                      <td style={{ padding: 4, textAlign: 'right', fontWeight: 700 }}>{qty}</td>
                    </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
            <div style={{ marginTop: 12, padding: 10, background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: '#64748b', marginBottom: 6 }}>Removed items — not in total, PO, invoice or dispatch</div>
                {removed.length === 0 && (
                  <div style={{ fontSize: 12, color: '#94a3b8' }}>No removed lines. A line appears here when it was on an earlier version, or was dropped or changed on the latest quote.</div>
                )}
                {stage === 'won' && <div style={{ fontSize: 12, color: '#b45309', marginBottom: 6 }}>Reinstate is locked — opportunity is Won.</div>}
                {removed.map(it => (
                  <div key={it._identity || it.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 0', borderTop: '1px solid #e2e8f0' }}>
                    <div style={{ fontSize: 12 }}>
                      <span style={{ textDecoration: 'line-through', color: '#64748b' }}>{[it.brand, it.product_name].filter(Boolean).join(' · ') || 'Item'}</span>
                      <span style={{ marginLeft: 8, color: '#94a3b8' }}>qty {it.quantity ?? 1} · from v{it._from_version || 1}</span>
                    </div>
                    {stage === 'won' ? (
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Locked</span>
                    ) : (
                      <button type="button" className="btn" style={{ fontSize: 12 }} disabled={reinstateBusy} onClick={() => reinstateItem(it)} title="Adds this line back as a new line, with the quantity and details from the version it was removed from. Does not overwrite existing lines.">Reinstate</button>
                    )}
                  </div>
                ))}
              </div>
          </div>
        )
      })()}

      {(stage === 'approved' || stage === 'won') && (
        <div style={{ marginTop: 16, padding: 14, border: '1px solid #bbf7d0', borderRadius: 10, background: '#f0fdf4' }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>
            {stage === 'approved' ? 'Dispatch on DC (Approved)' : 'Dispatch on Invoice (Won)'}
          </div>
          <div style={{ fontSize: 12, color: '#166534', marginBottom: 10 }}>
            {stage === 'approved'
              ? 'Goods go out on a Delivery Challan. Enter the DC number and date. Invoice is asked only when the stage is Won.'
              : 'Won means invoiced. If a DC was entered on Approved, add the invoice on that dispatch below. If you came here directly, add a dispatch with the invoice.'}
            {' '}Quantities are from the latest quote only.
          </div>
          {productLinesForDispatch().length === 0 ? (
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 10 }}>No quotation product lines yet — add a quote first.</div>
          ) : (
            <div style={{ marginBottom: 12, padding: 10, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', marginBottom: 6, textTransform: 'uppercase' }}>Quote lines · remaining</div>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead><tr><th style={{ textAlign: 'left', padding: 4 }}>Product</th><th style={{ textAlign: 'right', padding: 4 }}>Quoted</th><th style={{ textAlign: 'right', padding: 4 }}>Remaining</th></tr></thead>
                <tbody>
                  {productLinesForDispatch().map(p => (
                    <tr key={p.id}>
                      <td style={{ padding: 4 }}>{[p.brand, p.product_name].filter(Boolean).join(' · ')}</td>
                      <td style={{ padding: 4, textAlign: 'right' }}>{p.total}</td>
                      <td style={{ padding: 4, textAlign: 'right', fontWeight: 700, color: p.remaining > 0 ? '#065f46' : '#94a3b8' }}>{p.remaining}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(row.metadata?.dispatches || []).length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', marginBottom: 6, textTransform: 'uppercase' }}>Dispatch summary</div>
              {(row.metadata?.dispatches || []).map(d => (
                <div key={d.id} style={{ background: '#fff', border: '1px solid #bbf7d0', borderRadius: 8, padding: 10, marginBottom: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{d.label}{d.location ? <span style={{ fontWeight: 500, color: '#475569' }}> · {d.location}</span> : null}</div>
                      <div style={{ fontSize: 12, color: '#475569', marginTop: 4, display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
                        {d.dc_no ? <span>DC {d.dc_no}</span> : <span>{stage === 'approved' ? 'No DC #' : ''}</span>}
                        {d.dc_date ? <span>DC date {String(d.dc_date).slice(0, 10)}</span> : null}
                        {d.invoice_no ? <span>Invoice {d.invoice_no}</span> : (stage === 'won' && !d.dc_no ? <span>No invoice #</span> : null)}
                        {d.invoice_date ? <span>Invoice date {String(d.invoice_date).slice(0, 10)}</span> : null}
                        {d.dispatched_date ? <span>Dispatched {String(d.dispatched_date).slice(0, 10)}</span> : null}
                        {d.dispatch_type === 'courier' && d.awb_no ? <span>Courier · AWB {d.awb_no}</span> : null}
                        {d.dispatch_type === 'office' && d.office_name ? <span>Office · {d.office_name}</span> : null}
                        {d.dispatch_type === 'logistic' && d.operator_name ? <span>Logistic · {d.operator_name}</span> : null}
                        {d.dispatch_type === 'other' && d.other_specify ? <span>Other · {d.other_specify}</span> : null}
                      </div>
                      <div style={{ fontSize: 12, marginTop: 6 }}>{(d.lines || []).map(ln => `${ln.product_name || 'Item'} × ${ln.qty}`).join(' · ') || 'No product lines'}</div>
                      <div style={{ fontSize: 12, color: '#0f172a', marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: '4px 14px' }}>
                        <span>Transport: {d.transport_cost != null && d.transport_cost !== '' ? '₹' + Number(d.transport_cost).toLocaleString('en-IN') : '—'}</span>
                        <span>Other cost: {d.other_cost != null && d.other_cost !== '' ? '₹' + Number(d.other_cost).toLocaleString('en-IN') : '—'}</span>
                      </div>
                      {d.notes ? <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>Notes: {d.notes}</div> : null}
                      {stage === 'won' && (
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8, alignItems: 'end' }}>
                          <Field label="Invoice no">
                            <input className="input" defaultValue={d.invoice_no || ''} id={'invno_' + d.id} />
                          </Field>
                          <Field label="Invoice date">
                            <input className="input" type="date" defaultValue={String(d.invoice_date || '').slice(0, 10)} id={'invdt_' + d.id} />
                          </Field>
                          <button type="button" className="btn primary" style={{ fontSize: 12, minHeight: 36 }} onClick={() => {
                            const no = document.getElementById('invno_' + d.id)?.value || ''
                            const dt = document.getElementById('invdt_' + d.id)?.value || ''
                            saveDispatchInvoice(d.id, no, dt)
                          }}>Save invoice</button>
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                      <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => openEditDispatch(d)}>Edit</button>
                      <button type="button" className="btn" style={{ fontSize: 12, color: '#991b1b' }} onClick={() => removeDispatch(d.id)}>Remove</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          <form onSubmit={addDispatch} style={{ marginTop: 10, padding: 12, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13 }}>{editingDispatch ? 'Edit dispatch' : 'Add dispatch'}</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Dispatch label *"><input className="input" value={dispatchForm.label} onChange={e => setDispatchForm(f => ({ ...f, label: e.target.value }))} /></Field>
              <Field label="Location"><input className="input" value={dispatchForm.location} onChange={e => setDispatchForm(f => ({ ...f, location: e.target.value }))} /></Field>
              {stage === 'approved' ? (
                <>
                  <Field label="Delivery challan no"><input className="input" value={dispatchForm.dc_no || ''} placeholder="DC number" onChange={e => setDispatchForm(f => ({ ...f, dc_no: e.target.value }))} /></Field>
                  <Field label="DC date"><input className="input" type="date" value={dispatchForm.dc_date || ''} onChange={e => setDispatchForm(f => ({ ...f, dc_date: e.target.value }))} /></Field>
                </>
              ) : (
                <>
                  {((row.invoices || []).filter(i => (i.invoice_no || '').trim()).length <= 1) ? (
                    <Field label="Invoice">
                      <input className="input" readOnly value={((row.invoices || []).find(i => (i.invoice_no || '').trim()) || {}).invoice_no || 'Enter invoice on the deal above'} />
                    </Field>
                  ) : (
                    <Field label="Invoice *">
                      <select className="input" value={dispatchForm.invoice_id} onChange={e => setDispatchForm(f => ({ ...f, invoice_id: e.target.value }))}>
                        <option value="">— Select invoice —</option>
                        {(row.invoices || []).filter(i => (i.invoice_no || '').trim()).map(i => (
                          <option key={i.id} value={i.id}>{i.invoice_no}{i.invoice_date ? ' · ' + String(i.invoice_date).slice(0, 10) : ''}</option>
                        ))}
                      </select>
                    </Field>
                  )}
                  <Field label="Delivery challan no (optional)"><input className="input" value={dispatchForm.dc_no || ''} placeholder="Only if a DC was used" onChange={e => setDispatchForm(f => ({ ...f, dc_no: e.target.value }))} /></Field>
                  <Field label="DC date (optional)"><input className="input" type="date" value={dispatchForm.dc_date || ''} onChange={e => setDispatchForm(f => ({ ...f, dc_date: e.target.value }))} /></Field>
                </>
              )}
              <Field label="Dispatch type">
                <select className="input" value={dispatchForm.dispatch_type || 'courier'} onChange={e => setDispatchForm(f => ({ ...f, dispatch_type: e.target.value }))}>
                  <option value="courier">Courier</option>
                  <option value="office">Office</option>
                  <option value="logistic">Logistic APPs</option>
                  <option value="other">Other</option>
                </select>
              </Field>
              {dispatchForm.dispatch_type === 'courier' && <Field label="AWB no"><input className="input" value={dispatchForm.awb_no || ''} onChange={e => setDispatchForm(f => ({ ...f, awb_no: e.target.value }))} /></Field>}
              {dispatchForm.dispatch_type === 'office' && <Field label="Name"><input className="input" value={dispatchForm.office_name || ''} onChange={e => setDispatchForm(f => ({ ...f, office_name: e.target.value }))} /></Field>}
              {dispatchForm.dispatch_type === 'logistic' && <Field label="Operator name"><input className="input" value={dispatchForm.operator_name || ''} onChange={e => setDispatchForm(f => ({ ...f, operator_name: e.target.value }))} /></Field>}
              {dispatchForm.dispatch_type === 'other' && <Field label="Specify"><input className="input" value={dispatchForm.other_specify || ''} onChange={e => setDispatchForm(f => ({ ...f, other_specify: e.target.value }))} /></Field>}
              <Field label="Dispatched date"><input className="input" type="date" value={dispatchForm.dispatched_date || ''} onChange={e => setDispatchForm(f => ({ ...f, dispatched_date: e.target.value }))} /></Field>
              <Field label="Transport cost"><input className="input" type="number" value={dispatchForm.transport_cost} onChange={e => setDispatchForm(f => ({ ...f, transport_cost: e.target.value }))} /></Field>
              <Field label="Other cost"><input className="input" type="number" value={dispatchForm.other_cost} onChange={e => setDispatchForm(f => ({ ...f, other_cost: e.target.value }))} /></Field>
              <Field label="Notes"><input className="input" value={dispatchForm.notes} onChange={e => setDispatchForm(f => ({ ...f, notes: e.target.value }))} /></Field>
            </div>
            {productLinesForDispatch().map(p => (
              <div key={p.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8 }}>
                <span style={{ fontSize: 13 }}>{p.product_name} <span style={{ color: '#64748b' }}>(remaining {p.remaining})</span></span>
                <input className="input" style={{ width: 90 }} type="number" min={0} max={p.remaining} placeholder="Qty" value={dispatchForm.lines[p.id] ?? ''} onChange={e => setDispatchForm(f => ({ ...f, lines: { ...f.lines, [p.id]: e.target.value } }))} />
              </div>
            ))}
            <div style={{ marginTop: 10 }}>
              <button type="submit" className="btn primary" disabled={dispatchBusy}>{dispatchBusy ? 'Saving…' : (editingDispatch ? 'Save dispatch' : 'Add dispatch')}</button>
              {editingDispatch && <button type="button" className="btn" style={{ marginLeft: 8 }} onClick={() => { setEditingDispatch(null); setDispatchForm({ label: '', location: '', invoice_no: '', invoice_date: '', invoice_id: '', dc_no: '', dc_date: '', dispatched_date: '', transport_cost: '', other_cost: '', notes: '', lines: {}, dispatch_type: 'courier', awb_no: '', office_name: '', operator_name: '', other_specify: '' }) }}>Cancel</button>}
            </div>
          </form>
        </div>
      )}

      {showQuote && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>2. Quotations</div>
          <QuotationPanel
            onQuotesChange={(list) => { setLiveQuotes(list || []); refreshQuotes() }}
            opportunity={{
              ...row,
              _contacts: contactOptions,
              primary_contact_name: (contactOptions.find(c => String(c.id) === String(row.primary_contact_id)) || {}).full_name || '',
            }}
            onTotalChange={(total) => { if (total != null) setRow(r => ({ ...r, deal_size: total })) }}
          />
        </div>
      )}
    </div>
  )
}

export default OpportunityDetail

