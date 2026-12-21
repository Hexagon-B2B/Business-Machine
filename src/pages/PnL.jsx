import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { PageHead, Badge } from '../ui'
import { latestActiveQuote, lineCustomerTotal, lineTransferTotal } from '../lib/quotations'

function inr(n) {
  const v = Number(n) || 0
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
}

function isExcluded(lineType) {
  const lt = String(lineType || '').toLowerCase()
  return lt.includes('return') || lt === 'free' || lt.includes('free') || lt === 'returned'
}

function getFy(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = d.getMonth() + 1
  return m >= 4 ? `${y}-${String(y + 1).slice(-2)}` : `${y - 1}-${String(y).slice(-2)}`
}

function getMonth(dateStr) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  if (isNaN(d.getTime())) return ''
  return String(d.getMonth() + 1).padStart(2, '0')
}

function classifyCosts(r) {
  // Historical: put expenses into transport cost as requested.
  // Software: use the pre-split transport_cost / other_cost from dispatches.
  if (r.source === 'software') {
    return {
      transport_cost: Number(r.transport_cost) || 0,
      other_cost: Number(r.other_cost) || 0,
    }
  }
  return {
    transport_cost: Number(r.expenses) || 0,
    other_cost: 0,
  }
}

function softwareLines(opps) {
  const out = []
  for (const o of opps || []) {
    const meta = o.metadata || {}
    const company = o.companies?.legal_name || o.companies?.name || ''
    const po = meta.purchase_order_no || ''
    const invoices = Array.isArray(meta.invoices) && meta.invoices.length
      ? meta.invoices
      : [{ invoice_no: meta.invoice_no || '', invoice_date: meta.invoice_date || '' }]
    const inv = invoices.find(i => (i.invoice_no || '').trim()) || invoices[0] || {}
    const quote = latestActiveQuote(meta.quotes || [])
    const items = (quote?.quotation_items || []).filter(it => (it.line_type || 'product') !== 'upgrade')
    const dispatches = meta.dispatches || []
    const transport = dispatches.reduce((s, d) => s + (Number(d.transport_cost) || 0), 0)
    const other = dispatches.reduce((s, d) => s + (Number(d.other_cost) || 0), 0)
    const payment_status = meta.payment_status || 'Pending'
    if (!items.length) {
      out.push({
        company_name: company, rep: '', line_type: 'Sale', invoice_date: inv.invoice_date || '',
        invoice_no: inv.invoice_no || o.name || '', po_no: po, product: o.name || 'Won deal',
        bill_amount: Number(o.deal_size) || 0, vendor: '', tp_rate: null, qty: 1,
        expenses: transport + other, total_tp: null,
        final_profit: (Number(o.deal_size) || 0) - transport - other,
        remarks: '', source: 'software', opportunity_id: o.id,
        transport_cost: transport, other_cost: other, payment_status,
      })
      continue
    }
    items.forEach((it, idx) => {
      const bill = lineCustomerTotal(it)
      const tpTotal = lineTransferTotal(it)
      const isFirst = idx === 0
      const exp = isFirst ? transport + other : 0
      out.push({
        company_name: company, rep: '', line_type: it.line_type === 'charge' ? 'Charge' : 'Sale',
        invoice_date: inv.invoice_date || '', invoice_no: inv.invoice_no || o.name || '',
        po_no: po, product: [it.brand, it.product_name].filter(Boolean).join(' · ') || o.name,
        bill_amount: bill, vendor: it.vendor || '', tp_rate: it.transfer_price, qty: it.quantity,
        expenses: exp, total_tp: tpTotal, final_profit: bill - tpTotal - exp,
        remarks: '', source: 'software', opportunity_id: o.id,
        transport_cost: isFirst ? transport : 0,
        other_cost: isFirst ? other : 0,
        payment_status,
      })
    })
  }
  return out
}

