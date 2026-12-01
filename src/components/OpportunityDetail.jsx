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

  useEffect(() => {
    if (opportunity) setRow({ ...opportunity })
  }, [opportunity?.id])

  useEffect(() => {
    const companyId = opportunity?.company_id
    if (!companyId) { setLoadedContacts([]); return }
    if (Array.isArray(contacts) && contacts.length > 0) { setLoadedContacts([]); return }
    let cancelled = false
    ;(async () => {
      let data = null
      let q = supabase.from('contacts').select('id, full_name, job_title, role, email, contact_status, company_id, metadata').eq('company_id', companyId)
      let res = await q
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

  async function saveDeal(e) {
    e?.preventDefault?.()
    if (!row?.id) return
    if (!(row.primary_contact_id || '').trim()) {
      setFlash('Primary contact is required — select the person this quotation / deal is addressed to.')
      return
    }
    setSaving(true); setFlash('')
    const payload = {
      name: row.name,
      stage: normalizeOppStage(row.stage),
      deal_size: row.deal_size != null && row.deal_size !== '' ? Number(row.deal_size) : null,
      expected_close: row.expected_close || null,
      next_action_due: row.next_action_due || null,
      primary_contact_id: row.primary_contact_id || null,
      metadata: {
        ...(row.metadata || {}),
        next_action: row.next_action || row.metadata?.next_action || null,
        purchase_order_no: row.metadata?.purchase_order_no || null,
        invoice_no: row.metadata?.invoice_no || null,
      },
    }
    if (row.pain_points != null) payload.pain_points = row.pain_points
    let { error } = await supabase.from('opportunities').update(payload).eq('id', row.id)
    if (error && /primary_contact|column/i.test(error.message)) {
      delete payload.primary_contact_id
      ;({ error } = await supabase.from('opportunities').update(payload).eq('id', row.id))
    }
    setSaving(false)
    if (error) { setFlash(error.message); return }
    setFlash('Saved')
    if (onSaved) onSaved()
  }

  async function softDelete() {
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

  const isWon = String(row.stage || '').toLowerCase() === 'won'

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{row.name || 'Opportunity'}</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>{oppStageLabel(row.stage)} · Deal details · Quotations</div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {goCompany && row.company_id && (
            <button type="button" className="btn" onClick={() => goCompany(row.company_id)}>Open company</button>
          )}
          <button type="button" className="btn" onClick={() => setShowQuote(s => !s)}>{showQuote ? 'Hide quotations' : 'Show quotations'}</button>
          {onClose && <button type="button" className="btn" onClick={onClose}>← Back to list</button>}
          <button type="button" className="btn" style={{ color: '#b91c1c' }} onClick={softDelete}>Delete → Trash</button>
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
            <select className="input" value={row.stage || 'requirement'} onChange={e => setRow({ ...row, stage: e.target.value })}>
              {OPP_STAGES.filter(s => s.value !== 'lost' || row.stage === 'lost').map(s => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </Field>
          <Field label="Deal size (estimate)">
            <input className="input" type="number" value={row.deal_size ?? ''} onChange={e => setRow({ ...row, deal_size: e.target.value })} />
          </Field>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Field label="Expected close">
            <input className="input" type="date" value={String(row.expected_close || '').slice(0, 10)} onChange={e => setRow({ ...row, expected_close: e.target.value })} />
          </Field>
          <Field label="Next action due">
            <input className="input" type="date" value={String(row.next_action_due || '').slice(0, 10)} onChange={e => setRow({ ...row, next_action_due: e.target.value })} />
          </Field>
        </div>
        <Field label="Next action">
          <input className="input" value={row.next_action || row.metadata?.next_action || ''} onChange={e => setRow({ ...row, next_action: e.target.value })} />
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
        {isWon && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 8 }}>
            <Field label="Purchase order no">
              <input className="input" value={row.metadata?.purchase_order_no || ''} onChange={e => setRow({ ...row, metadata: { ...(row.metadata || {}), purchase_order_no: e.target.value } })} />
            </Field>
            <Field label="Invoice no">
              <input className="input" value={row.metadata?.invoice_no || ''} onChange={e => setRow({ ...row, metadata: { ...(row.metadata || {}), invoice_no: e.target.value } })} />
            </Field>
          </div>
        )}
        <Actions saving={saving} onCancel={onClose} label="Save deal details" />
      </form>

      {showQuote && (
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontWeight: 700, marginBottom: 10 }}>2. Quotations</div>
          <QuotationPanel
            opportunity={{
              ...row,
              _contacts: contactOptions,
              primary_contact_name: (contactOptions.find(c => String(c.id) === String(row.primary_contact_id)) || {}).full_name || '',
            }}
            onTotalChange={(total) => {
              if (total != null) setRow(r => ({ ...r, deal_size: total }))
            }}
          />
        </div>
      )}
    </div>
  )
}

export default OpportunityDetail
