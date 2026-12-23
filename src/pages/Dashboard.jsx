import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { runDailyTriggerScan, getTriggerConfig, saveTriggerConfig } from '../triggers'
import { DEFAULT_TRIGGER_CONFIG } from '../constants'
import { latestActiveQuote, lineCustomerTotal, lineTransferTotal } from '../lib/quotations'
import { PageHead, Badge } from '../ui'


function softwareMoney(opp) {
  const meta = opp.metadata || {}
  const quote = latestActiveQuote(meta.quotes || [])
  const items = (quote?.quotation_items || []).filter(it => (it.line_type || 'product') !== 'upgrade')
  const dispatches = meta.dispatches || []
  const transport = dispatches.reduce((n, d) => n + (Number(d.transport_cost) || 0), 0)
  const other = dispatches.reduce((n, d) => n + (Number(d.other_cost) || 0), 0)
  let sale = 0
  let tp = 0
  if (!items.length) sale = Number(opp.deal_size) || 0
  else {
    for (const it of items) {
      sale += lineCustomerTotal(it)
      tp += lineTransferTotal(it)
    }
  }
  return { sale, tp, transport, other, profit: sale - tp - transport - other }
}

const sectionTitle = {
  fontSize: 11,
  fontWeight: 800,
  letterSpacing: '0.05em',
  textTransform: 'uppercase',
  color: '#64748b',
  margin: 0,
}

