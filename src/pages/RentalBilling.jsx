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
    out.push({
      id: 'p' + (i + 1),
      period: i + 1,
      due,
      status: 'to_bill',
      invoice_no: '',
      invoice_date: '',
      amount,
    })
    due = addMonths(due, step)
    if (!due) break
  }
  return out
}
function today() { return new Date().toISOString().slice(0, 10) }

export default function RentalBilling({ go }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')
  const [filter, setFilter] = useState('to_bill')
  const [open, setOpen] = useState('')
  const [saving, setSaving] = useState('')

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true); setErr('')
    const { data, error } = await supabase
      .from('opportunities')
      .select('id, name, stage, deal_size, metadata, companies(name, legal_name)')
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
    setSaving(o.id)
    const meta = { ...(o.metadata || {}), ...patch }
    // Keep invoices in sync so P&L reads billed periods.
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
    const sched = (o.metadata?.billing_schedule || []).map(p => p.id === id ? { ...p, ...patch, status: (patch.invoice_no ?? p.invoice_no) ? 'billed' : 'to_bill' } : p)
    saveMeta(o, { billing_schedule: sched })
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
      <PageHead eyebrow="Finance" title="Rental billing" subtitle="One row per rental. Expand for the billing schedule. A period enters P&L only after its invoice number is entered." />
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
                  return (
                    <>
                      <tr key={o.id} onClick={() => setOpen(expanded ? '' : o.id)} style={{ cursor: 'pointer', borderBottom: '1px solid #e2e8f0', background: expanded ? '#fffbeb' : '#fff' }}>
                        <td style={{ padding: '8px 10px', fontWeight: 600 }}>{o.companies?.name || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{o.name || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{meta.purchase_order_no || '—'}</td>
                        <td style={{ padding: '8px 10px' }}>{cycleLabel(meta.rental_cycle)}</td>
                        <td style={{ padding: '8px 10px' }}>{nextDue(o) || '—'}</td>
                        <td style={{ padding: '8px 10px' }}><Badge tone={tone}>{label}</Badge></td>
                      </tr>
                      {expanded && (
                        <tr key={o.id + '-x'}>
                          <td colSpan={6} style={{ padding: 0, background: '#fffbeb', borderBottom: '1px solid #fde68a' }}>
                            <div style={{ padding: '12px 14px' }} onClick={e => e.stopPropagation()}>
                              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 10, alignItems: 'end' }}>
                                <label style={{ fontSize: 12 }}>Billing start
                                  <input className="input" type="date" style={{ minHeight: 34 }} value={meta.billing_start || ''} onChange={e => saveMeta(o, { billing_start: e.target.value })} />
                                </label>
                                <label style={{ fontSize: 12 }}>End date
                                  <input className="input" type="date" style={{ minHeight: 34 }} value={meta.billing_end || ''} onChange={e => saveMeta(o, { billing_end: e.target.value })} />
                                </label>
                                <label style={{ fontSize: 12 }}>Cycles
                                  <input className="input" type="number" min="1" style={{ minHeight: 34, width: 90 }} value={meta.billing_cycles || ''} onChange={e => saveMeta(o, { billing_cycles: e.target.value })} />
                                </label>
                                <button type="button" className="btn primary" disabled={saving === o.id || !meta.billing_start} onClick={() => {
                                  const amount = periodAmount(o)
                                  const sched = buildSchedule(meta.billing_start, meta.rental_cycle, meta.billing_end, meta.billing_cycles, amount)
                                  saveMeta(o, { billing_schedule: sched, rental_complete: false })
                                }}>Build schedule</button>
                                <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <input type="checkbox" checked={!!meta.rental_complete} onChange={e => saveMeta(o, { rental_complete: e.target.checked })} />
                                  Complete end bill
                                </label>
                              </div>
                              {!((meta.billing_schedule || []).length) ? (
                                <div style={{ fontSize: 12, color: '#92400e' }}>No schedule yet. Set a start date, then Build schedule.</div>
                              ) : (
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                                  <thead>
                                    <tr style={{ textAlign: 'left', color: '#92400e' }}>
                                      {['Period', 'Due', 'Status', 'Invoice', 'Date', 'Amount'].map(h => <th key={h} style={{ padding: '4px 6px' }}>{h}</th>)}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(meta.billing_schedule || []).map(p => {
                                      const billed = !!(p.invoice_no || '').trim()
                                      const overdue = !billed && p.due && p.due < today()
                                      return (
                                        <tr key={p.id} style={{ background: billed ? '#ecfdf5' : overdue ? '#fee2e2' : '#fff' }}>
                                          <td style={{ padding: '4px 6px' }}>{p.period}</td>
                                          <td style={{ padding: '4px 6px' }}>{p.due || '—'}</td>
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
