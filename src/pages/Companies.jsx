import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { PAGE_SIZE, LIFECYCLE, lifecycleLabel, lifecycleTone, notQualifiedReasonLabel } from '../constants'
import { PageHead, FilterTabs, DataTable, Modal, Field, Actions, Badge } from '../ui'

const emptyForm = {
  name: '', legal_name: '', short_name: '', address: '', pincode: '', city: '', hq: '',
  country: '', employees: '', board_no: '', website: '', email: '', gst: '', industry: '', notes: '',
  locations: [],
}

function formatInr(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—'
  const v = Number(n)
  if (v >= 10000000) return `\u20b9${(v / 10000000).toFixed(v % 10000000 === 0 ? 0 : 1)}Cr`
  if (v >= 100000) return `\u20b9${(v / 100000).toFixed(v % 100000 === 0 ? 0 : 1)}L`
  return `\u20b9${Math.round(v).toLocaleString('en-IN')}`
}

function researchTone(s) {
  if (s === 'RESEARCHED') return 'green'
  if (s === 'IN_PROGRESS') return 'yellow'
  if (s === 'NEEDS_UPDATE') return 'blue'
  return 'gray'
}

export default function Companies({ go, access }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [lifecycle, setLifecycle] = useState('all')
  const [page, setPage] = useState(1)
  const [selectedIds, setSelectedIds] = useState(new Set())
  const [sortKey, setSortKey] = useState('name')
  const [sortDir, setSortDir] = useState('asc')
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ ...emptyForm })
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState('')
  const [ownerMap, setOwnerMap] = useState({})

  useEffect(() => { load() }, [page, sortKey, sortDir, lifecycle, q, access?.isAdmin, JSON.stringify(access?.visibleIds)])
  useEffect(() => { if (sessionStorage.getItem('hb2b_quick_add') === '1') { sessionStorage.removeItem('hb2b_quick_add'); setShowCreate(true) } }, [])

  function setF(k, v) { setForm(f => ({ ...f, [k]: v })) }

  async function loadOwnerMap(rows) {
    const oids = [...new Set((rows || []).map(r => r.owner_id).filter(Boolean))]
    if (!oids.length) { setOwnerMap({}); return }
    const { data: profs } = await supabase.from('profiles').select('id, full_name, email').in('id', oids)
    const om = {}
    for (const p of profs || []) om[p.id] = p.full_name || p.email || '—'
    setOwnerMap(om)
  }

  async function loadActivity(companyIds, { all = false } = {}) {
    const map = {}
    const ensure = (id) => {
      if (!id) return null
      if (!map[id]) map[id] = { tasks: 0, calls: 0, opps: 0, pipeline: 0 }
      return map[id]
    }
    if (!all) {
      if (!companyIds?.length) return {}
      for (const id of companyIds) ensure(id)
    }
    let tasksQ = supabase.from('tasks').select('company_id').or('state.is.null,state.neq.deleted').in('status', ['open', 'in_progress']).limit(10000)
    let callsQ = supabase.from('meetings_calls').select('company_id').or('state.is.null,state.neq.deleted').limit(10000)
    let oppsQ = supabase.from('opportunities').select('company_id, stage, deal_size').or('state.is.null,state.neq.deleted').limit(10000)
    if (!all && companyIds?.length) {
      tasksQ = tasksQ.in('company_id', companyIds)
      callsQ = callsQ.in('company_id', companyIds)
      oppsQ = oppsQ.in('company_id', companyIds)
    }
    const [tasksRes, callsRes, oppsRes] = await Promise.all([
      tasksQ.then(r => r).catch(err => ({ data: null, error: err })),
      callsQ.then(r => r).catch(err => ({ data: null, error: err })),
      oppsQ.then(r => r).catch(err => ({ data: null, error: err })),
    ])
    for (const t of tasksRes.data || []) {
      const row = all ? ensure(t.company_id) : map[t.company_id]
      if (row) row.tasks += 1
    }
    for (const row of callsRes.data || []) {
      const m = all ? ensure(row.company_id) : map[row.company_id]
      if (m) m.calls += 1
    }
    for (const o of oppsRes.data || []) {
      const row = all ? ensure(o.company_id) : map[o.company_id]
      if (!row) continue
      row.opps += 1
      if (!['won', 'lost'].includes(o.stage)) row.pipeline += Number(o.deal_size) || 0
    }
    return map
  }

  async function load() {
    setLoading(true)
    let query = supabase.from('companies').select('*', { count: 'exact' }).or('state.is.null,state.eq.active')
    if (!access?.isAdmin && access?.visibleIds) {
      if (!access.visibleIds.length) { setItems([]); setTotal(0); setLoading(false); return }
      query = query.in('id', access.visibleIds)
    }
    if (lifecycle !== 'all') query = query.eq('lifecycle_status', lifecycle)
    const t = (q || '').trim()
    if (t) query = query.or(`name.ilike.%${t}%,legal_name.ilike.%${t}%,city.ilike.%${t}%,industry.ilike.%${t}%`)
    const SORT_DB = { name: 'name', city: 'city', owner: 'owner_id', industry: 'industry', lifecycle: 'lifecycle_status', research: 'research_status' }
    const dbCol = SORT_DB[sortKey] || 'name'
    query = query.order(dbCol, { ascending: sortDir === 'asc' }).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    const { data, error, count } = await query
    if (error) { setFlash(error.message); setLoading(false); return }
    const rows = data || []
    const act = await loadActivity(rows.map(r => r.id))
    await loadOwnerMap(rows)
    setItems(rows.map(r => ({ ...r, _act: act[r.id] || { tasks: 0, calls: 0, opps: 0, pipeline: 0 } })))
    setTotal(count || 0)
    setLoading(false)
  }

  async function createCompany(e) {
    e.preventDefault()
    if (!(form.name || form.short_name || '').trim()) { setFlash('Name required'); return }
    setSaving(true)
    const empRaw = form.employees
    const empVal = empRaw === '' || empRaw == null ? null : Number(empRaw)
    const payload = {
      name: (form.short_name || form.name || '').trim(),
      legal_name: form.legal_name || null,
      short_name: form.short_name || form.name || null,
      address: form.address || null,
      pincode: form.pincode || null,
      city: form.city || null,
      hq: form.hq || null,
      country: form.country || null,
      employee_count: empVal != null && !Number.isNaN(empVal) ? empVal : null,
      board_no: form.board_no || null,
      website: form.website || null,
      email: form.email || null,
      gst_no: form.gst || null,
      industry: form.industry || null,
      notes: form.notes || null,
      metadata: { locations: form.locations || [] },
      lifecycle_status: 'prospect_no_contact',
      owner_id: access?.profile?.id || null,
      state: 'active',
    }
    const { error } = await supabase.from('companies').insert(payload)
    setSaving(false)
    if (error) { setFlash('Create failed: ' + error.message); return }
    setShowCreate(false); setForm({ ...emptyForm }); setFlash('Company created — you are the Account Owner.'); load()
  }

  const columns = [
    { key: 'name', label: 'Company', bold: true, render: r => (
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
        <span style={{ fontWeight: 600 }}>{r.name}</span>
        {r.legal_name && r.legal_name !== r.name ? <span style={{ fontSize: 11, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.legal_name}</span> : null}
      </div>
    )},
    { key: 'city', label: 'City', render: r => r.city || r.hq || r.hq_location || '—' },
    { key: 'owner', label: 'Owner', render: r => ownerMap[r.owner_id] || '—' },
    { key: 'industry', label: 'Industry', render: r => <span style={{ display: 'inline-block', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.industry || '—'}</span> },
    { key: 'lifecycle', label: 'Lifecycle', render: r => (
      <span style={{ whiteSpace: 'nowrap' }}><Badge tone={lifecycleTone(r.lifecycle_status)}>{lifecycleLabel(r.lifecycle_status)}</Badge>{r.lifecycle_status === 'not_qualified' && r.not_qualified_reason ? <span style={{ marginLeft: 4, fontSize: 11, color: '#64748b' }}>({notQualifiedReasonLabel(r.not_qualified_reason)})</span> : null}</span>
    )},
    { key: 'research', label: 'Research', render: r => <Badge tone={researchTone(r.research_status)}>{(r.research_status || 'NOT_RESEARCHED').replace(/_/g, ' ')}</Badge> },
    { key: 'tasks', label: 'Tasks', render: r => { const n = r._act?.tasks || 0; return <span style={{ fontWeight: n ? 600 : 400, color: n ? '#0f172a' : '#94a3b8' }}>{n}</span> } },
    { key: 'calls', label: 'Calls', render: r => { const n = r._act?.calls || 0; return <span style={{ fontWeight: n ? 600 : 400, color: n ? '#0f172a' : '#94a3b8' }}>{n}</span> } },
    { key: 'opps', label: 'Opps', render: r => { const n = r._act?.opps || 0; return <span style={{ fontWeight: n ? 600 : 400, color: n ? '#0f172a' : '#94a3b8' }}>{n}</span> } },
    { key: 'pipeline', label: 'Pipeline', render: r => { const n = r._act?.pipeline || 0; return <span style={{ fontWeight: n ? 600 : 400, color: n ? '#065f46' : '#94a3b8' }}>{formatInr(n)}</span> } },
  ]

  function toggleSelect(id) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function toggleSelectAll(rows, on) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      for (const r of rows) {
        if (on) next.add(r.id)
        else next.delete(r.id)
      }
      return next
    })
  }

  return (
    <div>
      <PageHead title="Companies" subtitle="Accounts you own or watch" actions={access?.canCreateCompany !== false && <button className="btn primary" onClick={() => setShowCreate(true)}>+ New company</button>} />
      {flash && <div className="notice" style={{ marginBottom: 10 }}>{flash}</div>}
      <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 280 }} placeholder="Search name, city, industry…" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
        <FilterTabs value={lifecycle} onChange={v => { setLifecycle(v); setPage(1) }} options={[{ value: 'all', label: 'All' }, ...LIFECYCLE.map(s => ({ value: s, label: lifecycleLabel(s) }))]} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 12, color: '#64748b' }}>Tick the box on a row to select. Then open Research.</div>
        <button type="button" className="btn primary" disabled={!selectedIds.size} onClick={() => {
          const first = items.find(r => selectedIds.has(r.id))
          if (first) {
            try { sessionStorage.setItem('hb2b_open_tab', 'research') } catch (e) {}
            go('company', first.id)
          }
        }}>Research selected ({selectedIds.size})</button>
      </div>
      <DataTable selectable selectedIds={selectedIds} onToggleSelect={toggleSelect} onToggleSelectAll={toggleSelectAll} columns={columns} rows={items} loading={loading} sortKey={sortKey} sortDir={sortDir} onSort={k => { setSortKey(k); setSortDir(d => sortKey === k && d === 'asc' ? 'desc' : 'asc') }} onRowClick={r => go('company', r.id)} page={page} total={total} pageSize={PAGE_SIZE} onPage={setPage} />

      {showCreate && (
        <Modal title="New company" onClose={() => setShowCreate(false)} width={720}>
          <form onSubmit={createCompany}>
            <Field label="Legal name"><input className="input" value={form.legal_name} onChange={e => setF('legal_name', e.target.value)} /></Field>
            <Field label="Short name *"><input className="input" required value={form.short_name || form.name} onChange={e => { setF('short_name', e.target.value); setF('name', e.target.value) }} /></Field>
            <Field label="Primary address"><textarea className="input" rows={2} value={form.address} onChange={e => setF('address', e.target.value)} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <Field label="City"><input className="input" value={form.city} onChange={e => setF('city', e.target.value)} /></Field>
              <Field label="Pincode"><input className="input" value={form.pincode} onChange={e => setF('pincode', e.target.value)} /></Field>
              <Field label="Country"><input className="input" value={form.country} onChange={e => setF('country', e.target.value)} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="HQ"><input className="input" value={form.hq} onChange={e => setF('hq', e.target.value)} /></Field>
              <Field label="Board Tele No"><input className="input" value={form.board_no} onChange={e => setF('board_no', e.target.value)} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Employees"><input className="input" type="number" value={form.employees} onChange={e => setF('employees', e.target.value)} /></Field>
              <Field label="GST"><input className="input" value={form.gst} onChange={e => setF('gst', e.target.value)} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Website"><input className="input" value={form.website} onChange={e => setF('website', e.target.value)} /></Field>
              <Field label="Email"><input className="input" type="email" value={form.email} onChange={e => setF('email', e.target.value)} /></Field>
            </div>
            <Field label="Industry"><input className="input" value={form.industry} onChange={e => setF('industry', e.target.value)} /></Field>
            <Field label="Notes"><textarea className="input" rows={2} value={form.notes} onChange={e => setF('notes', e.target.value)} /></Field>
            <div style={{ marginTop: 12, padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Additional locations</div>
              {(form.locations || []).map((loc, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6, marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8 }}>
                    <input className="input" placeholder="Label" value={loc.label || ''} onChange={e => { const locations = [...(form.locations || [])]; locations[i] = { ...locations[i], label: e.target.value }; setF('locations', locations) }} />
                    <input className="input" placeholder="City" value={loc.city || ''} onChange={e => { const locations = [...(form.locations || [])]; locations[i] = { ...locations[i], city: e.target.value }; setF('locations', locations) }} />
                    <input className="input" placeholder="Pincode" value={loc.pincode || ''} onChange={e => { const locations = [...(form.locations || [])]; locations[i] = { ...locations[i], pincode: e.target.value }; setF('locations', locations) }} />
                    <button type="button" className="btn" onClick={() => setF('locations', (form.locations || []).filter((_, j) => j !== i))}>×</button>
                  </div>
                  <textarea className="input" rows={2} placeholder="Address" value={loc.address || ''} onChange={e => { const locations = [...(form.locations || [])]; locations[i] = { ...locations[i], address: e.target.value }; setF('locations', locations) }} />
                </div>
              ))}
              <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => setF('locations', [...(form.locations || []), { label: '', address: '', city: '', pincode: '' }])}>+ Location</button>
            </div>
            <Actions saving={saving} onCancel={() => setShowCreate(false)} label="Create company" />
          </form>
        </Modal>
      )}
    </div>
  )
}
