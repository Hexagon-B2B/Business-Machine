import { useState, useEffect, useRef } from 'react'
import { Badge } from '../ui'
import {
  emptyItem, emptyUpgrade, emptyCharge, groupRollup, quoteGroups, syncUpgradeQty,
  loadQuotesForOpp, saveQuotation, updateQuoteStatus, discardDraftQuote,
  formatQuoteForExcel, customerQuoteNo, downloadQuotePdf, openQuotePrintWindow, DEFAULT_TAX_PCT,
} from '../lib/quotations'
import { QuoteEditor } from './QuoteEditor'
import QuotationExpandedPreview from './QuotationExpandedPreview'
import { HEXAGON_LOGO_DATA_URL, HEXAGON_PARTNERS_DATA_URL, HEXAGON_SIGNATURE_DATA_URL, QUOTE_SIGNATORY } from '../lib/brandAssets'

function blankForm() {
  return {
    validity_date: '', delivery_tat: '', payment_terms: '', transport_terms: '',
    delivery_location: '', special_terms: '', revision_reason: '', no_regret_price: false,
    notes: '', status: 'draft', items: [emptyItem({ line_type: 'product' })],
  }
}

export default function QuotationPanel({ opportunity, onTotalChange, onQuotesChange }) {
  const quoteLocked = String(opportunity?.stage || '').toLowerCase() === 'won'
  const [quotes, setQuotes] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const [mode, setMode] = useState(null)
  const [baseQuote, setBaseQuote] = useState(null)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState(blankForm())
  const [expandedId, setExpandedId] = useState(null)
  const [copyText, setCopyText] = useState('')
  const [showCopy, setShowCopy] = useState(false)
  const copyRef = useRef(null)

  function cloneItemsForRevise(items) {
    const src = Array.isArray(items) ? items : []
    if (!src.length) return [emptyItem({ line_type: 'product' })]
    const idMap = {}
    const cloned = src.map(it => {
      const newId = 'tmp_' + Math.random().toString(36).slice(2, 10)
      idMap[String(it.id)] = newId
      return {
        ...emptyItem(), ...it, id: newId,
        product_name: it.product_name || '', specification: it.specification || '',
        brand: it.brand || '', model_part_no: it.model_part_no || '', vendor: it.vendor || '',
        quantity: it.quantity != null && it.quantity !== '' ? it.quantity : 1,
        transfer_price: it.transfer_price ?? it.cost_price ?? '',
        customer_price: it.customer_price ?? it.unit_price ?? '',
        margin_pct: it.margin_pct ?? '', min_margin_pct: it.min_margin_pct ?? '',
        line_type: it.line_type || 'product', billing: it.billing || 'on_bill',
        charge_kind: typeof it.charge_kind === 'string' ? it.charge_kind : '',
        notes: it.notes || '', optionality: it.optionality === 'optional' ? 'optional' : 'mandatory', gst_pct: it.gst_pct ?? '',
        parent_id: it.parent_id || null,
      }
    })
    return syncUpgradeQty(cloned.map(it => ({
      ...it,
      parent_id: it.parent_id && idMap[String(it.parent_id)] ? idMap[String(it.parent_id)] : null,
    })))
  }

  useEffect(() => { if (opportunity?.id) load() }, [opportunity?.id])

  async function load() {
    setLoading(true); setError('')
    const { quotes: q, error: err } = await loadQuotesForOpp(opportunity.id)
    setLoading(false)
    if (err) setError(err.message || 'Could not load quotes')
    const list = q || []
    setQuotes(list)
    if (onQuotesChange) onQuotesChange(list)
  }

  function startCreate() {
    setBaseQuote(null); setMode('create'); setError(''); setOk('')
    setForm(blankForm())
  }

  function startRevise(q) {
    if (quoteLocked) { setError('Quote is locked — opportunity is Won. Revise is disabled.'); return }
    if (!q) { setError('No quotation to revise.'); return }
    setBaseQuote(q); setMode('revise'); setError(''); setOk('')
    setForm({
      validity_date: q.validity_date || '', delivery_tat: q.delivery_tat || '',
      payment_terms: q.payment_terms || '', transport_terms: q.transport_terms || '',
      delivery_location: q.delivery_location || '', special_terms: q.special_terms || '',
      revision_reason: '', no_regret_price: !!q.no_regret_price,
      notes: q.notes || '', status: 'draft', items: cloneItemsForRevise(q.quotation_items),
    })
  }

  function startContinueDraft(q) {
    if (!q) return
    setBaseQuote(q); setMode('edit-draft'); setError(''); setOk('')
    setForm({
      validity_date: q.validity_date || '', delivery_tat: q.delivery_tat || '',
      payment_terms: q.payment_terms || '', transport_terms: q.transport_terms || '',
      delivery_location: q.delivery_location || '', special_terms: q.special_terms || '',
      revision_reason: q.revision_reason || '', no_regret_price: !!q.no_regret_price,
      notes: q.notes || '', status: 'draft', items: cloneItemsForRevise(q.quotation_items),
    })
  }

  function startHeaderAction() {
    if (quoteLocked) { setError('Quote is locked — opportunity is Won. Revise is disabled.'); return }
    const latest = quotes[0]
    if (!latest) startCreate()
    else if ((latest.status || 'draft') === 'draft') startContinueDraft(latest)
    else startRevise(latest)
  }

  function openCopyModal(q) {
    setCopyText(formatQuoteForExcel(q))
    setShowCopy(true)
    setTimeout(() => { try { copyRef.current?.select() } catch (_) {} }, 50)
  }

  async function exportPdf(q) {
    if ((q.status || '') !== 'sent') { setError('Mark the quote as sent before exporting the PDF.'); return }
    const co = opportunity?.companies || opportunity?.company || {}
    const legal = co.legal_name || opportunity?.legal_name || co.name || opportunity?.company_name || opportunity?.companies?.name || 'Customer'
    const city = co.city || opportunity?.city || ''
    const contacts = opportunity?._contacts || opportunity?.contacts || []
    let attention = opportunity?.primary_contact_name || ''
    let salutation = ''
    if (opportunity?.primary_contact_id) {
      let ct = contacts.find(c => String(c.id) === String(opportunity.primary_contact_id))
      if (ct) {
        attention = attention || ct.full_name || ''
        salutation = ct.salutation || (ct.metadata && ct.metadata.salutation) || ''
      }
      if (!salutation) {
        try {
          const { supabase } = await import('../supabase')
          const { data } = await supabase.from('contacts').select('full_name, metadata').eq('id', opportunity.primary_contact_id).maybeSingle()
          if (data) {
            attention = attention || data.full_name || ''
            salutation = (data.metadata && data.metadata.salutation) || ''
          }
        } catch (_) {}
      }
    }
    const attentionTo = [String(salutation || '').trim(), String(attention || '').trim()].filter(Boolean).join(' ')
    setError(''); setOk('Preparing PDF…')
    try {
      const { error: err } = await downloadQuotePdf(q, {
        companyName: String(legal).trim() || 'Customer',
        companyCity: String(city || '').trim(),
        attentionTo,
        opportunityName: opportunity?.name || '',
        logoDataUrl: HEXAGON_LOGO_DATA_URL,
        partnersDataUrl: HEXAGON_PARTNERS_DATA_URL,
        signatureDataUrl: HEXAGON_SIGNATURE_DATA_URL,
        signatory: QUOTE_SIGNATORY,
        deliveryLocation: q.delivery_location || '',
      })
      if (err) { setOk(''); setError(err.message) }
      else { setOk('PDF downloaded'); setTimeout(() => setOk(''), 2500) }
    } catch (ex) { setOk(''); setError(ex.message || 'PDF download failed') }
  }

  function upgradeSellFromStd(it) {
    const tp = Number(it.transfer_price) || 0
    let std = null
    if (it.margin_pct !== '' && it.margin_pct != null && !Number.isNaN(Number(it.margin_pct))) std = Number(it.margin_pct)
    else if (it.min_margin_pct !== '' && it.min_margin_pct != null && !Number.isNaN(Number(it.min_margin_pct))) std = Number(it.min_margin_pct)
    if (std == null || tp <= 0) return null
    return Math.round(tp * (1 + std / 100) * 100) / 100
  }

  function setItem(id, key, val) {
    setForm(f => {
      let items = f.items.map(it => {
        if (it.id !== id) return it
        const next = { ...it, [key]: val }
        // Std markup and min stay in sync on upgrades (same principle as before)
        if (it.line_type === 'upgrade' && key === 'margin_pct') next.min_margin_pct = val
        // Auto-fill Sell from TP × (1 + Std markup %) — same formula groupRollup uses
        if (it.line_type === 'upgrade' && (key === 'margin_pct' || key === 'min_margin_pct' || key === 'transfer_price')) {
          const sell = upgradeSellFromStd(next)
          if (sell != null) next.customer_price = sell
          else if (key === 'margin_pct' && (val === '' || val == null)) next.customer_price = ''
        }
        return next
      })
      const changed = items.find(it => it.id === id)
      if (changed && (changed.line_type || 'product') === 'product' && key === 'quantity') {
        items = syncUpgradeQty(items)
      }
      const driverKeys = ['min_margin_pct', 'margin_pct', 'transfer_price', 'quantity']
      if (changed && (changed.line_type || 'product') === 'product' && driverKeys.includes(key)) {
        const prod = items.find(it => it.id === id) || changed
        const g = groupRollup(prod, items)
        if (g.customerTotal > 0 || g.transferTotal > 0) {
          const unit = g.unitCustomer != null ? g.unitCustomer : (g.qty > 0 ? Math.round((g.customerTotal / g.qty) * 100) / 100 : g.customerTotal)
          items = items.map(it => it.id === id ? { ...it, customer_price: unit } : it)
        }
      }
      if (changed && changed.line_type === 'upgrade' && (key === 'margin_pct' || key === 'min_margin_pct' || key === 'transfer_price' || key === 'quantity')) {
        const parent = items.find(it => it.id === changed.parent_id || String(it.id) === String(changed.parent_id))
        if (parent) {
          const g = groupRollup(parent, items)
          const unit = g.unitCustomer != null ? g.unitCustomer : (g.qty > 0 ? Math.round((g.customerTotal / g.qty) * 100) / 100 : g.customerTotal)
          items = items.map(it => it.id === parent.id ? { ...it, customer_price: unit } : it)
        }
      }
      return { ...f, items }
    })
  }

  function applyGroupMargin(parentId, pct) {
    setForm(f => {
      const items = f.items.map(it => it.id === parentId ? { ...it, margin_pct: pct } : it)
      const prod = items.find(it => it.id === parentId)
      if (!prod) return { ...f, items }
      const g = groupRollup(prod, items)
      const unit = g.unitCustomer != null ? g.unitCustomer : (g.qty > 0 ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
      return { ...f, items: items.map(it => it.id === parentId ? { ...it, customer_price: unit, margin_pct: pct } : it) }
    })
  }

  function setGroupCustomer(parentId, unitRate) {
    setForm(f => {
      const raw = unitRate === '' || unitRate == null ? '' : unitRate
      const rate = raw === '' ? null : Number(raw)
      let items = f.items.map(it => it.id === parentId ? { ...it, customer_price: raw } : it)
      const prod = items.find(it => it.id === parentId)
      if (!prod) return { ...f, items }
      if (rate == null || Number.isNaN(rate)) {
        items = items.map(it => it.id === parentId ? { ...it, margin_pct: '' } : it)
        return { ...f, items }
      }
      const g = groupRollup(prod, items)
      const basis = (g.packageUnitAfterMin != null && g.packageUnitAfterMin > 0) ? g.packageUnitAfterMin : (g.packageUnitBeforeMin || 0)
      let markup = ''
      if (basis > 0) markup = Math.round(((rate / basis) - 1) * 1e10) / 1e8
      items = items.map(it => it.id === parentId ? { ...it, customer_price: rate, margin_pct: markup } : it)
      return { ...f, items }
    })
  }

  function setUpgradeSell(id, sellVal) {
    setForm(f => {
      const raw = sellVal === '' || sellVal == null ? '' : sellVal
      const sell = raw === '' ? null : Number(raw)
      let items = f.items.map(it => {
        if (it.id !== id) return it
        if (sell == null || Number.isNaN(sell)) return { ...it, customer_price: raw, margin_pct: '', min_margin_pct: '' }
        const tp = Number(it.transfer_price) || 0
        const markup = tp > 0 ? Math.round(((sell / tp) - 1) * 1e10) / 1e8 : 0
        return { ...it, customer_price: sell, margin_pct: markup, min_margin_pct: markup }
      })
      const changed = items.find(it => it.id === id)
      if (changed && changed.parent_id) {
        const parent = items.find(it => String(it.id) === String(changed.parent_id))
        if (parent) {
          const g = groupRollup(parent, items)
          const unit = g.unitCustomer != null ? g.unitCustomer : 0
          items = items.map(it => it.id === parent.id ? { ...it, customer_price: unit } : it)
        }
      }
      return { ...f, items }
    })
  }

  function addProduct() { setForm(f => ({ ...f, items: [...f.items, emptyItem({ line_type: 'product' })] })) }
  function addUpgrade(parentId) {
    setForm(f => {
      const parent = f.items.find(it => it.id === parentId)
      const q = parent ? (Number(parent.quantity) || 1) : 1
      return { ...f, items: [...f.items, emptyUpgrade(parentId, q)] }
    })
  }
  function addCharge(kind) {
    const k = typeof kind === 'string' ? kind : 'other'
    setForm(f => ({ ...f, items: [...f.items, emptyCharge(k)] }))
  }
  function removeItem(id) {
    setForm(f => {
      const items = f.items.filter(it => it.id !== id && it.parent_id !== id)
      return { ...f, items: items.length ? items : [emptyItem()] }
    })
  }

  async function handleSave(opts = {}) {
    if (saving) return
    if (opts && typeof opts === 'object' && typeof opts.preventDefault === 'function') opts = {}
    try {
      const filled = form.items.filter(it => (it.product_name || '').trim() || (it.line_type === 'charge' && (Number(it.customer_price) || 0) > 0))
      if (!filled.length) { setError('Add at least one product or charge with a name / amount.'); return }
      const missing = []
      if (!(form.validity_date || '').trim()) missing.push('Validity')
      if (!(form.delivery_tat || '').trim()) missing.push('Delivery TAT')
      if (!(form.payment_terms || '').trim()) missing.push('Payment terms')
      if (!(form.delivery_location || '').trim()) missing.push('Delivery location')
      const tMode = form.transport_mode || (form.transport_terms === 'Chargeable' ? 'chargeable' : '')
      if (tMode !== 'free' && tMode !== 'chargeable') missing.push('Transportation (Free or Chargeable)')
      const qDate = String((baseQuote && baseQuote.created_at) || new Date().toISOString()).slice(0, 10)
      if ((form.validity_date || '').trim() && form.validity_date <= qDate) missing.push('Validity must be after the quotation date (' + qDate + ')')
      const badMk = form.items.filter(it => (it.line_type || 'product') === 'product' && (it.product_name || '').trim() && !(Number(it.margin_pct) > 0))
      if (badMk.length) missing.push('% Markup (after min) must be greater than 0 on: ' + badMk.map(it => it.product_name).join(', '))
      if (missing.length) { setError('Cannot save. Missing or invalid: ' + missing.join('; ')); return }
      if (mode === 'revise' && !(form.revision_reason || '').trim()) {
        setError('Enter a revision reason (what changed), then Save again.'); return }
      if (!opportunity?.id) { setError('Deal not loaded — close and reopen.'); return }
      let items = syncUpgradeQty(form.items.map(it => ({ ...it })))
      for (const prod of items.filter(i => (i.line_type || 'product') === 'product')) {
        const g = groupRollup(prod, items)
        if (g.transferTotal > 0 || g.customerTotal > 0) {
          const unit = g.unitCustomer != null ? g.unitCustomer : (g.qty > 0 ? Math.round((g.customerTotal / g.qty) * 100) / 100 : g.customerTotal)
          items = items.map(i => i.id === prod.id ? { ...i, customer_price: unit } : i)
        }
      }
      setSaving(true); setError(''); setOk('')
      const isRevise = mode === 'revise' && baseQuote
      const isDraftEdit = mode === 'edit-draft' && baseQuote
      const { quote, error: err } = await saveQuotation({
        opportunityId: opportunity.id,
        companyId: opportunity.company_id,
        status: 'draft',
        validity_date: form.validity_date,
        delivery_tat: form.delivery_tat,
        payment_terms: form.payment_terms,
        transport_terms: form.transport_terms,
        delivery_location: form.delivery_location,
        special_terms: form.special_terms,
        revision_reason: isRevise ? (form.revision_reason || '').trim() : (form.revision_reason || null),
        no_regret_price: form.no_regret_price,
        notes: form.notes,
        items,
        supersedePreviousId: isRevise ? baseQuote.id : null,
        updateQuoteId: isDraftEdit ? baseQuote.id : null,
      })
      setSaving(false)
      if (err) { setError(err.message || 'Save failed'); return }
      setOk('Saved ' + customerQuoteNo(quote) + (opts.asDraft !== false ? ' (draft)' : ''))
      setMode(null); setBaseQuote(null); setExpandedId(quote?.id || null)
      await load()
      if (quote?.total_value != null && onTotalChange) onTotalChange(quote.total_value)
    } catch (ex) {
      setSaving(false)
      setError(ex.message || 'Unexpected error while saving')
    }
  }

  async function setStatus(id, status) {
    const { error: err } = await updateQuoteStatus(opportunity.id, id, status)
    if (err) setError(err.message)
    else load()
  }

  async function discardDraft(q) {
    if (!q || !opportunity?.id) return
    if (!window.confirm('Discard this draft? The previous quotation will be restored and this draft will be removed.')) return
    setError(''); setOk('')
    const { error: err } = await discardDraftQuote(opportunity.id, q.id)
    if (err) setError(err.message || 'Could not discard draft')
    else { setOk('Draft discarded. Previous quotation restored.'); await load() }
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontWeight: 700, fontSize: 14 }}>Quotations</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" onClick={startHeaderAction} disabled={quoteLocked} title={quoteLocked ? 'Locked — opportunity is Won' : ''}>
            {quoteLocked ? 'Quote locked (Won)'
              : (!quotes.length ? '+ Create quote'
              : ((quotes[0].status || 'draft') === 'draft' ? 'Continue draft' : 'Revise quote'))}
          </button>
        </div>
      </div>

      {error && <div className="notice" style={{ marginBottom: 10, background: '#fef2f2', color: '#991b1b' }}>{error}</div>}
      {ok && <div className="notice" style={{ marginBottom: 10 }}>{ok}</div>}

      {mode && (
        <QuoteEditor
          form={form} setForm={setForm} mode={mode} baseQuote={baseQuote} saving={saving}
          onSave={handleSave} onCancel={() => { if (window.confirm('Close without saving this quotation?')) { setMode(null); setError('') } }}
          setItem={setItem} applyGroupMargin={applyGroupMargin} setGroupCustomer={setGroupCustomer} setUpgradeSell={setUpgradeSell}
          addProduct={addProduct} addUpgrade={addUpgrade} addCharge={addCharge} removeItem={removeItem}
        />
      )}

      {loading ? <div className="loading" style={{ padding: 16 }}>Loading…</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {quotes.map(q => {
            const open = expandedId === q.id
            return (
            <div key={q.id} className="card" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', cursor: 'pointer' }} onClick={() => setExpandedId(open ? null : q.id)}>
                <div>
                  <strong>{customerQuoteNo(q)}</strong>
                  <span style={{ marginLeft: 8, color: '#64748b', fontSize: 12 }}>v{q.version || 1}</span>
                  <span style={{ marginLeft: 8 }}><Badge>{q.status || 'draft'}</Badge></span>
                  <span style={{ marginLeft: 8, fontSize: 12, color: '#2563eb' }}>{open ? 'Hide preview ▲' : 'Preview ▼'}</span>
                  <div style={{ fontSize: 13, marginTop: 4 }}>
                    Customer ₹{(q.total_value || 0).toLocaleString('en-IN')}
                    {q.revision_reason ? <span style={{ color: '#64748b' }}> · {q.revision_reason}</span> : null}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} onClick={e => e.stopPropagation()}>
                  {q.status === 'sent' ? (
                    <button type="button" className="btn primary" style={{ fontSize: 12 }} onClick={() => exportPdf(q)}>Export PDF</button>
                  ) : (
                    <button type="button" className="btn" style={{ fontSize: 12 }} disabled title="Mark sent first">Export PDF</button>
                  )}
                  <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => openCopyModal(q)}>Copy for Excel</button>
                  {q.status === 'draft' && !quoteLocked && (
                    <button type="button" className="btn primary" style={{ fontSize: 12 }} onClick={() => startContinueDraft(q)}>Continue draft</button>
                  )}
                  {q.status !== 'superseded' && q.status !== 'draft' && !quoteLocked && (
                    <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => startRevise(q)}>Revise</button>
                  )}
                  {q.status === 'draft' && (
                    <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => setStatus(q.id, 'sent')}>Mark sent</button>
                  )}
                  {q.status === 'draft' && quotes.some(x => x.status === 'superseded') && (
                    <button type="button" className="btn" style={{ fontSize: 12, color: '#b91c1c' }} onClick={() => discardDraft(q)}>Discard draft</button>
                  )}
                </div>
              </div>
              {open && <QuotationExpandedPreview q={q} />}
            </div>
            )
          })}
          {!quotes.length && !mode && (
            <div className="empty" style={{ padding: 20 }}>No quotations yet. Create one quote for this deal (one number, revisions only). Saves as draft until you Mark sent.</div>
          )}
        </div>
      )}

      {showCopy && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.45)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }} onClick={() => setShowCopy(false)}>
          <div className="card" style={{ width: 640, maxWidth: '96vw', padding: 16 }} onClick={e => e.stopPropagation()}>
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Copy for Excel</div>
            <textarea ref={copyRef} className="input" rows={12} value={copyText} readOnly style={{ fontFamily: 'monospace', fontSize: 12 }} />
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
              <button type="button" className="btn" onClick={() => setShowCopy(false)}>Close</button>
              <button type="button" className="btn primary" onClick={() => { try { navigator.clipboard.writeText(copyText); setOk('Copied'); setShowCopy(false) } catch (_) {} }}>Copy</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
