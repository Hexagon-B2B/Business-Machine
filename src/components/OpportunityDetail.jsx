import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { OPP_STAGES, oppStageLabel, normalizeOppStage } from '../constants'
import { Field, Actions, Badge } from '../ui'
import QuotationPanel from './QuotationPanel'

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
    let cancelled = false
    async function hydrate() {
      let companies = opportunity.companies || opportunity.company || null
      if (opportunity.company_id && !(companies?.legal_name || companies?.name)) {
        const { data } = await supabase.from('companies')
          .select('id, name, legal_name, city')
          .eq('id', opportunity.company_id)
          .maybeSingle()
        if (data) companies = data
      }
      if (cancelled) return
      setRow({
        ...opportunity,
        companies: companies || opportunity.companies,
        legal_name: companies?.legal_name || opportunity.legal_name,
        city: companies?.city || opportunity.city,
        stage: normalizeOppStage(opportunity.stage) || opportunity.stage,
        solution: opportunity.pain_points || opportunity.metadata?.solution || '',
        next_action: opportunity.metadata?.next_action || '',
        next_action_due: String(opportunity.metadata?.next_action_due || '').slice(0, 10),
        lost_reason: opportunity.lost_reason || '',
        purchase_order_no: opportunity.metadata?.purchase_order_no || opportunity.purchase_order_no || '',
        invoice_no: opportunity.metadata?.invoice_no || opportunity.invoice_no || '',
        expected_close_date: String(opportunity.expected_close_date || '').slice(0, 10),
      })
      setShowQuote(true)
    }
    hydrate()
    return () => { cancelled = true }
  }, [opportunity?.id])

  useEffect(() => {
    const companyId = opportunity?.company_id
    if (!companyId) { setLoadedContacts([]); return }
    if (Array.isArray(contacts) && contacts.length > 0) { setLoadedContacts([]); return }
    let cancelled = false
    ;(async () => {
      let q = supabase.from('contacts').select('id, full_name, job_title, role, email, contact_status, company_id').eq('company_id', companyId).order('full_name')
      let { data, error } = await q
      if (error) {
        ;({ data } = await supabase.from('contacts').select('id, full_name, job_title, role, email, company_id').eq('company_id', companyId).order('full_name'))
      }
      if (cancelled) return
      const rows = (data || []).filter(c => {
        const st = (c.contact_status || 'active').toLowerCase()
        return st !== 'left' && st !== 'inactive'
      })
      setLoadedContacts(rows)
    })()
    return () => { cancelled = true }
  }, [opportunity?.company_id, opportunity?.id, contacts])

  const contactOptions = (Array.isArray(contacts) && contacts.length > 0) ? contacts : loadedContacts

  async function softDeleteOpportunity() {
    if (!row?.id) return
    if (!window.confirm('Move this opportunity to Trash? You can restore it from Deleted items.')) return
    setSaving(true)
    const payload = { state: 'deleted', deleted_at: new Date().toISOString() }
    let { error } = await supabase.from('opportunities').update(payload).eq('id', row.id)
    if (error && /deleted_at/i.test(error.message || '')) {
      ;({ error } = await supabase.from('opportunities').update({ state: 'deleted' }).eq('id', row.id))
    }
    setSaving(false)
    if (error) { setFlash('Delete failed: ' + error.message); return }
    setFlash('Moved to Trash.')
    onClose && onClose()
    onSaved && onSaved()
  }

  async function saveDeal(e) {
    e.preventDefault()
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
    }
    const payload = {
      stage: stageNorm,
      deal_size: row.deal_size != null && row.deal_size !== '' ? Number(row.deal_size) : null,
      expected_close_date: row.expected_close_date || null,
      requirement_description: row.requirement_description || null,
      pain_points: row.solution || null,
      lost_reason: row.stage === 'lost' ? (row.lost_reason || null) : null,
      primary_contact_id: row.primary_contact_id || null,
      metadata: meta,
    }
    let { error } = await supabase.from('opportunities').update(payload).eq('id', row.id)
    if (error && /primary_contact|column/i.test(error.message)) {
      delete payload.primary_contact_id
      ;({ error } = await supabase.from('opportunities').update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (error) { setFlash('Save failed: ' + error.message); return }
    setFlash('Deal details saved.')
    onSaved && onSaved({ keepOpen: true })
  }

  if (!row) return null
  const stage = normalizeOppStage(row.stage) || row.stage || 'requirement'

  return (
    <div>
      {flash && <div className="notice" style={{ marginBottom: 10 }}>{flash}</div>}
      <div style={{ marginBottom: 14, padding: '14px 16px', background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0' }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', lineHeight: 1.3 }}>{row.name || 'Opportunity'}</div>
        <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
          {row.companies?.name || 'Company'}
          <span style={{ margin: '0 6px', color: '#cbd5e1' }}>·</span>
          1. Deal details · 2. Quotations
        </div>
      </div>
      <form onSubmit={saveDeal}>
        <Field label="Requirement"><textarea className="input" rows={2} value={row.requirement_description || ''} onChange={e => setRow({ ...row, requirement_description: e.target.value })} /></Field>
        <Field label="Solution"><textarea className="input" rows={2} value={row.solution || ''} onChange={e => setRow({ ...row, solution: e.target.value })} /></Field>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Stage">
            <select className="input" value={stage} onChange={e => setRow({ ...row, stage: e.target.value })}>
              {OPP_STAGES.map(s => <option key={s} value={s}>{oppStageLabel(s)}</option>)}
            </select>
          </Field>
          <Field label="Deal size"><input className="input" type="number" value={row.deal_size ?? ''} onChange={e => setRow({ ...row, deal_size: e.target.value })} /></Field>
        </div>
        {stage === 'lost' && <Field label="Lost reason *"><input className="input" required value={row.lost_reason || ''} onChange={e => setRow({ ...row, lost_reason: e.target.value })} /></Field>}
        {stage === 'won' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 4, padding: 12, background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: 8 }}>
            <Field label="Purchase order no *">
              <input className="input" required value={row.purchase_order_no || ''} onChange={e => setRow({ ...row, purchase_order_no: e.target.value })} placeholder="Customer PO number" />
            </Field>
            <Field label="Invoice no">
              <input className="input" value={row.invoice_no || ''} onChange={e => setRow({ ...row, invoice_no: e.target.value })} placeholder="Invoice number (when billed)" />
            </Field>
            <div style={{ gridColumn: '1 / -1', fontSize: 12, color: '#047857' }}>Won = purchase order received. One opportunity = one PO.</div>
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Expected close"><input className="input" type="date" value={row.expected_close_date || ''} onChange={e => setRow({ ...row, expected_close_date: e.target.value })} /></Field>
          <Field label="Next action due"><input className="input" type="date" value={row.next_action_due || ''} onChange={e => setRow({ ...row, next_action_due: e.target.value })} /></Field>
        </div>
        <Field label="Next action"><input className="input" value={row.next_action || ''} onChange={e => setRow({ ...row, next_action: e.target.value })} /></Field>
        <Field label="Primary contact *">
          <select className="input" required value={row.primary_contact_id || ''} onChange={e => setRow({ ...row, primary_contact_id: e.target.value })}>
            <option value="">— Select primary contact —</option>
            {contactOptions.map(c => <option key={c.id} value={c.id}>{c.full_name}{c.job_title ? ` · ${c.job_title}` : ''}</option>)}
          </select>
          {!contactOptions.length && (
            <div style={{ fontSize: 12, color: '#b45309', marginTop: 6 }}>No contacts on this company yet. Open the company and add a contact, then return here.</div>
          )}
        </Field>
        <div style={{ display: 'flex', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
          {goCompany && row.company_id && <button type="button" className="btn" onClick={() => goCompany(row.company_id)}>Open company</button>}
          <button type="button" className="btn" onClick={() => setShowQuote(s => !s)}>{showQuote ? 'Hide quotations' : 'Show quotations'}</button>
          <button type="button" className="btn" onClick={onClose}>← Back to list</button>
          <button type="button" className="btn" style={{ marginLeft: 'auto', color: '#b91c1c', borderColor: '#fecaca' }} disabled={saving} onClick={softDeleteOpportunity}>Delete</button>
        </div>
        <Actions saving={saving} onCancel={onClose} label="Save deal details" />
      </form>

      {showQuote && (
        <div style={{ marginTop: 16 }}>
          <QuotationPanel
            opportunity={{
              ...row,
              _contacts: contactOptions,
              primary_contact_name: (contactOptions.find(c => String(c.id) === String(row.primary_contact_id)) || {}).full_name || '',
            }}
            onSaved={() => onSaved && onSaved({ keepOpen: true })}
          />
        </div>
      )}
    </div>
  )
}
