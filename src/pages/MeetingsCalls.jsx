import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { PAGE_SIZE } from '../constants'
import { PageHead, FilterTabs, DataTable, Modal, Field, Actions, Badge, CompanySearchSelect } from '../ui'

const TYPES = ['call', 'meeting', 'visit', 'message']
const emptyForm = {
  company_id: '', type: 'call', subject: '', description: '',
  outcome: '', next_action: '', scheduled_at: '', status: 'open',
}

export default function MeetingsCalls({ go }) {
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState({ ...emptyForm })
  const [edit, setEdit] = useState(null)
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState('')
  const [sortKey, setSortKey] = useState('when')
  const [sortDir, setSortDir] = useState('desc')
  const [page, setPage] = useState(1)

  useEffect(() => { load() }, [filter, sortKey, sortDir, page])
  useEffect(() => { if (sessionStorage.getItem('hb2b_quick_add') === '1') { sessionStorage.removeItem('hb2b_quick_add'); setShowCreate(true) } }, [])
  function showFlash(msg) { setFlash(msg); setTimeout(() => setFlash(''), 4000) }

  function statusForDb(s) {
    const v = String(s || 'open').toLowerCase()
    if (v === 'done') return 'completed'
    return v
  }

  async function load() {
    setLoading(true)
    const SORT_MAP = {
      type: { col: 'type' },
      subject: { col: 'subject' },
      company: { col: 'name', foreignTable: 'companies' },
      status: { col: 'status' },
      outcome: { col: 'outcome' },
      next_action: { col: 'next_action' },
      when: { col: 'scheduled_at' },
    }
    const sortSpec = SORT_MAP[sortKey] || SORT_MAP.when
    let query = supabase.from('meetings_calls')
      .select('id, type, subject, description, outcome, next_action, scheduled_at, status, company_id, contact_id, companies(name)', { count: 'exact' })
      .or('state.is.null,state.neq.deleted')
    if (filter !== 'all') query = query.eq('type', filter)
    if (sortSpec.foreignTable) {
      query = query.order(sortSpec.col, { ascending: sortDir === 'asc', nullsFirst: false, foreignTable: sortSpec.foreignTable })
    } else {
      query = query.order(sortSpec.col, { ascending: sortDir === 'asc', nullsFirst: false })
    }
    query = query.range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)
    const { data, error, count } = await query
    if (error) showFlash(error.message)
    setRows(data || []); setTotal(count || 0); setLoading(false)
  }

  async function createItem(e) {
    e.preventDefault()
    if (saving) return
    if (!form.company_id) { showFlash('Select a company.'); return }
    if (!form.subject.trim()) { showFlash('Subject is required.'); return }
    setSaving(true)
    const payload = {
      company_id: form.company_id, type: form.type || 'call', subject: form.subject.trim(),
      description: form.description || null, outcome: form.outcome || null, next_action: form.next_action || null,
      scheduled_at: form.scheduled_at ? new Date(form.scheduled_at).toISOString() : new Date().toISOString(),
      status: statusForDb(form.status), state: 'active', metadata: {},
    }
    let { error } = await supabase.from('meetings_calls').insert(payload)
    if (error && /metadata|column/i.test(error.message)) {
      const { metadata, ...rest } = payload
      ;({ error } = await supabase.from('meetings_calls').insert(rest))
    }
    if (!error && (form.next_action || '').trim()) {
      await supabase.from('tasks').insert({
        company_id: form.company_id,
        title: (form.next_action || '').trim().slice(0, 200),
        description: 'Next action from ' + (form.type || 'call') + ': ' + (form.subject || ''),
        priority: 'medium', status: 'open', state: 'active', source: 'user',
        metadata: { origin: 'meeting_next_action' },
      })
    }
    setSaving(false)
    if (error) { showFlash('Save failed: ' + error.message); return }
    setShowCreate(false); setForm({ ...emptyForm })
    showFlash((form.next_action || '').trim() ? 'Saved. Follow-up task created.' : 'Saved.')
    load()
  }

  async function saveEdit(e) {
    e.preventDefault()
    if (saving) return
    if (!edit?.id) return
    if (!edit.subject?.trim()) { showFlash('Subject is required.'); return }
    setSaving(true)
    const payload = {
      type: edit.type || 'call', subject: edit.subject.trim(), description: edit.description || null,
      outcome: edit.outcome || null, next_action: edit.next_action || null,
      scheduled_at: edit.scheduled_at ? new Date(edit.scheduled_at).toISOString() : null,
      status: statusForDb(edit.status),
    }
    const { error } = await supabase.from('meetings_calls').update(payload).eq('id', edit.id)
    if (!error && (edit.next_action || '').trim()) {
      await supabase.from('tasks').insert({
        company_id: edit.company_id,
        title: (edit.next_action || '').trim().slice(0, 200),
        description: 'Next action from ' + (edit.type || 'call') + ': ' + (edit.subject || ''),
        priority: 'medium', status: 'open', state: 'active', source: 'user',
        metadata: { origin: 'meeting_next_action', meeting_id: edit.id },
      })
    }
    setSaving(false)
    if (error) { showFlash('Update failed: ' + error.message); return }
    setEdit(null)
    showFlash((edit.next_action || '').trim() ? 'Updated. Follow-up task created.' : 'Updated.')
    load()
  }

  const columns = [
    { key: 'type', label: 'Type', render: r => <Badge tone={({ call: 'blue', meeting: 'indigo', visit: 'teal', message: 'cyan' }[r.type] || 'gray')}>{r.type}</Badge> },
    { key: 'subject', label: 'Subject', render: r => r.subject || '—' },
    { key: 'company', label: 'Company', render: r => r.companies?.name || '—' },
    { key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'completed' || r.status === 'done' ? 'green' : r.status === 'cancelled' ? 'gray' : r.status === 'in_progress' ? 'yellow' : 'blue'}>{r.status === 'completed' ? 'done' : (r.status || '—')}</Badge> },
    { key: 'outcome', label: 'Outcome', render: r => r.outcome || '—' },
    { key: 'next_action', label: 'Next action', render: r => r.next_action || '—' },
    { key: 'when', label: 'When', render: r => r.scheduled_at ? String(r.scheduled_at).slice(0, 16).replace('T', ' ') : '—' },
  ]

  return (
    <div style={{ padding: 28 }}>
      <PageHead eyebrow="Activity" title="Meetings & Calls" subtitle="Log calls and meetings. A next action creates a follow-up task." actions={<button className="btn primary" onClick={() => setShowCreate(true)}>+ Log call / meeting</button>} />
      {flash && <div className="notice" style={{ marginBottom: 10 }}>{flash}</div>}
      <FilterTabs value={filter} onChange={v => { setFilter(v); setPage(1) }} options={[{ value: 'all', label: 'All' }, ...TYPES.map(t => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))]} />
      <DataTable columns={columns} rows={rows} loading={loading} sortKey={sortKey} sortDir={sortDir} onSort={k => { setSortKey(k); setSortDir(d => sortKey === k && d === 'asc' ? 'desc' : 'asc') }} onRowClick={r => setEdit(r)} page={page} total={total} pageSize={PAGE_SIZE} onPage={setPage} />

      {showCreate && (
        <Modal title="Log call / meeting" onClose={() => setShowCreate(false)} width={560}>
          <form onSubmit={createItem}>
            <Field label="Company *"><CompanySearchSelect value={form.company_id} onChange={v => setForm({ ...form, company_id: v })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Type"><select className="input" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{TYPES.map(t => <option key={t} value={t}>{t}</option>)}</select></Field>
              <Field label="Status"><select className="input" value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option></select></Field>
            </div>
            <Field label="Subject *"><input className="input" required value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} /></Field>
            <Field label="When"><input className="input" type="datetime-local" value={form.scheduled_at} onChange={e => setForm({ ...form, scheduled_at: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="input" rows={2} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></Field>
            <Field label="Outcome"><input className="input" value={form.outcome} onChange={e => setForm({ ...form, outcome: e.target.value })} /></Field>
            <Field label="Next action (creates a task)"><input className="input" value={form.next_action} onChange={e => setForm({ ...form, next_action: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setShowCreate(false)} label="Save" />
          </form>
        </Modal>
      )}

      {edit && (
        <Modal title="Edit call / meeting" onClose={() => setEdit(null)} width={560}>
          <form onSubmit={saveEdit}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Type"><select className="input" value={edit.type || 'call'} onChange={e => setEdit({ ...edit, type: e.target.value })}>{TYPES.map(t => <option key={t} value={t}>{t}</option>)}</select></Field>
              <Field label="Status"><select className="input" value={edit.status || 'open'} onChange={e => setEdit({ ...edit, status: e.target.value })}><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option></select></Field>
            </div>
            <Field label="Subject *"><input className="input" required value={edit.subject || ''} onChange={e => setEdit({ ...edit, subject: e.target.value })} /></Field>
            <Field label="When"><input className="input" type="datetime-local" value={String(edit.scheduled_at || '').slice(0, 16)} onChange={e => setEdit({ ...edit, scheduled_at: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="input" rows={2} value={edit.description || ''} onChange={e => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Outcome"><input className="input" value={edit.outcome || ''} onChange={e => setEdit({ ...edit, outcome: e.target.value })} /></Field>
            <Field label="Next action (creates a task)"><input className="input" value={edit.next_action || ''} onChange={e => setEdit({ ...edit, next_action: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setEdit(null)} label="Save" />
          </form>
        </Modal>
      )}
    </div>
  )
}
