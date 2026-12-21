import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { PageHead, Badge } from '../ui'
import { latestActiveQuote, lineCustomerTotal, lineTransferTotal } from '../lib/quotations'

function inr(n) {
  const v = Number(n) || 0
  return '₹' + v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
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
    const dispatchExp = (meta.dispatches || []).reduce((s, d) => s + (Number(d.transport_cost) || 0) + (Number(d.other_cost) || 0), 0)
    if (!items.length) {
      out.push({
        company_name: company, rep: '', line_type: 'Sale', invoice_date: inv.invoice_date || '',
        invoice_no: inv.invoice_no || o.name || '', po_no: po, product: o.name || 'Won deal',
        bill_amount: Number(o.deal_size) || 0, vendor: '', tp_rate: null, qty: 1,
        expenses: dispatchExp, total_tp: null, final_profit: (Number(o.deal_size) || 0) - dispatchExp,
        remarks: '', source: 'software', opportunity_id: o.id,
      })
      continue
    }
    items.forEach((it, idx) => {
      const bill = lineCustomerTotal(it)
      const tpTotal = lineTransferTotal(it)
      const exp = idx === 0 ? dispatchExp : 0
      out.push({
        company_name: company, rep: '', line_type: it.line_type === 'charge' ? 'Charge' : 'Sale',
        invoice_date: inv.invoice_date || '', invoice_no: inv.invoice_no || o.name || '',
        po_no: po, product: [it.brand, it.product_name].filter(Boolean).join(' · ') || o.name,
        bill_amount: bill, vendor: it.vendor || '', tp_rate: it.transfer_price, qty: it.quantity,
        expenses: exp, total_tp: tpTotal, final_profit: bill - tpTotal - exp,
        remarks: '', source: 'software', opportunity_id: o.id,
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
  const [openInv, setOpenInv] = useState('')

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
      setErr('Historical P&L table is not in the database yet. Run sql/019_pnl_lines.sql in Supabase. Won cases below still come from the software.')
    }
    if (oppErr) setErr(oppErr.message)
    setManual(lines || [])
    setSoftware(softwareLines(opps || []))
    setLoading(false)
  }

  const rows = useMemo(() => {
    const all = [...manual.map(r => ({ ...r, source: r.source || 'manual' })), ...software]
    const term = q.trim().toLowerCase()
    return all.filter(r => {
      if (source !== 'all' && (r.source || 'manual') !== source) return false
      if (!term) return true
      return [r.company_name, r.invoice_no, r.po_no, r.product, r.vendor].some(v => String(v || '').toLowerCase().includes(term))
    })
  }, [manual, software, q, source])

  const groups = useMemo(() => {
    const map = new Map()
    for (const r of rows) {
      const key = (r.invoice_no || 'No invoice') + '|' + (r.company_name || '')
      if (!map.has(key)) map.set(key, { key, invoice_no: r.invoice_no || 'No invoice', company: r.company_name || '', date: r.invoice_date || '', po: r.po_no || '', lines: [] })
      map.get(key).lines.push(r)
    }
    return [...map.values()].sort((a, b) => String(b.date).localeCompare(String(a.date)))
  }, [rows])

  const totals = useMemo(() => rows.reduce((s, r) => {
    s.bill += Number(r.bill_amount) || 0
    s.tp += Number(r.total_tp) || 0
    s.exp += Number(r.expenses) || 0
    s.profit += Number(r.final_profit) || 0
    return s
  }, { bill: 0, tp: 0, exp: 0, profit: 0 }), [rows])

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1280 }}>
      <PageHead eyebrow="Finance" title="P&L" subtitle="Invoice-wise. Historical year is the manual feed. After a case is Won, the software adds it." />
      {err && <div className="notice" style={{ marginBottom: 12, background: '#fffbeb', color: '#92400e' }}>{err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 14 }}>
        {[
          ['Invoices', groups.length],
          ['Bill', inr(totals.bill)],
          ['Total TP', inr(totals.tp)],
          ['Expenses', inr(totals.exp)],
          ['Final profit', inr(totals.profit)],
        ].map(([k, v]) => (
          <div key={k} className="card" style={{ padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>{k}</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{v}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <input className="input" style={{ maxWidth: 320 }} placeholder="Search company, invoice, PO, product…" value={q} onChange={e => setQ(e.target.value)} />
        {['all', 'manual', 'software'].map(s => (
          <button key={s} type="button" className={`btn ${source === s ? 'primary' : ''}`} onClick={() => setSource(s)}>
            {s === 'all' ? 'All' : s === 'manual' ? 'Year import' : 'From Won'}
          </button>
        ))}
      </div>
      {loading ? <div className="loading">Loading…</div> : !groups.length ? <div className="empty">No P&L lines yet.</div> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {groups.map(g => {
            const bill = g.lines.reduce((s, r) => s + (Number(r.bill_amount) || 0), 0)
            const profit = g.lines.reduce((s, r) => s + (Number(r.final_profit) || 0), 0)
            const open = openInv === g.key
            return (
              <div key={g.key} className="card" style={{ overflow: 'hidden' }}>
                <button type="button" onClick={() => setOpenInv(open ? '' : g.key)} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 14px', background: 'transparent', border: 0, cursor: 'pointer', textAlign: 'left' }}>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 800 }}>{g.invoice_no}</span>
                    <span style={{ display: 'block', fontSize: 12, color: '#64748b' }}>{g.company}{g.po ? ` · PO ${g.po}` : ''}{g.date ? ` · ${g.date}` : ''}</span>
                  </span>
                  <span style={{ textAlign: 'right', flexShrink: 0 }}>
                    <span style={{ display: 'block', fontWeight: 800 }}>{inr(bill)}</span>
                    <span style={{ display: 'block', fontSize: 12, color: profit < 0 ? '#b91c1c' : '#047857' }}>{inr(profit)}</span>
                  </span>
                </button>
                {open && (
                  <div style={{ padding: '0 12px 12px', overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                      <thead>
                        <tr style={{ color: '#64748b', textAlign: 'left' }}>
                          {['Product', 'Vendor', 'Qty', 'Bill', 'TP', 'Exp', 'Profit', 'Source'].map(h => <th key={h} style={{ padding: '6px 4px', borderBottom: '1px solid #e2e8f0' }}>{h}</th>)}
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
                            <td style={{ padding: '6px 4px' }}>{inr(r.expenses)}</td>
                            <td style={{ padding: '6px 4px', color: Number(r.final_profit) < 0 ? '#b91c1c' : '#047857' }}>{inr(r.final_profit)}</td>
                            <td style={{ padding: '6px 4px' }}><Badge tone={r.source === 'software' ? 'green' : 'gray'}>{r.source === 'software' ? 'Won' : 'Import'}</Badge></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
