import { useState, useEffect, useMemo } from 'react'
import { supabase } from '../supabase'
import { runDailyTriggerScan, getTriggerConfig, saveTriggerConfig } from '../triggers'
import { DEFAULT_TRIGGER_CONFIG } from '../constants'
import { PageHead, Badge } from '../ui'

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
  const [unpaidLines, setUnpaidLines] = useState([])
  const [openCloses, setOpenCloses] = useState([])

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
      supabase.from('pnl_lines').select('invoice_no, company_name, bill_amount, invoice_date, payment_status'),
      supabase.from('opportunities').select('id, name, deal_size, expected_close_date, stage, companies(name)').neq('state', 'deleted').not('stage', 'in', '(won,lost)'),
      supabase.from('opportunities').select('id, name, deal_size, metadata, companies(name)').eq('stage', 'won').neq('state', 'deleted'),
    ])
    const seenInv = new Set((pnlRows || []).map(r => (r.invoice_no || '').trim()).filter(Boolean))
    const unpaid = (pnlRows || []).filter(r => String(r.payment_status || 'Pending') !== 'Paid').map(r => ({
      key: 'p-' + (r.invoice_no || r.company_name),
      label: r.company_name || 'Invoice',
      ref: r.invoice_no || '',
      amount: Number(r.bill_amount) || 0,
      date: r.invoice_date || '',
      kind: 'invoice',
    }))
    for (const w of wonPay || []) {
      const inv = (w.metadata?.invoice_no || '').trim()
      const status = w.metadata?.payment_status || 'Pending'
      if (status === 'Paid') continue
      if (inv && seenInv.has(inv)) continue
      unpaid.push({
        key: 'w-' + w.id,
        label: w.companies?.name || w.name || 'Won',
        ref: inv || w.name || '',
        amount: Number(w.deal_size) || 0,
        date: w.metadata?.invoice_date || '',
        kind: 'won',
      })
    }
    setUnpaidLines(unpaid)
    setOpenCloses((openRows || []).filter(r => r.expected_close_date).map(r => ({
      id: r.id, name: r.name, company: r.companies?.name || '', amount: Number(r.deal_size) || 0, date: String(r.expected_close_date).slice(0, 10), stage: r.stage,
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
    const today = new Date().toISOString().slice(0, 10)
    const outstanding = unpaidLines.filter(r => inWindow(r.date, bounds))
    const overdueCloses = openCloses.filter(r => r.date && r.date < today)
    const dueCloses = openCloses.filter(r => r.date && r.date >= today && inWindow(r.date, bounds))
    const sum = rows => rows.reduce((n, r) => n + (Number(r.amount) || 0), 0)
    return {
      outstanding, outstandingAmt: sum(outstanding),
      overdueCloses, overdueAmt: sum(overdueCloses),
      dueCloses, dueAmt: sum(dueCloses),
    }
  }, [unpaidLines, openCloses, moneyRange])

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
        <button type="button" className="btn" style={{ minHeight: 34 }} onClick={() => go('companies')}>+ Company</button>
        <button type="button" className="btn" style={{ minHeight: 34 }} onClick={() => go('opportunities')}>+ Opportunity</button>
        <button type="button" className="btn" style={{ minHeight: 34 }} onClick={() => go('tasks')}>+ Task</button>
      </div>

      <div className="dash-kpi" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 10, marginBottom: 12 }}>
        {[
          { label: 'Outstanding', value: inr(money.outstandingAmt), note: money.outstanding.length + ' unpaid', page: 'pnl', color: '#b45309', bg: '#fffbeb' },
          { label: 'Closing due', value: inr(money.dueAmt), note: money.dueCloses.length + ' open deals', page: 'opportunities', color: '#1d4ed8', bg: '#eff6ff' },
          { label: 'Close overdue', value: inr(money.overdueAmt), note: money.overdueCloses.length + ' past expected close', page: 'opportunities', color: '#b91c1c', bg: '#fef2f2' },
          { label: 'Open tasks', value: Number(stats.openTasks).toLocaleString(), note: overdue.length + ' overdue', page: 'tasks', color: '#0f172a', bg: '#fff' },
        ].map(c => (
          <button key={c.label} type="button" className="card" onClick={() => go(c.page)} style={{ textAlign: 'left', cursor: 'pointer', padding: '14px 14px', background: c.bg, borderColor: '#e2e8f0' }}>
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.04em', textTransform: 'uppercase', color: '#64748b' }}>{c.label}</div>
            <div className="kpi-money" style={{ color: c.color, marginTop: 6 }}>{c.value}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{c.note}</div>
          </button>
        ))}
      </div>

      <div className="dash-queues" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 12, marginBottom: 14 }}>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '10px 12px', fontWeight: 800, borderBottom: '1px solid #f1f5f9' }}>Needs attention · money</div>
          <div style={{ maxHeight: 280, overflow: 'auto' }}>
            {money.overdueCloses.length === 0 && money.outstanding.length === 0 ? <div className="empty">Nothing overdue in this view.</div> : (
              <>
                {money.overdueCloses.slice(0, 6).map(r => (
                  <button key={r.id} type="button" onClick={() => go('opportunities')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '8px 12px', border: 0, borderBottom: '1px solid #fee2e2', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                    <span><strong>{r.company || r.name}</strong><span style={{ display: 'block', fontSize: 12, color: '#b91c1c' }}>Close was {r.date}</span></span>
                    <span style={{ fontWeight: 800 }}>{inr(r.amount)}</span>
                  </button>
                ))}
                {money.outstanding.slice(0, 6).map(r => (
                  <button key={r.key} type="button" onClick={() => go('pnl')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '8px 12px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                    <span><strong>{r.label}</strong><span style={{ display: 'block', fontSize: 12, color: '#92400e' }}>{r.ref || 'Unpaid'}{r.date ? ' · ' + r.date : ''}</span></span>
                    <span style={{ fontWeight: 800 }}>{inr(r.amount)}</span>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '10px 12px', fontWeight: 800, borderBottom: '1px solid #f1f5f9' }}>Closing in this window</div>
          <div style={{ maxHeight: 280, overflow: 'auto' }}>
            {money.dueCloses.length === 0 ? <div className="empty">No expected closes in this window.</div> : money.dueCloses.slice(0, 8).map(r => (
              <button key={r.id} type="button" onClick={() => go('opportunities')} style={{ display: 'flex', width: '100%', justifyContent: 'space-between', gap: 8, padding: '8px 12px', border: 0, borderBottom: '1px solid #f1f5f9', background: '#fff', cursor: 'pointer', textAlign: 'left' }}>
                <span><strong>{r.name || r.company}</strong><span style={{ display: 'block', fontSize: 12, color: '#475569' }}>{r.company} · {r.date}</span></span>
                <span style={{ fontWeight: 800 }}>{inr(r.amount)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI strip — operational counts, still linked */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
        gap: 10,
        marginBottom: 14,
      }}
        className="dash-kpi"
      >
        {kpiCards.map(c => (
          <div
            key={c.label}
            className="card"
            role="button"
            tabIndex={0}
            onClick={() => c.page && go(c.page)}
            onKeyDown={e => { if (e.key === 'Enter' && c.page) go(c.page) }}
            style={{
              padding: '12px 12px',
              cursor: 'pointer',
              transition: 'border-color 0.12s, box-shadow 0.12s',
            }}
            onMouseEnter={e => { e.currentTarget.style.borderColor = '#cbd5e1'; e.currentTarget.style.boxShadow = '0 1px 4px rgba(15,23,42,0.06)' }}
            onMouseLeave={e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = '0 1px 3px rgba(0,0,0,0.04)' }}
          >
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', letterSpacing: '0.02em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {c.label}
            </div>
            <div style={{
              fontSize: 22,
              fontWeight: 800,
              marginTop: 4,
              color: '#0f172a',
              lineHeight: 1.1,
              fontVariantNumeric: 'tabular-nums',
            }}>
              {Number(c.value).toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {pnlSummary && (
        <button type="button" className="card" onClick={() => go && go('pnl')} style={{ width: '100%', marginBottom: 14, padding: '12px 14px', display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', textAlign: 'left', cursor: 'pointer', border: '1px solid #bbf7d0', background: '#f0fdf4' }}>
          <span>
            <span style={{ display: 'block', fontWeight: 800, color: '#065f46' }}>P&L · {pnlSummary.invoices} invoices · {pnlSummary.won} won in software</span>
            <span style={{ display: 'block', fontSize: 12, color: '#047857', marginTop: 2 }}>Year import plus cases marked Won. Tap for the invoice sheet.</span>
          </span>
          <span style={{ textAlign: 'right', flexShrink: 0 }}>
            <span style={{ display: 'block', fontWeight: 800 }}>₹{Number(pnlSummary.bill || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
            <span style={{ display: 'block', fontSize: 12, color: '#047857' }}>Profit ₹{Number(pnlSummary.profit || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</span>
          </span>
        </button>
      )}

      {(rentalDue.length > 0 || rentalEnding.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10, marginBottom: 14 }}>
          {rentalDue.length > 0 && (
            <button type="button" className="card" onClick={() => go && go('rental')} style={{ padding: '14px 16px', textAlign: 'left', cursor: 'pointer', border: '2px solid #f59e0b', background: '#fff7ed' }}>
              <div style={{ fontSize: 28, fontWeight: 900, color: '#b45309', lineHeight: 1 }}>{rentalDue.length}</div>
              <div style={{ fontWeight: 800, color: '#9a3412', marginTop: 4 }}>Rental bills due</div>
              <div style={{ fontSize: 12, color: '#9a3412' }}>Within 7 days or overdue. Tap to open the schedule.</div>
            </button>
          )}
          {rentalEnding.length > 0 && (
            <button type="button" className="card" onClick={() => go && go('rental')} style={{ padding: '14px 16px', textAlign: 'left', cursor: 'pointer', border: '2px solid #7c3aed', background: '#f5f3ff' }}>
              <div style={{ fontSize: 28, fontWeight: 900, color: '#6d28d9', lineHeight: 1 }}>{rentalEnding.length}</div>
              <div style={{ fontWeight: 800, color: '#5b21b6', marginTop: 4 }}>Rentals ending</div>
              <div style={{ fontSize: 12, color: '#5b21b6' }}>Within 30 days. Same rate or new rate agreement.</div>
            </button>
          )}
        </div>
      )}

      {dormantCount > 0 && (
        <div className="card" style={{ marginBottom: 14, borderColor: '#fcd34d', background: '#fffbeb', overflow: 'hidden' }}>
          <button
            type="button"
            onClick={() => setShowDormant(v => !v)}
            style={{
              width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
              padding: '12px 14px', background: 'transparent', border: 0, cursor: 'pointer', textAlign: 'left', minHeight: 52,
            }}
          >
            <span style={{ minWidth: 0 }}>
              <span style={{ display: 'block', fontSize: 14, fontWeight: 800, color: '#92400e' }}>
                {dormantCount.toLocaleString()} active {dormantCount === 1 ? 'company' : 'companies'} not billed in 6 months
              </span>
              <span style={{ display: 'block', fontSize: 12, color: '#78716c', marginTop: 2 }}>
                {showDormant ? 'Tap a company to open it' : 'Click to open the list'}
              </span>
            </span>
            <span style={{
              flexShrink: 0, width: 28, height: 28, borderRadius: 8, background: '#fde68a', color: '#92400e',
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800,
            }}>{showDormant ? '–' : '+'}</span>
          </button>
          {showDormant && (
            <div style={{ padding: '0 12px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ fontSize: 11, color: '#78716c', padding: '0 2px 4px' }}>Red = never billed · Amber = billed, over 6 months</div>
              {dormant.map((co, i) => {
                const never = !co.last_billed_at
                return (
                  <button
                    key={co.id}
                    type="button"
                    onClick={() => go('company', co.id)}
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                      width: '100%', textAlign: 'left', minHeight: 48, padding: '8px 12px',
                      border: '1px solid #fde68a', borderRadius: 10, cursor: 'pointer',
                      background: i % 2 ? '#fff' : '#fffbeb',
                      borderLeft: '4px solid ' + (never ? '#dc2626' : '#d97706'),
                    }}
                  >
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontWeight: 700, fontSize: 14, color: '#0f172a' }}>{co.name}</span>
                      <span style={{ display: 'block', fontSize: 12, color: '#64748b' }}>{[co.city, co.industry].filter(Boolean).join(' · ') || '—'}</span>
                    </span>
                    <span style={{
                      flexShrink: 0, fontSize: 11, fontWeight: 800, padding: '4px 8px', borderRadius: 999,
                      background: never ? '#fee2e2' : '#ffedd5', color: never ? '#991b1b' : '#9a3412',
                    }}>{never ? 'Never' : new Date(co.last_billed_at).toLocaleDateString()}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Work queues */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
        gap: 12,
        marginBottom: 14,
      }}
        className="dash-queues"
      >
        <WorkCard title="Overdue" count={overdue.length} actionLabel="All tasks" onAction={() => go('tasks')} empty="None overdue" accent="red">
          {overdue.length > 0 && overdue.map(t => taskRow(t, '#dc2626'))}
        </WorkCard>
        <WorkCard title="Scheduled" count={scheduled.length} empty="No scheduled tasks" accent="slate">
          {scheduled.length > 0 && scheduled.map(t => taskRow(t, '#64748b'))}
        </WorkCard>
        <WorkCard title="Trigger work" count={triggerWork.length} empty="None yet — click Generate" accent="blue">
          {triggerWork.length > 0 && triggerWork.map(t => taskRow(t, '#1e40af'))}
        </WorkCard>
      </div>

      {/* Recent activity */}
      <div className="card" style={{ padding: '12px 14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
          <h2 style={sectionTitle}>Recent meetings & calls</h2>
          <button type="button" className="btn" style={{ fontSize: 11, padding: '3px 9px', minHeight: 0 }} onClick={() => go('meetings')}>
            View all
          </button>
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
                    <td><Badge tone="blue">{m.type}</Badge></td>
                    <td style={{ fontWeight: 600 }}>{m.subject || '—'}</td>
                    <td>{m.outcome || '—'}</td>
                    <td style={{ color: m.next_action ? '#1e40af' : undefined, fontWeight: m.next_action ? 600 : 400 }}>
                      {m.next_action || '—'}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {m.scheduled_at ? new Date(m.scheduled_at).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <style>{`
        @media (max-width: 900px) {
          .dash-kpi { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; }
          .dash-queues { grid-template-columns: 1fr !important; }
        }
        @media (max-width: 700px) {
          .dash-kpi { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; }
        }
      `}</style>
    </div>
  )
}
