import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { PageHead, Badge } from '../ui'
import { latestActiveQuote, quoteCustomerTotal } from '../lib/quotations'

function inr(n) {
  const v = Number(n) || 0
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}
function cycleLabel(c) {
  return { monthly: 'Monthly', quarterly: 'Quarterly', half_year: 'Half year' }[c] || c || '—'
}
function addMonths(dateStr, n) {
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ''
  d.setMonth(d.getMonth() + n)
  return d.toISOString().slice(0, 10)
}
function stepFor(cycle) {
  return cycle === 'quarterly' ? 3 : cycle === 'half_year' ? 6 : 1
}
function periodAmount(o) {
  const quote = latestActiveQuote(o.metadata?.quotes || [])
  const items = (quote?.quotation_items || []).filter(it => (it.line_type || 'product') !== 'upgrade')
  const fromQuote = items.length ? quoteCustomerTotal(items) : 0
  return fromQuote || Number(o.deal_size) || 0
}
function buildSchedule(start, cycle, end, cycles, amount) {
  if (!start) return []
  const step = stepFor(cycle)
  const out = []
  let due = start
  const max = cycles ? Number(cycles) : (end ? 60 : 6)
  for (let i = 0; i < max; i++) {
    if (end && due > end) break
    out.push({ id: 'p' + (i + 1), period: i + 1, due, status: 'to_bill', invoice_no: '', invoice_date: '', amount })
    due = addMonths(due, step)
    if (!due) break
  }
  return out
}
function today() { return new Date().toISOString().slice(0, 10) }
function daysUntil(dateStr) {
  if (!dateStr) return null
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return null
  return Math.round((d.getTime() - new Date(today()).getTime()) / 86400000)
}