export default function Dashboard({ go }) {
  const [stats, setStats] = useState({ companies: 0, contacts: 0, openTasks: 0, meetings: 0, openOpps: 0, research: 0 })
  const [overdue, setOverdue] = useState([])
  const [scheduled, setScheduled] = useState([])
  const [triggerWork, setTriggerWork] = useState([])
  const [recentMeetings, setRecentMeetings] = useState([])
  const [dormant, setDormant] = useState([])
  const [dormantCount, setDormantCount] = useState(0)
  const [pnlSummary, setPnlSummary] = useState(null)
  const [rentalDue, setRentalDue] = useState([])
  const [rentalEnding, setRentalEnding] = useState([])
  const [showDormant, setShowDormant] = useState(false)
  const [loading, setLoading] = useState(true)
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState(null)
  const [cfg, setCfg] = useState(() => getTriggerConfig())
  const [showCfg, setShowCfg] = useState(false)
  const [cfgMsg, setCfgMsg] = useState('')
  const [moneyRange, setMoneyRange] = useState('month')
  const [openPanel, setOpenPanel] = useState('')
  const [workTab, setWorkTab] = useState('overdue')
  const [invoices, setInvoices] = useState([])
  const [pipeline, setPipeline] = useState([])

  useEffect(() => {
    let on = true
    ;(async () => {
      const [{ data: lines }, { data: opps }] = await Promise.all([
        supabase.from('pnl_lines').select('bill_amount, final_profit, invoice_no'),
        supabase.from('opportunities').select('id, deal_size, metadata').eq('stage', 'won').neq('state', 'deleted'),
      ])
      const bill = (lines || []).reduce((n, r) => n + (Number(r.bill_amount) || 0), 0) + (opps || []).reduce((n, r) => n + (Number(r.deal_size) || 0), 0)
      const profit = (lines || []).reduce((n, r) => n + (Number(r.final_profit) || 0), 0)
      const invoices = new Set([...(lines || []).map(r => r.invoice_no).filter(Boolean), ...(opps || []).map(r => (r.metadata?.invoice_no || r.id))])
      if (on) setPnlSummary({ bill, profit, invoices: invoices.size, won: (opps || []).length })
    })()
    return () => { on = false }
  }, [])

  useEffect(() => { load() }, [])

  async function load() {
    const today = new Date().toISOString().slice(0, 10)
    const [c, ct, tOpen, m, o, rq, tasksOver, tasksUser, tasksTrig, meets] = await Promise.all([
      supabase.from('companies').select('id', { count: 'exact', head: true }).neq('state', 'deleted'),
      supabase.from('contacts').select('id', { count: 'exact', head: true }).neq('state', 'deleted'),
      supabase.from('tasks').select('id', { count: 'exact', head: true }).neq('state', 'deleted').in('status', ['open', 'in_progress']),
      supabase.from('meetings_calls').select('id', { count: 'exact', head: true }).neq('state', 'deleted'),
      supabase.from('opportunities').select('id', { count: 'exact', head: true }).neq('state', 'deleted').not('stage', 'in', '(won,lost)'),
      supabase.from('research_queue').select('id', { count: 'exact', head: true }).neq('status', 'completed'),
      supabase.from('tasks').select('id, title, due_at, priority, status, source, company_id, companies(name)').neq('state', 'deleted').in('status', ['open', 'in_progress']).lt('due_at', today).order('due_at').limit(10),
      supabase.from('tasks').select('id, title, due_at, priority, status, source, metadata, company_id, companies(name)').neq('state', 'deleted').in('status', ['open', 'in_progress']).or('source.is.null,source.eq.user').order('due_at').limit(10),
      supabase.from('tasks').select('id, title, due_at, priority, status, source, metadata, company_id, companies(name)').neq('state', 'deleted').in('status', ['open', 'in_progress']).in('source', ['trigger', 'research']).order('due_at').limit(15),
      supabase.from('meetings_calls').select('id, subject, type, outcome, next_action, scheduled_at, company_id').neq('state', 'deleted').order('scheduled_at', { ascending: false }).limit(6),
    ])
    setStats({
      companies: c.count || 0, contacts: ct.count || 0, openTasks: tOpen.count || 0,
      meetings: m.count || 0, openOpps: o.count || 0, research: rq.count || 0,
    })
    setOverdue(tasksOver.data || [])
    setScheduled((tasksUser.data || []).filter(t => t.source !== 'trigger' && t.source !== 'research').slice(0, 8))
    setTriggerWork(tasksTrig.data || [])
    setRecentMeetings(meets.data || [])

    const { data: rentals } = await supabase
      .from('opportunities')
      .select('id, name, metadata, companies(name)')
      .eq('metadata->>deal_type', 'rental')
      .neq('state', 'deleted')
    const dueSoon = []
    const ending = []
    const todayD = new Date()
    for (const r of rentals || []) {
      const meta = r.metadata || {}
      const sched = meta.billing_schedule || []
      const openP = sched.filter(p => !(p.invoice_no || '').trim() && p.due).sort((a, b) => a.due.localeCompare(b.due))
      const next = openP[0]
      if (next) {
        const d = Math.round((new Date(next.due).getTime() - todayD.getTime()) / 86400000)
        if (d <= 7) dueSoon.push({ id: r.id, name: r.name, company: r.companies?.name || '', due: next.due, days: d })
      }
      const end = meta.billing_end || (sched.length ? sched[sched.length - 1].due : '')
      if (end && !meta.rental_complete) {
        const d = Math.round((new Date(end).getTime() - todayD.getTime()) / 86400000)
        if (d <= 30) ending.push({ id: r.id, name: r.name, company: r.companies?.name || '', end, days: d })
      }
    }
    setRentalDue(dueSoon)
    setRentalEnding(ending)

    const sixMonthsAgo = new Date()
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
    const cutoff = sixMonthsAgo.toISOString().slice(0, 10)
    const { data: wonRows } = await supabase
      .from('opportunities')
      .select('company_id, metadata, updated_at')
      .eq('stage', 'won')
      .neq('state', 'deleted')
      .gte('updated_at', cutoff)
    const billedOn = {}
    for (const w of wonRows || []) {
      if (!w.company_id) continue
      const d = String(w.metadata?.invoice_date || w.updated_at || '').slice(0, 10)
      if (d && d >= cutoff && (!billedOn[w.company_id] || d > billedOn[w.company_id])) billedOn[w.company_id] = d
    }
    const billedIds = Object.keys(billedOn)
    let dormantQuery = supabase
      .from('companies')
      .select('id, name, lifecycle_status, last_billed_at, city, industry', { count: 'exact' })
      .neq('state', 'deleted')
      .eq('lifecycle_status', 'active')
      .or('last_billed_at.is.null,last_billed_at.lt.' + cutoff)
      .order('last_billed_at', { ascending: true, nullsFirst: true })
      .limit(50)
    if (billedIds.length) dormantQuery = dormantQuery.not('id', 'in', '(' + billedIds.join(',') + ')')
    const { data: activeCos, count: activeCnt } = await dormantQuery
    setDormant(activeCos || [])
    setDormantCount(activeCnt || (activeCos || []).length)
    if (billedIds.length) {
      Promise.all(billedIds.slice(0, 40).map(id =>
        supabase.from('companies').update({ last_billed_at: billedOn[id] }).eq('id', id).or('last_billed_at.is.null,last_billed_at.lt.' + cutoff)
      )).catch(() => {})
    }
    const [{ data: pnlRows }, { data: openRows }, { data: wonPay }] = await Promise.all([
      supabase.from('pnl_lines').select('invoice_no, company_name, bill_amount, final_profit, invoice_date, payment_status'),
      supabase.from('opportunities').select('id, name, deal_size, stage, companies(name)').neq('state', 'deleted').not('stage', 'in', '(won,lost)'),
      supabase.from('opportunities').select('id, name, deal_size, metadata, companies(name)').eq('stage', 'won').neq('state', 'deleted'),
    ])
    const byInv = new Map()
    for (const r of pnlRows || []) {
      const inv = (r.invoice_no || '').trim()
      const key = inv || ('p-' + (r.company_name || '') + '-' + (r.invoice_date || '') + '-' + byInv.size)
      const cur = byInv.get(key) || { key, label: r.company_name || 'Invoice', ref: inv, amount: 0, profit: 0, date: String(r.invoice_date || '').slice(0, 10), paid: true, source: 'import' }
      cur.amount += Number(r.bill_amount) || 0
      cur.profit += Number(r.final_profit) || 0
      if (r.company_name) cur.label = r.company_name
      if (!cur.date && r.invoice_date) cur.date = String(r.invoice_date).slice(0, 10)
      if (String(r.payment_status || 'Pending') !== 'Paid') cur.paid = false
      byInv.set(key, cur)
    }
    for (const w of wonPay || []) {
      const meta = w.metadata || {}
      const money = softwareMoney(w)
      const isRental = meta.deal_type === 'rental'
      const fromSchedule = Array.isArray(meta.billing_schedule)
        ? meta.billing_schedule.filter(x => (x.invoice_no || '').trim()).map(x => ({ invoice_no: x.invoice_no, invoice_date: x.invoice_date || x.due || '' }))
        : []
      const invs = fromSchedule.length
        ? fromSchedule
        : (Array.isArray(meta.invoices) && meta.invoices.length ? meta.invoices : [{ invoice_no: meta.invoice_no || '', invoice_date: meta.invoice_date || '' }])
      const generated = invs.filter(i => (i.invoice_no || '').trim())
      const list = isRental ? generated : [generated[0] || invs[0] || {}]
      if (isRental && !list.length) continue
      for (const inv of list) {
        const no = (inv.invoice_no || '').trim()
        const paid = String(meta.payment_status || 'Pending') === 'Paid'
        const row = {
          key: no ? ('s-' + no) : ('w-' + w.id),
          label: w.companies?.name || w.name || 'Won',
          ref: no || w.name || '',
          amount: Number(w.deal_size) || money.sale,
          profit: money.profit,
          date: String(inv.invoice_date || meta.invoice_date || '').slice(0, 10),
          paid,
          source: 'software',
        }
        if (no && byInv.has(no)) byInv.set(no, row)
        else byInv.set(row.key, row)
      }
    }
    setInvoices([...byInv.values()])
    setPipeline((openRows || []).map(r => ({
      id: r.id, name: r.name, company: r.companies?.name || '', amount: Number(r.deal_size) || 0, stage: r.stage,
    })))
    setLoading(false)
  }

  async function generate() {
    setRunning(true)
    setResult(null)
    const r = await runDailyTriggerScan(supabase)
    setResult(r)
    setRunning(false)
    await load()
  }

  function saveCfg() {
    saveTriggerConfig(cfg)
    setCfgMsg('Criteria saved. Next Generate uses these rules.')
    setTimeout(() => setCfgMsg(''), 3500)
  }

  function resetCfg() {
    setCfg({ ...DEFAULT_TRIGGER_CONFIG })
    saveTriggerConfig(DEFAULT_TRIGGER_CONFIG)
    setCfgMsg('Reset to defaults.')
    setTimeout(() => setCfgMsg(''), 3000)
  }

  function taskRow(t, accent) {
    const due = t.due_at ? new Date(t.due_at).toLocaleDateString() : null
    return (
      <div
        key={t.id}
        role="button"
        tabIndex={0}
        onClick={() => go('tasks')}
        onKeyDown={e => { if (e.key === 'Enter') go('tasks') }}
        style={{
          padding: '7px 0',
          borderBottom: '1px solid #f1f5f9',
          fontSize: 13,
          cursor: 'pointer',
          lineHeight: 1.3,
        }}
      >
        <div style={{ fontWeight: 600, color: '#0f172a' }}>{t.title}</div>
        <div style={{ color: '#64748b', display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2, fontSize: 12, alignItems: 'center' }}>
          {t.companies?.name && <span style={{ color: accent, fontWeight: 600 }}>{t.companies.name}</span>}
          {due && <span>Due {due}</span>}
          {t.priority && t.priority !== 'medium' && (
            <Badge tone={t.priority === 'high' ? 'red' : 'gray'}>{t.priority}</Badge>
          )}
        </div>
      </div>
    )
  }

  function WorkCard({ title, count, actionLabel, onAction, children, empty, accent }) {
    const accentColor = accent === 'red' ? '#ef4444' : accent === 'blue' ? '#2563eb' : accent === 'slate' ? '#94a3b8' : null
    return (
      <div
        className="card"
        style={{
          padding: '12px 14px',
          display: 'flex',
          flexDirection: 'column',
          minHeight: 0,
          borderLeft: accentColor ? `3px solid ${accentColor}` : undefined,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <h2 style={sectionTitle}>{title}</h2>
            {count > 0 && (
              <span style={{
                fontSize: 11,
                fontWeight: 700,
                color: accent === 'red' ? '#991b1b' : accent === 'blue' ? '#1e40af' : '#475569',
                background: accent === 'red' ? '#fee2e2' : accent === 'blue' ? '#dbeafe' : '#f1f5f9',
                borderRadius: 999,
                padding: '1px 7px',
                flexShrink: 0,
              }}>{count}</span>
            )}
          </div>
          {onAction && (
            <button type="button" className="btn" style={{ fontSize: 11, padding: '3px 9px', minHeight: 0, flexShrink: 0 }} onClick={onAction}>
              {actionLabel || 'View'}
            </button>
          )}
        </div>
        <div style={{ flex: 1, overflow: 'auto', maxHeight: 280 }}>
          {children || (
            <div style={{ padding: '18px 6px', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
              {empty}
            </div>
          )}
        </div>
      </div>
    )
  }

  function boundsFor(range) {
    const now = new Date()
    if (range === 'all') return null
    if (range === 'quarter') {
      const q = Math.floor(now.getMonth() / 3)
      return { start: new Date(now.getFullYear(), q * 3, 1), end: new Date(now.getFullYear(), q * 3 + 3, 0, 23, 59, 59) }
    }
    return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59) }
  }
  function inWindow(dateStr, bounds) {
    if (!bounds) return true
    if (!dateStr) return false
    const d = new Date(dateStr)
    return !isNaN(d.getTime()) && d >= bounds.start && d <= bounds.end
  }
  const money = useMemo(() => {
    const bounds = boundsFor(moneyRange)
    const cut = new Date()
    cut.setDate(cut.getDate() - 30)
    const cutStr = cut.toISOString().slice(0, 10)
    const sum = rows => rows.reduce((n, r) => n + (Number(r.amount) || 0), 0)
    const sumP = rows => rows.reduce((n, r) => n + (Number(r.profit) || 0), 0)
    const sales = invoices.filter(r => inWindow(r.date, bounds))
    const collected = sales.filter(r => r.paid)
    const outstanding = invoices.filter(r => !r.paid)
    const overduePay = outstanding.filter(r => r.date && r.date < cutStr)
    return {
      sales, salesAmt: sum(sales),
      collected, collectedAmt: sum(collected),
      profitAmt: sumP(sales),
      outstanding, outstandingAmt: sum(outstanding),
      overduePay, overduePayAmt: sum(overduePay),
      pipelineAmt: pipeline.reduce((n, r) => n + (Number(r.amount) || 0), 0),
    }
  }, [invoices, pipeline, moneyRange])

  function inr(n) {
    return '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })
  }

  if (loading) return <div className="loading">Loading…</div>

  const kpiCards = [
    { label: 'Companies', value: stats.companies, page: 'companies' },
    { label: 'Contacts', value: stats.contacts, page: 'contacts' },
    { label: 'Open tasks', value: stats.openTasks, page: 'tasks' },
    { label: 'Meetings', value: stats.meetings, page: 'meetings' },
    { label: 'Open opps', value: stats.openOpps, page: 'opportunities' },
    { label: 'Research', value: stats.research, page: 'research' },
  ]

  return (
    <div style={{ padding: '20px 24px', maxWidth: 1280 }}>
      <PageHead
        eyebrow="Daily"
        title="Action Centre"
        subtitle="What needs attention today — tasks, triggers, and follow-ups."
      >
        <button type="button" className="btn" onClick={() => setShowCfg(s => !s)}>
          {showCfg ? 'Hide criteria' : 'Trigger criteria'}
        </button>
        <button type="button" className="btn primary" disabled={running} onClick={generate}>
          {running ? 'Generating…' : 'Generate trigger work'}
        </button>
      </PageHead>

      {showCfg && (
        <div className="card" style={{ marginBottom: 14, padding: 14 }}>
          <div style={{ marginBottom: 10 }}>
            <h2 style={{ ...sectionTitle, marginBottom: 4 }}>Trigger criteria</h2>
            <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>Saved on this browser. Applies the next time you Generate.</p>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 10, marginBottom: 12 }}>
            <label style={{ fontSize: 12 }}>
              <div style={{ fontWeight: 600, color: '#475569', marginBottom: 4 }}>Max new tasks</div>
              <input className="input" type="number" min={1} max={50} value={cfg.maxNew}
                style={{ minHeight: 34, padding: '5px 10px', fontSize: 13 }}
                onChange={e => setCfg({ ...cfg, maxNew: Number(e.target.value) || 15 })} />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ fontWeight: 600, color: '#475569', marginBottom: 4 }}>Employee threshold</div>
              <input className="input" type="number" min={0} value={cfg.employeeThreshold}
                style={{ minHeight: 34, padding: '5px 10px', fontSize: 13 }}
                onChange={e => setCfg({ ...cfg, employeeThreshold: Number(e.target.value) || 0 })} />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ fontWeight: 600, color: '#475569', marginBottom: 4 }}>High employee</div>
              <input className="input" type="number" min={0} value={cfg.employeeHighThreshold}
                style={{ minHeight: 34, padding: '5px 10px', fontSize: 13 }}
                onChange={e => setCfg({ ...cfg, employeeHighThreshold: Number(e.target.value) || 0 })} />
            </label>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginBottom: 12, fontSize: 13 }}>
            {[
              ['enableMissingDetails', 'Missing details'],
              ['enableEmployeeCount', 'Employee scale'],
              ['enableIndustry', 'Industry fit'],
              ['enableNewsHiringFunding', 'News / hiring / funding'],
              ['enableSignals', 'Signals'],
              ['enableQuotation', 'Quotation follow-up'],
              ['enableMeeting', 'Meeting next-action'],
            ].map(([key, label]) => (
              <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', color: '#334155' }}>
                <input type="checkbox" checked={!!cfg[key]} onChange={e => setCfg({ ...cfg, [key]: e.target.checked })} />
                {label}
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn primary" style={{ minHeight: 34, padding: '5px 12px', fontSize: 13 }} onClick={saveCfg}>Save</button>
            <button type="button" className="btn" style={{ minHeight: 34, padding: '5px 12px', fontSize: 13 }} onClick={resetCfg}>Reset defaults</button>
            {cfgMsg && <span style={{ fontSize: 12, color: '#065f46' }}>{cfgMsg}</span>}
          </div>
        </div>
      )}

      {result && (
        <div
          className="notice"
          style={{
            marginBottom: 14,
            padding: '9px 12px',
            background: result.errors?.length ? '#fef2f2' : '#ecfdf5',
            borderColor: result.errors?.length ? '#fecaca' : '#a7f3d0',
            color: result.errors?.length ? '#991b1b' : '#065f46',
          }}
        >
          {result.errors?.length
            ? (String(result.errors[0]).includes('task_code') || String(result.errors[0]).includes('sequence')
              ? 'Task sequence permission is still missing. Run DB_VERIFY_AND_FIX.sql in Supabase, then Generate again.'
              : result.errors.join('; '))
            : `Run complete — created ${result.created || 0} · already open ${result.skipped || 0} · considered ${result.considered || 0}`}
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        {[['month', 'This month'], ['quarter', 'This quarter'], ['all', 'All dates']].map(([k, l]) => (
          <button key={k} type="button" className={`btn ${moneyRange === k ? 'primary' : ''}`} style={{ minHeight: 34 }} onClick={() => setMoneyRange(k)}>{l}</button>
        ))}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" style={{ minHeight: 34 }} onClick={() => go('opportunities')}>Pipeline</button>
        <button type="button" className="btn" style={{ minHeight: 34 }} onClick={() => go('pnl')}>P&L</button>
      </div>
      <div style={{ fontSize: 12, color: '#64748b', margin: '-4px 0 10px' }}>Sales, collected, and profit follow the dates above. Outstanding and overdue are what is still unpaid. Overdue means the invoice is unpaid and more than 30 days old.</div>

      <div className="dash-kpi" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 10 }}>
        {[
          { id: 'sales', label: 'Sales', value: inr(money.salesAmt), note: money.sales.length + ' invoices · ex-tax', tone: '#059669', bg: '#ecfdf5', num: '#047857' },
          { id: 'collected', label: 'Collected', value: inr(money.collectedAmt), note: money.collected.length + ' marked paid in this window', tone: '#0d9488', bg: '#f0fdfa', num: '#0f766e' },
          { id: 'outstanding', label: 'Outstanding', value: inr(money.outstandingAmt), note: money.outstanding.length + ' unpaid · all dates', tone: '#d97706', bg: '#fffbeb', num: '#b45309' },
          { id: 'overduePay', label: 'Overdue payments', value: inr(money.overduePayAmt), note: money.overduePay.length + ' unpaid more than 30 days', tone: money.overduePay.length ? '#dc2626' : '#cbd5e1', bg: '#fef2f2', num: '#b91c1c' },
        ].map(c => {
          const on = openPanel === c.id
          return (
            <button key={c.id} type="button" className="card" onClick={() => setOpenPanel(on ? '' : c.id)} style={{ textAlign: 'left', cursor: 'pointer', padding: '14px 14px', background: on ? c.bg : '#fff', borderColor: on ? c.tone : '#e2e8f0', borderLeft: '4px solid ' + c.tone, boxShadow: on ? '0 8px 20px rgba(15,23,42,0.08)' : undefined }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>{c.label}</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: c.tone }}>{on ? 'Hide' : 'List'}</span>
              </div>
              <div className="kpi-money" style={{ color: c.num, marginTop: 6 }}>{c.value}</div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{c.note}</div>
            </button>
          )
        })}
      </div>

      {openPanel && (
        <div className="card" style={{ marginBottom: 14, padding: 0, overflow: 'hidden', borderColor: '#cbd5e1' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
            <strong style={{ fontSize: 13 }}>
              {openPanel === 'sales' && 'Sales in this window'}
              {openPanel === 'collected' && 'Collected in this window'}
              {openPanel === 'outstanding' && 'All unpaid invoices'}
              {openPanel === 'overduePay' && 'Unpaid more than 30 days'}
              {openPanel === 'pipeline' && 'Open pipeline'}
              {openPanel === 'tasks' && 'Overdue tasks'}
            </strong>
            <button type="button" className="btn primary" style={{ minHeight: 32, fontSize: 12 }} onClick={() => go(openPanel === 'pipeline' ? 'opportunities' : openPanel === 'tasks' ? 'tasks' : 'pnl')}>Open full page</button>
          </div>
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            {openPanel === 'sales' && (money.sales.length === 0 ? <div className="empty">No invoices in this window.</div> : money.sales.map(r => (
              <button key={r.key} type="button" onClick={() => go('pnl')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '9px 12px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                <span><strong>{r.label}</strong><span style={{ display: 'block', fontSize: 12, color: '#047857' }}>{r.ref || 'Invoice'}{r.date ? ' · ' + r.date : ''} · {r.paid ? 'Paid' : 'Unpaid'}</span></span>
                <span style={{ fontWeight: 800, color: '#047857' }}>{inr(r.amount)}</span>
              </button>
            )))}
            {openPanel === 'collected' && (money.collected.length === 0 ? <div className="empty">Nothing marked paid in this window.</div> : money.collected.map(r => (
              <button key={r.key} type="button" onClick={() => go('pnl')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '9px 12px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                <span><strong>{r.label}</strong><span style={{ display: 'block', fontSize: 12, color: '#0f766e' }}>{r.ref || 'Paid'}{r.date ? ' · ' + r.date : ''}</span></span>
                <span style={{ fontWeight: 800, color: '#0f766e' }}>{inr(r.amount)}</span>
              </button>
            )))}
            {openPanel === 'outstanding' && (money.outstanding.length === 0 ? <div className="empty">Nothing unpaid.</div> : money.outstanding.map(r => (
              <button key={r.key} type="button" onClick={() => go('pnl')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '9px 12px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                <span><strong>{r.label}</strong><span style={{ display: 'block', fontSize: 12, color: '#92400e' }}>{r.ref || 'Unpaid'}{r.date ? ' · ' + r.date : ''}</span></span>
                <span style={{ fontWeight: 800, color: '#b45309' }}>{inr(r.amount)}</span>
              </button>
            )))}
            {openPanel === 'overduePay' && (money.overduePay.length === 0 ? <div className="empty">No payment is more than 30 days old.</div> : money.overduePay.map(r => (
              <button key={r.key} type="button" onClick={() => go('pnl')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '9px 12px', border: 0, borderBottom: '1px solid #fee2e2', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                <span><strong>{r.label}</strong><span style={{ display: 'block', fontSize: 12, color: '#b91c1c' }}>{r.ref || 'Overdue'}{r.date ? ' · invoiced ' + r.date : ''}</span></span>
                <span style={{ fontWeight: 800, color: '#b91c1c' }}>{inr(r.amount)}</span>
              </button>
            )))}
            {openPanel === 'pipeline' && (pipeline.length === 0 ? <div className="empty">No open opportunities.</div> : pipeline.map(r => (
              <button key={r.id} type="button" onClick={() => go('opportunities')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '9px 12px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                <span><strong>{r.name || r.company}</strong><span style={{ display: 'block', fontSize: 12, color: '#475569' }}>{r.company} · {r.stage}</span></span>
                <span style={{ fontWeight: 800 }}>{inr(r.amount)}</span>
              </button>
            )))}
            {openPanel === 'tasks' && (overdue.length === 0 ? <div className="empty">No overdue tasks.</div> : overdue.map(t => taskRow(t, '#dc2626')))}
          </div>
        </div>
      )}

      <div className="dash-ops" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 8, marginBottom: 14 }}>
        {[
          { id: 'profit', label: 'Profit', value: inr(money.profitAmt), page: 'pnl', note: 'Sale − TP − transport − other' },
          { id: 'pipeline', label: 'Open pipeline', value: inr(money.pipelineAmt), page: 'opportunities', note: pipeline.length + ' open deals', panel: true },
          { id: 'tasks', label: 'Open tasks', value: Number(stats.openTasks).toLocaleString(), page: 'tasks', note: overdue.length + ' overdue', panel: true },
          { label: 'Companies', value: Number(stats.companies).toLocaleString(), page: 'companies', note: 'Accounts' },
          { label: 'Meetings', value: Number(stats.meetings).toLocaleString(), page: 'meetings', note: 'Logged' },
          { label: 'Research', value: Number(stats.research).toLocaleString(), page: 'research', note: 'Still open' },
        ].map(c => (
          <button key={c.label} type="button" className="card" onClick={() => c.panel ? setOpenPanel(openPanel === c.id ? '' : c.id) : go(c.page)} style={{ textAlign: 'left', cursor: 'pointer', padding: '10px 12px', borderColor: openPanel === c.id ? '#2563eb' : undefined }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b' }}>{c.label}</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{c.value}</div>
            <div style={{ fontSize: 11, color: '#94a3b8' }}>{c.note}</div>
          </button>
        ))}
      </div>

      <div className="dash-split" style={{ display: 'grid', gridTemplateColumns: '1.3fr 0.7fr', gap: 12, marginBottom: 14 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', gap: 6, padding: 10, borderBottom: '1px solid #f1f5f9', flexWrap: 'wrap' }}>
            {[
              ['overdue', 'Overdue', overdue.length, '#b91c1c'],
              ['scheduled', 'Scheduled', scheduled.length, '#475569'],
              ['trigger', 'Triggers', triggerWork.length, '#1d4ed8'],
            ].map(([id, label, n, color]) => (
              <button key={id} type="button" onClick={() => setWorkTab(id)} style={{ border: 0, borderRadius: 999, padding: '6px 10px', cursor: 'pointer', fontWeight: 800, fontSize: 12, background: workTab === id ? color : '#f1f5f9', color: workTab === id ? '#fff' : '#334155' }}>{label} {n}</button>
            ))}
            <button type="button" className="btn" style={{ marginLeft: 'auto', minHeight: 32, fontSize: 12 }} onClick={() => go('tasks')}>All tasks</button>
          </div>
          <div style={{ maxHeight: 320, overflow: 'auto' }}>
            {workTab === 'overdue' && (overdue.length ? overdue.map(t => taskRow(t, '#dc2626')) : <div className="empty">None overdue</div>)}
            {workTab === 'scheduled' && (scheduled.length ? scheduled.map(t => taskRow(t, '#64748b')) : <div className="empty">No scheduled tasks</div>)}
            {workTab === 'trigger' && (triggerWork.length ? triggerWork.map(t => taskRow(t, '#1e40af')) : <div className="empty">None yet — use Generate above</div>)}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button type="button" className="card" onClick={() => go('rental')} style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', borderLeft: '4px solid ' + (rentalDue.length ? '#f59e0b' : '#e2e8f0'), background: rentalDue.length ? '#fff7ed' : '#fff' }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: rentalDue.length ? '#b45309' : '#0f172a' }}>{rentalDue.length}</div>
            <div style={{ fontWeight: 800 }}>Rental bills due</div>
            <div style={{ fontSize: 12, color: '#9a3412' }}>{rentalDue.length ? rentalDue.slice(0, 2).map(r => r.company || r.name).join(' · ') : 'None in the next 7 days'}</div>
          </button>
          <button type="button" className="card" onClick={() => go('rental')} style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', borderLeft: '4px solid ' + (rentalEnding.length ? '#7c3aed' : '#e2e8f0'), background: rentalEnding.length ? '#f5f3ff' : '#fff' }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: rentalEnding.length ? '#6d28d9' : '#0f172a' }}>{rentalEnding.length}</div>
            <div style={{ fontWeight: 800 }}>Rentals ending</div>
            <div style={{ fontSize: 12, color: '#5b21b6' }}>{rentalEnding.length ? 'Within 30 days — renew or re-quote' : 'None ending in 30 days'}</div>
          </button>
          <button type="button" className="card" onClick={() => setShowDormant(v => !v)} style={{ textAlign: 'left', cursor: 'pointer', padding: '12px 14px', borderLeft: '4px solid ' + (dormantCount ? '#d97706' : '#e2e8f0'), background: dormantCount ? '#fffbeb' : '#fff' }}>
            <div style={{ fontSize: 22, fontWeight: 900, color: dormantCount ? '#92400e' : '#0f172a' }}>{dormantCount}</div>
            <div style={{ fontWeight: 800 }}>Not billed in 6 months</div>
            <div style={{ fontSize: 12, color: '#78716c' }}>{showDormant ? 'List open below' : 'Click to open the list'}</div>
          </button>
        </div>
      </div>

      {showDormant && dormantCount > 0 && (
        <div className="card" style={{ marginBottom: 14, padding: 12, background: '#fffbeb', borderColor: '#fcd34d' }}>
          <div style={{ fontSize: 11, color: '#78716c', marginBottom: 8 }}>Red = never billed · Amber = billed, over 6 months. Tap a company.</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 360, overflow: 'auto' }}>
            {dormant.map((co, i) => {
              const never = !co.last_billed_at
              return (
                <button key={co.id} type="button" onClick={() => go('company', co.id)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, width: '100%', textAlign: 'left', minHeight: 44, padding: '8px 12px', border: '1px solid #fde68a', borderRadius: 10, cursor: 'pointer', background: i % 2 ? '#fff' : '#fffbeb', borderLeft: '4px solid ' + (never ? '#dc2626' : '#d97706') }}>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontWeight: 700, fontSize: 14 }}>{co.name}</span>
                    <span style={{ display: 'block', fontSize: 12, color: '#64748b' }}>{[co.city, co.industry].filter(Boolean).join(' · ') || '—'}</span>
                  </span>
                  <span style={{ flexShrink: 0, fontSize: 11, fontWeight: 800, padding: '4px 8px', borderRadius: 999, background: never ? '#fee2e2' : '#ffedd5', color: never ? '#991b1b' : '#9a3412' }}>{never ? 'Never' : new Date(co.last_billed_at).toLocaleDateString()}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="card" style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
          <h2 style={sectionTitle}>Recent meetings & calls</h2>
          <button type="button" className="btn" style={{ fontSize: 11, padding: '3px 9px', minHeight: 0 }} onClick={() => go('meetings')}>View all</button>
        </div>
        {recentMeetings.length === 0 ? (
          <div style={{ padding: '18px 6px', textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>None logged yet</div>
        ) : (
          <div className="table-wrap" style={{ maxHeight: 300 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Subject</th>
                  <th>Outcome</th>
                  <th>Next action</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {recentMeetings.map(m => (
                  <tr key={m.id} style={{ cursor: 'pointer' }} onClick={() => go('meetings')}>
                    <td><Badge tone={m.type === 'visit' ? 'teal' : m.type === 'meeting' ? 'indigo' : m.type === 'message' ? 'cyan' : 'blue'}>{m.type}</Badge></td>
                    <td style={{ fontWeight: 600 }}>{m.subject || '—'}</td>
                    <td>{m.outcome || '—'}</td>
                    <td style={{ color: m.next_action ? '#1e40af' : undefined, fontWeight: m.next_action ? 600 : 400 }}>{m.next_action || '—'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{m.scheduled_at ? new Date(m.scheduled_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 900px) {
          .dash-kpi, .dash-ops { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
          .dash-split { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 700px) {
          .dash-kpi, .dash-ops { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        }
      `}</style>
    </div>
  )
}