export default function PnL({ go }) {
  const [manual, setManual] = useState([])
  const [software, setSoftware] = useState([])
  const [err, setErr] = useState('')
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [source, setSource] = useState('all')
  const [fy, setFy] = useState('all')
  const [month, setMonth] = useState('all')
  const [openInv, setOpenInv] = useState('')
  const [savingPay, setSavingPay] = useState('')
  const [sortKey, setSortKey] = useState('date')
  const [sortDir, setSortDir] = useState('desc')

  useEffect(() => { load() }, [])

  async function load() {
    setLoading(true)
    setErr('')
    const [{ data: lines, error: lineErr }, { data: opps, error: oppErr }] = await Promise.all([
      supabase.from('pnl_lines').select('*').order('invoice_date', { ascending: false }),
      supabase.from('opportunities').select('id, name, stage, deal_size, metadata, companies(name, legal_name)').eq('stage', 'won').neq('state', 'deleted'),
    ])
    if (lineErr && !/pnl_lines|does not exist|schema cache/i.test(lineErr.message || '')) setErr(lineErr.message)
    if (lineErr && /pnl_lines|does not exist|schema cache/i.test(lineErr.message || '')) {
      setErr('Historical P&L table is not in the database yet. Run sql/020_pnl_lines_replace.sql in Supabase. Won cases below still come from the software.')
    }
    if (oppErr) setErr(oppErr.message)
    setManual(lines || [])
    setSoftware(softwareLines(opps || []))
    setLoading(false)
  }

  async function updatePayment(group, status) {
    setSavingPay(group.key)
    try {
      if (group.opportunity_id) {
        const { data: opp } = await supabase.from('opportunities').select('metadata').eq('id', group.opportunity_id).single()
        const meta = { ...(opp?.metadata || {}), payment_status: status }
        const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', group.opportunity_id)
        if (error) throw error
      } else if (group.invoice_no && group.invoice_no !== 'No invoice') {
        const { error } = await supabase.from('pnl_lines').update({ payment_status: status }).eq('invoice_no', group.invoice_no)
        if (error) throw error
      }
      await load()
    } catch (e) {
      setErr(e.message || 'Could not update payment status')
    } finally {
      setSavingPay('')
    }
  }

  const rows = useMemo(() => {
    const softwareInvoices = new Set(
      software.map(r => (r.invoice_no || '').trim()).filter(Boolean)
    )
    // Prefer software for any invoice that exists in Won software data
    const filteredManual = manual.filter(r => !softwareInvoices.has((r.invoice_no || '').trim()))
    const all = [
      ...filteredManual.map(r => ({ ...r, source: r.source || 'manual', payment_status: r.payment_status || 'Pending' })),
      ...software,
    ]
    const term = q.trim().toLowerCase()
    return all
      .filter(r => {
        if (isExcluded(r.line_type)) return false
        if (source !== 'all' && (r.source || 'manual') !== source) return false
        if (fy !== 'all') {
          const rowFy = getFy(r.invoice_date)
          if (rowFy !== fy) return false
        }
        if (month !== 'all') {
          const rowM = getMonth(r.invoice_date)
          if (rowM !== month) return false
        }
        if (!term) return true
        return [r.company_name, r.invoice_no, r.po_no, r.product, r.vendor].some(v => String(v || '').toLowerCase().includes(term))
      })
      .map(r => ({ ...r, ...classifyCosts(r) }))
  }, [manual, software, q, source, fy, month])

  const groups = useMemo(() => {
    const map = new Map()
    for (const r of rows) {
      const key = (r.invoice_no || 'No invoice') + '|' + (r.company_name || '')
      if (!map.has(key)) {
        map.set(key, {
          key,
          invoice_no: r.invoice_no || 'No invoice',
          company: r.company_name || '',
          date: r.invoice_date || '',
          po: r.po_no || '',
          lines: [],
          opportunity_id: r.opportunity_id || null,
          payment_status: r.payment_status || 'Pending',
          source: r.source || 'manual',
        })
      }
      const g = map.get(key)
      g.lines.push(r)
      if (r.opportunity_id && !g.opportunity_id) g.opportunity_id = r.opportunity_id
      if (r.payment_status) g.payment_status = r.payment_status
      if (r.source === 'software') g.source = 'software'
    }
    let list = [...map.values()]
    list.sort((a, b) => {
      let av, bv
      if (sortKey === 'invoice') { av = a.invoice_no; bv = b.invoice_no }
      else if (sortKey === 'company') { av = a.company; bv = b.company }
      else if (sortKey === 'bill') { av = a.lines.reduce((s, r) => s + (Number(r.bill_amount) || 0), 0); bv = b.lines.reduce((s, r) => s + (Number(r.bill_amount) || 0), 0) }
      else if (sortKey === 'profit') { av = a.lines.reduce((s, r) => s + (Number(r.final_profit) || 0), 0); bv = b.lines.reduce((s, r) => s + (Number(r.final_profit) || 0), 0) }
      else { av = a.date; bv = b.date }
      if (typeof av === 'number' && typeof bv === 'number') return sortDir === 'asc' ? av - bv : bv - av
      const as = String(av || '').toLowerCase()
      const bs = String(bv || '').toLowerCase()
      if (as < bs) return sortDir === 'asc' ? -1 : 1
      if (as > bs) return sortDir === 'asc' ? 1 : -1
      return 0
    })
    return list
  }, [rows, sortKey, sortDir])

  const totals = useMemo(() => rows.reduce((s, r) => {
    s.bill += Number(r.bill_amount) || 0
    s.tp += Number(r.total_tp) || 0
    s.transport += Number(r.transport_cost) || 0
    s.other += Number(r.other_cost) || 0
    s.profit += Number(r.final_profit) || 0
    return s
  }, { bill: 0, tp: 0, transport: 0, other: 0, profit: 0 }), [rows])

  const fyOptions = useMemo(() => {
    const set = new Set()
    ;[...manual, ...software].forEach(r => {
      const f = getFy(r.invoice_date)
      if (f) set.add(f)
    })
    return ['all', ...[...set].sort().reverse()]
  }, [manual, software])

  const monthOptions = [
    { v: 'all', l: 'All months' },
    { v: '04', l: 'Apr' }, { v: '05', l: 'May' }, { v: '06', l: 'Jun' },
    { v: '07', l: 'Jul' }, { v: '08', l: 'Aug' }, { v: '09', l: 'Sep' },
    { v: '10', l: 'Oct' }, { v: '11', l: 'Nov' }, { v: '12', l: 'Dec' },
    { v: '01', l: 'Jan' }, { v: '02', l: 'Feb' }, { v: '03', l: 'Mar' },
  ]

  const paymentOptions = ['Pending', 'Partial', 'Paid', 'Overdue']

  function toggleSort(key) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('desc') }
  }

  function sortMark(key) {
    if (sortKey !== key) return ''
    return sortDir === 'asc' ? ' ↑' : ' ↓'
  }

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1400 }}>
      <PageHead eyebrow="Finance" title="P&L" subtitle="Primary invoice summary. Expand any row for line-item P&L. Software Won data takes precedence over the year import for matching invoices. Returned and Free excluded." />
      {err && <div className="notice" style={{ marginBottom: 12, background: '#fffbeb', color: '#92400e' }}>{err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 14 }}>
        {[
          ['Invoices', groups.length],
          ['Invoice value', inr(totals.bill)],
          ['Total TP', inr(totals.tp)],
          ['Transport', inr(totals.transport)],
          ['Other cost', inr(totals.other)],
          ['Final profit', inr(totals.profit)],
        ].map(([k, v]) => (
          <div key={k} className="card" style={{ padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{k}</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search company, invoice, PO, product…" value={q} onChange={e => setQ(e.target.value)} />
        <select className="input" style={{ maxWidth: 140, minHeight: 40 }} value={fy} onChange={e => setFy(e.target.value)}>
          {fyOptions.map(f => <option key={f} value={f}>{f === 'all' ? 'All FY' : f}</option>)}
        </select>
        <select className="input" style={{ maxWidth: 130, minHeight: 40 }} value={month} onChange={e => setMonth(e.target.value)}>
          {monthOptions.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}
        </select>
        {['all', 'manual', 'software'].map(s => (
          <button key={s} type="button" className={`btn ${source === s ? 'primary' : ''}`} onClick={() => setSource(s)}>
            {s === 'all' ? 'All' : s === 'manual' ? 'Year import' : 'From Won'}
          </button>
        ))}
      </div>
      {loading ? <div className="loading">Loading…</div> : !groups.length ? <div className="empty">No P&L lines yet.</div> : (
        <div className="card" style={{ overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, minWidth: 980 }}>
              <thead>
                <tr style={{ background: '#f8fafc', color: '#475569', textAlign: 'left', borderBottom: '2px solid #e2e8f0' }}>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Sl No</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em', cursor: 'pointer' }} onClick={() => toggleSort('invoice')}>Invoice No / Company{sortMark('invoice')}</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em', cursor: 'pointer' }} onClick={() => toggleSort('bill')}>Total Invoice Value{sortMark('bill')}</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Total Transfer Price</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Other Cost</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Transport Cost</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em', cursor: 'pointer' }} onClick={() => toggleSort('profit')}>Final Profit{sortMark('profit')}</th>
                  <th style={{ padding: '10px 8px', fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.03em' }}>Payment Status</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g, idx) => {
                  const bill = g.lines.reduce((s, r) => s + (Number(r.bill_amount) || 0), 0)
                  const tp = g.lines.reduce((s, r) => s + (Number(r.total_tp) || 0), 0)
                  const transport = g.lines.reduce((s, r) => s + (Number(r.transport_cost) || 0), 0)
                  const other = g.lines.reduce((s, r) => s + (Number(r.other_cost) || 0), 0)
                  const profit = g.lines.reduce((s, r) => s + (Number(r.final_profit) || 0), 0)
                  const open = openInv === g.key
                  return (
                    <>
                      <tr
                        key={g.key}
                        style={{ background: idx % 2 ? '#f8fafc' : '#fff', cursor: 'pointer', borderBottom: '1px solid #e2e8f0' }}
                        onClick={() => setOpenInv(open ? '' : g.key)}
                      >
                        <td style={{ padding: '10px 8px', fontWeight: 600 }}>{idx + 1}</td>
                        <td style={{ padding: '10px 8px' }}>
                          <div style={{ fontWeight: 700 }}>{g.invoice_no}</div>
                          <div style={{ fontSize: 12, color: '#64748b' }}>{g.company}{g.po ? ` · PO ${g.po}` : ''}{g.date ? ` · ${g.date}` : ''}</div>
                        </td>
                        <td style={{ padding: '10px 8px', fontWeight: 700 }}>{inr(bill)}</td>
                        <td style={{ padding: '10px 8px' }}>{inr(tp)}</td>
                        <td style={{ padding: '10px 8px' }}>{inr(other)}</td>
                        <td style={{ padding: '10px 8px' }}>{inr(transport)}</td>
                        <td style={{ padding: '10px 8px', fontWeight: 700, color: profit < 0 ? '#b91c1c' : '#047857' }}>{inr(profit)}</td>
                        <td style={{ padding: '10px 8px' }} onClick={e => e.stopPropagation()}>
                          <select
                            className="input"
                            style={{ minHeight: 32, padding: '4px 8px', fontSize: 12, maxWidth: 120 }}
                            value={g.payment_status || 'Pending'}
                            disabled={savingPay === g.key}
                            onChange={e => updatePayment(g, e.target.value)}
                          >
                            {paymentOptions.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                          </select>
                        </td>
                      </tr>
                      {open && (
                        <tr key={g.key + '-detail'}>
                          <td colSpan={8} style={{ padding: 0, background: '#f1f5f9' }}>
                            <div style={{ padding: '12px 16px', overflowX: 'auto' }}>
                              <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 8 }}>Line-item P&L {g.source === 'software' ? '(from Won)' : '(from import)'}</div>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, background: '#fff' }}>
                                <thead>
                                  <tr style={{ color: '#64748b', textAlign: 'left' }}>
                                    {['Product', 'Vendor', 'Qty', 'Bill', 'TP', 'Transport', 'Other', 'Profit', 'Source'].map(h => (
                                      <th key={h} style={{ padding: '6px 4px', borderBottom: '1px solid #e2e8f0' }}>{h}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {g.lines.map((r, i) => (
                                    <tr key={i} style={{ background: i % 2 ? '#f8fafc' : '#fff' }}>
                                      <td style={{ padding: '6px 4px' }}>{r.product || '—'}</td>
                                      <td style={{ padding: '6px 4px' }}>{r.vendor || '—'}</td>
                                      <td style={{ padding: '6px 4px' }}>{r.qty ?? '—'}</td>
                                      <td style={{ padding: '6px 4px' }}>{inr(r.bill_amount)}</td>
                                      <td style={{ padding: '6px 4px' }}>{r.total_tp != null ? inr(r.total_tp) : '—'}</td>
                                      <td style={{ padding: '6px 4px' }}>{inr(r.transport_cost)}</td>
                                      <td style={{ padding: '6px 4px' }}>{inr(r.other_cost)}</td>
                                      <td style={{ padding: '6px 4px', color: Number(r.final_profit) < 0 ? '#b91c1c' : '#047857' }}>{inr(r.final_profit)}</td>
                                      <td style={{ padding: '6px 4px' }}><Badge tone={r.source === 'software' ? 'green' : 'gray'}>{r.source === 'software' ? 'Won' : 'Import'}</Badge></td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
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