export default function RentalBilling({ go }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState('to_bill')
  const [open, setOpen] = useState('')
  const [saving, setSaving] = useState('')
  const [editReason, setEditReason] = useState({})
  const [editing, setEditing] = useState('')

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true); setErr('')
    const { data, error } = await supabase
      .from('opportunities')
      .select('id, name, stage, deal_size, company_id, metadata, companies(name, legal_name)')
      .eq('metadata->>deal_type', 'rental')
      .neq('state', 'deleted')
      .order('created_at', { ascending: false })
    if (error) setErr(error.message)
    setRows(data || [])
    setLoading(false)
  }

  function statusOf(o) {
    const meta = o.metadata || {}
    const sched = Array.isArray(meta.billing_schedule) ? meta.billing_schedule : []
    if (meta.rental_complete) return 'complete'
    if (!sched.length) return 'no_schedule'
    const openP = sched.filter(p => !(p.invoice_no || '').trim())
    if (!openP.length && sched.length) return 'complete'
    const overdue = openP.some(p => p.due && p.due < today())
    return overdue ? 'overdue' : 'to_bill'
  }
  function nextDue(o) {
    const sched = o.metadata?.billing_schedule || []
    const openP = sched.filter(p => !(p.invoice_no || '').trim() && p.due).sort((a, b) => a.due.localeCompare(b.due))
    return openP[0]?.due || ''
  }
  function endDate(o) {
    const meta = o.metadata || {}
    if (meta.billing_end) return meta.billing_end
    const sched = meta.billing_schedule || []
    return sched.length ? sched[sched.length - 1].due : ''
  }

  const shown = useMemo(() => {
    return rows.filter(o => {
      const s = statusOf(o)
      if (filter === 'all') return true
      if (filter === 'to_bill') return s === 'to_bill' || s === 'overdue' || s === 'no_schedule'
      if (filter === 'overdue') return s === 'overdue'
      if (filter === 'billed') return (o.metadata?.billing_schedule || []).some(p => (p.invoice_no || '').trim())
      if (filter === 'complete') return s === 'complete'
      return true
    })
  }, [rows, filter])

  async function saveMeta(o, patch) {
    if (saving === o.id) return
    setSaving(o.id)
    const { data: fresh } = await supabase.from('opportunities').select('metadata').eq('id', o.id).maybeSingle()
    const base = { ...(fresh?.metadata || o.metadata || {}) }
    const meta = { ...base, ...patch }
    if (Array.isArray(patch.billing_schedule) && Array.isArray(base.billing_schedule)) {
      const localById = Object.fromEntries(patch.billing_schedule.map(p => [p.id, p]))
      const merged = base.billing_schedule.map(p => {
        const local = localById[p.id]
        if (!local) return p
        const invoice_no = (local.invoice_no || '').trim() || (p.invoice_no || '').trim()
        return { ...p, ...local, invoice_no, invoice_date: local.invoice_date || p.invoice_date || '', status: invoice_no ? 'billed' : 'to_bill' }
      })
      for (const p of patch.billing_schedule) {
        if (!merged.some(x => x.id === p.id)) merged.push(p)
      }
      meta.billing_schedule = merged
    }
    const sched = meta.billing_schedule || []
    meta.invoices = sched.filter(p => (p.invoice_no || '').trim()).map(p => ({
      id: p.id, invoice_no: p.invoice_no, invoice_date: p.invoice_date || p.due || null, generated: true,
    }))
    if (meta.invoices[0]) {
      meta.invoice_no = meta.invoices[0].invoice_no
      meta.invoice_date = meta.invoices[0].invoice_date
    }
    const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', o.id)
    setSaving('')
    if (error) { setErr(error.message); return }
    setRows(rs => rs.map(r => r.id === o.id ? { ...r, metadata: meta } : r))
  }

  function setPeriod(o, id, patch) {
    // After Start, bill dates stay fixed. Invoice number and date are still entered here so the period can be billed.
    const billingOnly = Object.keys(patch).every(k => k === 'invoice_no' || k === 'invoice_date')
    if (o.metadata?.schedule_started && editing !== o.id && !billingOnly) return
    const sched = (o.metadata?.billing_schedule || []).map(p => {
      if (p.id !== id) return p
      const next = { ...p, ...patch }
      next.status = (next.invoice_no || '').trim() ? 'billed' : 'to_bill'
      return next
    })
    saveMeta(o, { billing_schedule: sched })
  }

  function startSchedule(o) {
    if (!(o.metadata?.billing_schedule || []).length) { setErr('Build the schedule first.'); return }
    saveMeta(o, { schedule_started: true, schedule_started_at: new Date().toISOString(), schedule_locked: true })
    setEditing('')
  }

  function applyEdit(o) {
    const reason = (editReason[o.id] || '').trim()
    if (!reason) { setErr('Enter a reason to edit a started schedule.'); return }
    const edits = [...(o.metadata?.schedule_edits || []), { at: new Date().toISOString(), reason }]
    saveMeta(o, { schedule_edits: edits, schedule_locked: false })
    setEditing(o.id)
    setErr('')
  }

  function relock(o) {
    saveMeta(o, { schedule_locked: true })
    setEditing('')
    setEditReason(r => ({ ...r, [o.id]: '' }))
  }

  async function continueSameRate(o) {
    const meta = o.metadata || {}
    const sched = meta.billing_schedule || []
    const last = sched[sched.length - 1]
    const step = stepFor(meta.rental_cycle)
    const amount = periodAmount(o)
    const next = []
    let due = last ? addMonths(last.due, step) : (meta.billing_start || today())
    for (let i = 0; i < 3; i++) {
      next.push({ id: 'p' + (sched.length + i + 1), period: sched.length + i + 1, due, status: 'to_bill', invoice_no: '', invoice_date: '', amount })
      due = addMonths(due, step)
    }
    await saveMeta(o, {
      billing_schedule: [...sched, ...next],
      renewal_decision: 'same_rate',
      rental_complete: false,
      schedule_edits: [...(meta.schedule_edits || []), { at: new Date().toISOString(), reason: 'Same rate — continued on this opportunity' }],
    })
  }

  async function rateAgreement(o) {
    const meta = o.metadata || {}
    const payload = {
      company_id: o.company_id,
      name: (o.name || 'Rental') + ' — rate agreement',
      stage: 'requirement',
      deal_size: periodAmount(o) || null,
      requirement_description: 'Rate agreement for rental ' + (o.name || ''),
      state: 'active',
      metadata: {
        deal_type: 'rental',
        rental_cycle: meta.rental_cycle || 'monthly',
        copied_from: o.id,
        rate_agreement_from: o.id,
      },
    }
    const { data: created, error } = await supabase.from('opportunities').insert(payload).select('id').single()
    if (error) { setErr(error.message); return }
    await saveMeta(o, {
      renewal_decision: 'rate_agreement',
      rate_agreement_opp: created?.id || null,
      schedule_edits: [...(meta.schedule_edits || []), { at: new Date().toISOString(), reason: 'Rate agreement — new opportunity ' + (created?.id || '') }],
    })
    setErr('')
  }

  const filters = [
    ['to_bill', 'To bill'],
    ['overdue', 'Overdue'],
    ['billed', 'Billed'],
    ['complete', 'Complete'],
    ['all', 'All'],
  ]

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1200 }}>
      <PageHead eyebrow="Finance" title="Rental billing" subtitle="Build the schedule, inspect the dates, then Start. After start the dates are fixed. Edit needs a reason. A period enters P&L only after its invoice number." />
      {err && <div className="notice" style={{ marginBottom: 12, background: '#fef2f2', color: '#991b1b' }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {filters.map(([k, l]) => (
          <button key={k} type="button" className={`btn ${filter === k ? 'primary' : ''}`} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      {loading ? <div className="loading">Loading…</div> : !shown.length ? <div className="empty">No rental deals in this view.</div> : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ overflow: 'auto', maxHeight: 'calc(100vh - 240px)' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: '#475569' }}>
                  {['Company', 'Deal', 'PO', 'Cycle', 'Next due', 'Status'].map(h => (
                    <th key={h} style={{ padding: '8px 10px', position: 'sticky', top: 0, background: '#f1f5f9', zIndex: 2, fontSize: 11, textTransform: 'uppercase' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map(o => {
                  const meta = o.metadata || {}
                  const s = statusOf(o)
                  const tone = s === 'complete' ? 'green' : s === 'overdue' ? 'red' : s === 'no_schedule' ? 'slate' : 'amber'
                  const label = s === 'complete' ? 'Complete' : s === 'overdue' ? 'Overdue' : s === 'no_schedule' ? 'No schedule' : 'To bill'
                  const expanded = open === o.id
                  const started = !!meta.schedule_started
                  const locked = started && editing !== o.id
                  const dueIn = daysUntil(nextDue(o))
                  const endIn = daysUntil(endDate(o))
                  return (
                    <>
                      <tr key={o.id} onClick={() => setOpen(expanded ? '' : o.id)} style={{ cursor: 'pointer', borderBottom: '1px solid #e2e8f0', background: expanded ? '#fffbeb' : (dueIn != null && dueIn <= 7 ? '#fff7ed' : '#fff') }}>
                        <td style={{ padding: '8px 10px', fontWeight: 600 }}>{o.companies?.name || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{o.name || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{meta.purchase_order_no || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{cycleLabel(meta.rental_cycle)}</td>
                        <td style={{ padding: '8px 10px', fontWeight: dueIn != null && dueIn <= 7 ? 800 : 400, color: dueIn != null && dueIn < 0 ? '#b91c1c' : dueIn != null && dueIn <= 7 ? '#b45309' : 'inherit' }}>
                          {nextDue(o) || '—'}{dueIn != null && dueIn <= 7 ? ` · ${dueIn < 0 ? Math.abs(dueIn) + 'd overdue' : dueIn + 'd'}` : ''}
                        </td>
                        <td style={{ padding: '8px 10px' }}>
                          <Badge tone={tone}>{label}</Badge>
                          {started ? <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, color: '#047857' }}>Started</span> : null}
                        </td>
                      </tr>
                      {expanded && (
                        <tr key={o.id + '-x'}>
                          <td colSpan={6} style={{ padding: 0, background: '#fffbeb', borderBottom: '1px solid #fde68a' }}>
                            <div style={{ padding: '12px 14px' }} onClick={e => e.stopPropagation()}>
                              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10, alignItems: 'end' }}>
                                <label style={{ fontSize: 12 }}>Billing start
                                  <input className="input" type="date" style={{ minHeight: 34 }} disabled={locked} value={meta.billing_start || ''} onChange={e => saveMeta(o, { billing_start: e.target.value })} />
                                </label>
                                <label style={{ fontSize: 12 }}>End date
                                  <input className="input" type="date" style={{ minHeight: 34 }} disabled={locked} value={meta.billing_end || ''} onChange={e => saveMeta(o, { billing_end: e.target.value })} />
                                </label>
                                <label style={{ fontSize: 12 }}>Cycles
                                  <input className="input" type="number" min="1" style={{ minHeight: 34, width: 90 }} disabled={locked} value={meta.billing_cycles || ''} onChange={e => saveMeta(o, { billing_cycles: e.target.value })} />
                                </label>
                                <button type="button" className="btn" disabled={started || saving === o.id || !meta.billing_start} style={started ? { opacity: 0.45, cursor: 'not-allowed' } : {}} onClick={() => {
                                  if (started) return
                                  const amount = periodAmount(o)
                                  const sched = buildSchedule(meta.billing_start, meta.rental_cycle, meta.billing_end, meta.billing_cycles, amount)
                                  saveMeta(o, { billing_schedule: sched, rental_complete: false })
                                }}>Build schedule</button>
                                <button type="button" className="btn primary" disabled={started || !(meta.billing_schedule || []).length} onClick={() => startSchedule(o)}>Start schedule</button>
                              </div>
                              {started && (
                                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'end', marginBottom: 10 }}>
                                  <label style={{ fontSize: 12, flex: 1, minWidth: 200 }}>Edit reason
                                    <input className="input" style={{ minHeight: 34 }} placeholder="Why this schedule is being changed" value={editReason[o.id] || ''} onChange={e => setEditReason(r => ({ ...r, [o.id]: e.target.value }))} />
                                  </label>
                                  {editing !== o.id
                                    ? <button type="button" className="btn" onClick={() => applyEdit(o)}>Edit</button>
                                    : <button type="button" className="btn primary" onClick={() => relock(o)}>Lock again</button>}
                                  <span style={{ fontSize: 11, color: '#92400e' }}>Dates fixed at build. Edit only with a reason.</span>
                                </div>
                              )}
                              {endIn != null && endIn <= 30 && !meta.rental_complete && (
                                <div style={{ marginBottom: 10, padding: '8px 10px', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 8 }}>
                                  <div style={{ fontWeight: 800, color: '#92400e', marginBottom: 6 }}>Rental ends {endDate(o)} ({endIn < 0 ? Math.abs(endIn) + ' days ago' : 'in ' + endIn + ' days'})</div>
                                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                    <button type="button" className="btn" onClick={() => continueSameRate(o)}>Same rate — continue this opportunity</button>
                                    <button type="button" className="btn" onClick={() => rateAgreement(o)}>Rate agreement — new opportunity</button>
                                  </div>
                                  {meta.renewal_decision === 'same_rate' && <div style={{ fontSize: 12, marginTop: 6, color: '#047857' }}>Continued on this opportunity.</div>}
                                  {meta.renewal_decision === 'rate_agreement' && <div style={{ fontSize: 12, marginTop: 6, color: '#1d4ed8' }}>New opportunity created for the rate agreement.</div>}
                                </div>
                              )}
                              {!((meta.billing_schedule || []).length) ? (
                                <div style={{ fontSize: 12, color: '#92400e' }}>No schedule yet. Set a start date, Build, inspect the dates, then Start schedule.</div>
                              ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                                  <thead>
                                    <tr style={{ textAlign: 'left', color: '#92400e' }}>
                                      {['Period', 'Bill date', 'Status', 'Invoice', 'Date', 'Amount'].map(h => <th key={h} style={{ padding: '4px 6px' }}>{h}</th>)}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(meta.billing_schedule || []).map(p => {
                                      const billed = !!(p.invoice_no || '').trim()
                                      const overdue = !billed && p.due && p.due < today()
                                      const near = !billed && daysUntil(p.due) != null && daysUntil(p.due) <= 7
                                      return (
                                        <tr key={p.id} style={{ background: billed ? '#ecfdf5' : overdue ? '#fee2e2' : near ? '#fff7ed' : '#fff' }}>
                                          <td style={{ padding: '4px 6px' }}>{p.period}</td>
                                          <td style={{ padding: '4px 6px', fontWeight: near || overdue ? 800 : 400 }}>{p.due || '—'}</td>
                                          <td style={{ padding: '4px 6px' }}>{billed ? 'Billed' : overdue ? 'Overdue' : 'To bill'}</td>
                                          <td style={{ padding: '4px 6px' }}>
                                            <input className="input" style={{ minHeight: 30, fontSize: 12 }} value={p.invoice_no || ''} onChange={e => setPeriod(o, p.id, { invoice_no: e.target.value })} />
                                          </td>
                                          <td style={{ padding: '4px 6px' }}>
                                            <input className="input" type="date" style={{ minHeight: 30, fontSize: 12 }} value={String(p.invoice_date || '').slice(0, 10)} onChange={e => setPeriod(o, p.id, { invoice_date: e.target.value })} />
                                          </td>
                                          <td style={{ padding: '4px 6px' }}>{inr(p.amount)}</td>
                                        </tr>
                                      )
                                    })}
                                  </tbody>
                                </table>
                              )}
                              {(meta.schedule_edits || []).length > 0 && (
                                <div style={{ fontSize: 11, color: '#64748b', marginTop: 8 }}>
                                  Edits: {meta.schedule_edits.map(e => e.reason).join(' · ')}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
