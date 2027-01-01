import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { OPP_STAGES, oppStageLabel, isOppOpen, normalizeOppStage } from '../constants'
import { Field, Actions, Badge } from '../ui'
import QuotationPanel from './QuotationPanel'
import { logActivity } from '../lib/activityLog'
import {
  emptyItem, emptyUpgrade, emptyCharge,
  saveQuotation, quoteCustomerTotal, groupRollup, lineTransferTotal,
} from '../lib/quotations'

export function buildOppCreatePayload({ company_id, form }) {
  return {
    company_id,
    name: (form.name || '').trim() || (form.requirement_description || '').trim().slice(0, 80),
    stage: form.stage || 'requirement',
    deal_size: form.deal_size ? Number(form.deal_size) : null,
    expected_close_date: form.expected_close_date || null,
    requirement_description: (form.requirement_description || '').trim(),
    pain_points: (form.solution || '').trim() || null,
    primary_contact_id: form.primary_contact_id || null,
    state: 'active',
    metadata: {
      next_action: (form.next_action || '').trim() || null,
      next_action_due: form.next_action_due || null,
      solution: (form.solution || '').trim() || null,
      deal_type: form.deal_type === 'rental' ? 'rental' : form.deal_type === 'transport' ? 'transport' : 'sale',
      rental_cycle: form.deal_type === 'rental' ? (form.rental_cycle || 'monthly') : null,
      transport: form.deal_type === 'transport' ? {
        from_location: '', to_location: '',
        pickup: { by: 'us', operator: '', cost: '' },
        send_to_office: { method: 'own', cost: '', notes: '' },
        packing: { needed: false, cost: '', done_by: 'us' },
        transporter: { name: '', cost: '' },
        destination_extra: { description: '', cost: '', notes: '' },
        customer_charge: '',
      } : null,
    },
  }
}

export function emptyOppForm() {
  return {
    company_id: '', name: '', stage: 'requirement', deal_size: '',
    expected_close_date: '', requirement_description: '', solution: '',
    next_action: '', next_action_due: '', primary_contact_id: '', lost_reason: '',
    deal_type: 'sale', rental_cycle: 'monthly',
    validity_date: '', delivery_tat: '', payment_terms: '', transport_terms: '',
    quote_items: [emptyItem({ line_type: 'product' })],
  }
}
export const EMPTY_OPP_FORM = emptyOppForm()

export function FirstQuoteFields() {
  return (
    <div style={{ marginTop: 12, padding: 12, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, fontSize: 12, color: '#64748b' }}>
      Quotation is <strong>optional</strong> at create. After the opportunity is saved, open it to add products, charges, validity, delivery TAT, and use <strong>Copy for Excel</strong>.
    </div>
  )
}

export function OpportunityCreateFields({ form, setForm, contacts = [] }) {
  return (
    <>
      <Field label="Name"><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Type *">
          <select className="input" value={form.deal_type || 'sale'} onChange={e => setForm({ ...form, deal_type: e.target.value })}>
            <option value="sale">Sale</option>
            <option value="rental">Rental</option>
            <option value="transport">Transport</option>
          </select>
        </Field>
        {(form.deal_type || 'sale') === 'rental' ? (
          <Field label="Billing cycle *">
            <select className="input" value={form.rental_cycle || 'monthly'} onChange={e => setForm({ ...form, rental_cycle: e.target.value })}>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="half_year">Half year</option>
            </select>
          </Field>
        ) : (form.deal_type === 'transport') ? (
          <div style={{ fontSize: 12, color: '#0f766e', alignSelf: 'end', paddingBottom: 8 }}>
            Transport costs are entered on the opportunity after it is saved.
          </div>
        ) : <div />}
      </div>
      <Field label="Requirement *"><textarea className="input" required rows={3} value={form.requirement_description} onChange={e => setForm({ ...form, requirement_description: e.target.value })} /></Field>
      <Field label="Solution"><textarea className="input" rows={2} value={form.solution} onChange={e => setForm({ ...form, solution: e.target.value })} /></Field>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Stage"><select className="input" value={form.stage} onChange={e => setForm({ ...form, stage: e.target.value })}>{OPP_STAGES.filter(s => isOppOpen(s)).map(s => <option key={s} value={s}>{oppStageLabel(s)}</option>)}</select></Field>
        <Field label="Deal size"><input className="input" type="number" value={form.deal_size} onChange={e => setForm({ ...form, deal_size: e.target.value })} /></Field>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <Field label="Expected close"><input className="input" type="date" value={form.expected_close_date} onChange={e => setForm({ ...form, expected_close_date: e.target.value })} /></Field>
        <Field label="Next action due"><input className="input" type="date" value={form.next_action_due} onChange={e => setForm({ ...form, next_action_due: e.target.value })} /></Field>
      </div>
      <Field label="Next action"><input className="input" value={form.next_action} onChange={e => setForm({ ...form, next_action: e.target.value })} /></Field>
      <Field label="Primary contact *">
        <select className="input" required value={form.primary_contact_id} onChange={e => setForm({ ...form, primary_contact_id: e.target.value })}>
          <option value="">— Select primary contact —</option>
          {contacts.map(c => <option key={c.id} value={c.id}>{c.full_name}{c.job_title ? ` · ${c.job_title}` : ''}</option>)}
        </select>
        {!contacts.length && form.company_id && (
          <div style={{ fontSize: 12, color: '#b45309', marginTop: 6 }}>No contacts on this company yet. Open the company and add a contact first.</div>
        )}
      </Field>
      <FirstQuoteFields />
    </>
  )
}

export { OpportunityDetail } from './OpportunityDetail'

export async function createOppWithOptionalTask(form, companyId) {
  const payload = buildOppCreatePayload({ company_id: companyId, form })
  if (!(payload.requirement_description || '').trim()) {
    return { data: null, error: { message: 'Requirement is required.' } }
  }
  if (!(form.primary_contact_id || '').trim()) {
    return { data: null, error: { message: 'Primary contact is required.' } }
  }
  let { data, error } = await supabase.from('opportunities').insert(payload).select('id').single()
  if (error && /primary_contact|column/i.test(error.message)) {
    delete payload.primary_contact_id
    ;({ data, error } = await supabase.from('opportunities').insert(payload).select('id').single())
  }
  if (error) return { data, error }
  if ((form.next_action || '').trim() && form.next_action_due) {
    await supabase.from('tasks').insert({
      company_id: companyId,
      title: form.next_action.trim(),
      due_at: form.next_action_due,
      due_date: form.next_action_due,
      status: 'open',
      priority: 'medium',
      state: 'active',
      source: 'user',
      opportunity_id: data?.id || null,
    })
  }
  try {
    await logActivity({ company_id: companyId, opportunity_id: data?.id, type: 'opportunity_created', summary: payload.name })
  } catch (_) {}
  return { data, error: null }
}
