import { useState, useEffect, useRef } from 'react'
import { supabase } from '../supabase'
import { OPP_STAGES, oppStageLabel, normalizeOppStage } from '../constants'
import { Field, Actions, Badge } from '../ui'
import QuotationPanel from './QuotationPanel'

function StageSelect({ value, onChange }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)
  useEffect(() => {
    function onDoc(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  const safeValue = normalizeOppStage(value) || value || 'requirement'
  const label = oppStageLabel(safeValue) || safeValue || '— Select stage —'
  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        style={{
          textAlign: 'left', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          width: '100%', minHeight: 44, padding: '10px 12px', border: '1px solid #cbd5e1', borderRadius: 11,
          background: '#fff', color: '#0f172a', fontSize: 16, fontFamily: 'inherit',
        }}
      >
        <span style={{ color: '#0f172a' }}>{label}</span>
        <span style={{ color: '#64748b' }}>▾</span>
      </button>
      {open && (
        <div style={{
          position: 'absolute', left: 0, right: 0, top: '100%', marginTop: 4, zIndex: 200,
          background: '#fff', border: '1px solid #cbd5e1', borderRadius: 10,
          maxHeight: 320, overflowY: 'auto', boxShadow: '0 10px 28px rgba(15,23,42,0.16)',
        }}>
          {OPP_STAGES.map(s => {
            const optLabel = oppStageLabel(s) || s
            const selected = s === safeValue
            return (
              <div
                key={s}
                role="option"
                aria-selected={selected}
                onClick={() => { onChange(s); setOpen(false) }}
                style={{
                  display: 'block', width: '100%', textAlign: 'left', padding: '10px 12px',
                  border: 0, borderBottom: '1px solid #f1f5f9',
                  background: selected ? '#dbeafe' : '#fff',
                  color: '#0f172a', cursor: 'pointer', fontSize: 14, fontWeight: selected ? 700 : 500,
                  fontFamily: 'inherit',
                }}
              >
                {optLabel}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function OpportunityDetail({ opportunity, contacts = [], onClose, onSaved, goCompany }) {
  const [row, setRow] = useState(null)
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState('')
  const [showQuote, setShowQuote] = useState(true)
  const [loadedContacts, setLoadedContacts] = useState([])
  const [dispatchForm, setDispatchForm] = useState({
    label: '', location: '', invoice_no: '', invoice_date: '', dispatched_date: '',
    transport_cost: '', other_cost: '', notes: '', lines: {},
  })
  const [dispatchBusy, setDispatchBusy] = useState(false)

  useEffect(() => {
    if (!opportunity) { setRow(null); return }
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
    })
  }, [opportunity?.id])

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

  const contactOptions = (Array.isArray(contacts) && contacts.length > 0) ? contacts : loadedContacts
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
    setSaving(true)
    const meta = {
      ...(row.metadata || {}),
      next_action: row.next_action || null,
      next_action_due: row.next_action_due || null,
      solution: row.solution || null,
      purchase_order_no: stageNorm === 'won' ? ((row.purchase_order_no || '').trim() || null) : (row.metadata?.purchase_order_no || null),
      invoice_no: stageNorm === 'won' ? ((row.invoice_no || '').trim() || null) : (row.metadata?.invoice_no || null),
      invoice_date: stageNorm === 'won' ? (row.invoice_date || null) : (row.metadata?.invoice_date || null),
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
    setFlash('Saved')
    if (onSaved) onSaved()
  }

  function productLinesForDispatch() {
    const quotes = row?.metadata?.quotes
    if (!Array.isArray(quotes) || !quotes.length) return []
    const latest = [...quotes].sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0]
    const items = (latest?.quotation_items || []).filter(it => (it.line_type || 'product') === 'product')
    const used = {}
    for (const d of (row.metadata?.dispatches || [])) {
      for (const ln of (d.lines || [])) {
        const id = String(ln.item_id || '')
        if (!id) continue
        used[id] = (used[id] || 0) + (Number(ln.qty) || 0)
      }
    }
    return items.map(it => {
      const total = Number(it.quantity) || 1
      const remaining = Math.max(0, total - (used[String(it.id)] || 0))
      return { id: String(it.id), product_name: it.product_name || 'Item', brand: it.brand || '', total, remaining }
    })
  }

  async function addDispatch(e) {
    e.preventDefault()
    if (!row?.id || dispatchBusy) return
    if (!(dispatchForm.label || '').trim()) { setFlash('Dispatch label is required (e.g. Site A / Invoice 1).'); return }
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
    list.push({
      id: 'dsp_' + Math.random().toString(36).slice(2, 10),
      label: dispatchForm.label.trim(),
      location: (dispatchForm.location || '').trim(),
      invoice_no: (dispatchForm.invoice_no || '').trim(),
      invoice_date: dispatchForm.invoice_date || null,
      dispatched_date: dispatchForm.dispatched_date || null,
      transport_cost: dispatchForm.transport_cost !== '' ? Number(dispatchForm.transport_cost) : null,
      other_cost: dispatchForm.other_cost !== '' ? Number(dispatchForm.other_cost) : null,
      notes: (dispatchForm.notes || '').trim(),
      lines,
      created_at: new Date().toISOString(),
    })
    const meta = { ...(row.metadata || {}), dispatches: list }
    const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', row.id)
    setDispatchBusy(false)
    if (error) { setFlash(error.message); return }
    setRow(r => ({ ...r, metadata: meta }))
    setDispatchForm({ label: '', location: '', invoice_no: '', invoice_date: '', dispatched_date: '', transport_cost: '', other_cost: '', notes: '', lines: {} })
    setFlash('Dispatch saved')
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
    if (onClose) onClose()
    if (onSaved) onSaved()
  }

  if (!row) return <div className="loading" style={{ padding: 24 }}>Loading…</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{row.name || 'Opportunity'}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>{oppStageLabel(stage)} · Deal details · Quotations</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {goCompany && row.company_id && (
            <button type="button" className="btn" onClick={() => goCompany(row.company_id)}>Open company</button>
          )}
          <button type="button" className="btn" onClick={() => setShowQuote(s => !s)}>{showQuote ? 'Hide quotations' : 'Show quotations'}</button>
          {onClose && <button type="button" className="btn" onClick={onClose}>← Back to list</button>}
          <button type="button" className="btn" style={{ color: '#b91c1c' }} onClick={softDeleteOpportunity}>Delete → Trash</button>
        </div>
      </div>

      {flash && <div className="notice" style={{ marginBottom: 10 }}>{flash}</div>}

      <form onSubmit={saveDeal} className="card" style={{ padding: 14, marginBottom: 14 }}>
        <div style={{ fontWeight: 700, marginBottom: 10 }}>1. Deal details</div>
        <Field label="Name *">
          <input className="input" required value={row.name || ''} onChange={e => setRow({ ...row, name: e.target.value })} />
        </Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Stage">
            <StageSelect value={stage} onChange={v => setRow({ ...row, stage: v })} />
            <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {OPP_STAGES.map(s => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setRow({ ...row, stage: s })}
                  style={{
                    padding: '7px 11px',
                    borderRadius: 8,
                    border: s === stage ? '2px solid #1d4ed8' : '1px solid #cbd5e1',
                    background: s === stage ? '#dbeafe' : '#ffffff',
                    color: '#0f172a',
                    fontSize: 12.5,
                    fontWeight: s === stage ? 700 : 500,
                    cursor: 'pointer',
                    lineHeight: 1.2,
                  }}
                >
                  {oppStageLabel(s) || s}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 6 }}>
              Click a stage button to move this opportunity, then Save deal details.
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
        {stage === 'won' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginTop: 8 }}>
            <Field label="Purchase order no *">
              <input className="input" required value={row.purchase_order_no || ''} onChange={e => setRow({ ...row, purchase_order_no: e.target.value })} />
            </Field>
            <Field label="Invoice no">
              <input className="input" value={row.invoice_no || ''} onChange={e => setRow({ ...row, invoice_no: e.target.value })} />
            </Field>
            <Field label="Invoice date">
              <input className="input" type="date" value={String(row.invoice_date || '').slice(0, 10)} onChange={e => setRow({ ...row, invoice_date: e.target.value })} />
            </Field>
          </div>
        )}
        <Actions saving={saving} onCancel={onClose} label="Save deal details" />
      </form>

      {(stage === 'approved' || stage === 'won') && (
        <div style={{ marginTop: 16, padding: 14, border: '1px solid #bbf7d0', borderRadius: 10, background: '#f0fdf4' }}>
          <div style={{ fontWeight: 800, marginBottom: 4 }}>
            {stage === 'approved' ? 'Dispatch on DC (Approved)' : 'Dispatch on Invoice (Won)'}
          </div>
          <div style={{ fontSize: 12, color: '#166534', marginBottom: 10 }}>
            Split multi-line quotations across sites or staggered invoices. Enter qty per product. Remaining qty is tracked automatically.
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
          {(row.metadata?.dispatches || []).map(d => (
            <div key={d.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 0', borderBottom: '1px solid #dcfce7', fontSize: 13 }}>
              <div>
                <strong>{d.label}</strong>{d.location ? ` · ${d.location}` : ''}
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {d.invoice_no ? `Inv ${d.invoice_no}` : 'No invoice #'}
                  {d.invoice_date ? ` · Inv date ${d.invoice_date}` : ''}
                  {d.dispatched_date ? ` · Dispatched ${d.dispatched_date}` : ''}
                </div>
                <div style={{ fontSize: 12 }}>{(d.lines || []).map(ln => `${ln.product_name || 'Item'} × ${ln.qty}`).join(', ')}</div>
              </div>
              <button type="button" className="btn" style={{ fontSize: 12, color: '#991b1b' }} onClick={() => removeDispatch(d.id)}>Remove</button>
            </div>
          ))}
          <form onSubmit={addDispatch} style={{ marginTop: 10, padding: 12, background: '#fff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
            <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 13 }}>Add dispatch</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <Field label="Dispatch label *"><input className="input" value={dispatchForm.label} onChange={e => setDispatchForm(f => ({ ...f, label: e.target.value }))} /></Field>
              <Field label="Location"><input className="input" value={dispatchForm.location} onChange={e => setDispatchForm(f => ({ ...f, location: e.target.value }))} /></Field>
              <Field label="Invoice no"><input className="input" value={dispatchForm.invoice_no} onChange={e => setDispatchForm(f => ({ ...f, invoice_no: e.target.value }))} /></Field>
              <Field label="Invoice date"><input className="input" type="date" value={dispatchForm.invoice_date || ''} onChange={e => setDispatchForm(f => ({ ...f, invoice_date: e.target.value }))} /></Field>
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
              <button type="submit" className="btn primary" disabled={dispatchBusy}>{dispatchBusy ? 'Saving…' : 'Add dispatch'}</button>
            </div>
          </form>
        </div>
      )}

      {showQuote && (
        <div style={{ marginTop: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>2. Quotations</div>
          <QuotationPanel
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

