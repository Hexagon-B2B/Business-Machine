import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { lifecycleLabel, isTaskOpen, LIFECYCLE, notQualifiedReasonLabel } from '../constants'
import { canCreateActivity } from '../access'
import CompanyDetailBody from './CompanyDetailBody'
import CompanyDetailModals from './CompanyDetailModals'
import OpportunityDetail from '../components/OpportunityDetail'
import { emptyOppForm, createOppWithOptionalTask } from '../components/OpportunityShared'

export default function CompanyDetail({ id, go, access }) {
  const [company, setCompany] = useState(null)
  const [contacts, setContacts] = useState([])
  const [tasks, setTasks] = useState([])
  const [meetings, setMeetings] = useState([])
  const [opps, setOpps] = useState([])
  const [ownerProfile, setOwnerProfile] = useState(null)
  const [signals, setSignals] = useState([])
  const [tab, setTab] = useState(() => {
    try {
      const t = sessionStorage.getItem('hb2b_open_tab')
      if (t) { sessionStorage.removeItem('hb2b_open_tab'); return t }
    } catch (e) {}
    return 'overview'
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [flash, setFlash] = useState('')
  const [showContact, setShowContact] = useState(false)
  const [showTask, setShowTask] = useState(false)
  const [showMeeting, setShowMeeting] = useState(false)
  const [showOpp, setShowOpp] = useState(false)
  const [cForm, setCForm] = useState({ full_name: '', job_title: '', role: '', email: '', phone: '', phone_mobile_2: '', phone_landline: '', phone_extension: '', salutation: '', promo_opt_out: false })
  const [tForm, setTForm] = useState({ title: '', description: '', priority: 'medium', due_at: '', contact_id: '' })
  const [mForm, setMForm] = useState({ type: 'call', subject: '', description: '', outcome: '', next_action: '', scheduled_at: '', status: 'open', contact_id: '' })
  const [oForm, setOForm] = useState(() => emptyOppForm())
  const [editCompany, setEditCompany] = useState(null)
  const [editContact, setEditContact] = useState(null)
  const [editTask, setEditTask] = useState(null)
  const [editMeeting, setEditMeeting] = useState(null)
  const [selectedOpp, setSelectedOpp] = useState(null)
  const [saving, setSaving] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [transferTo, setTransferTo] = useState('')
  const [transferPurpose, setTransferPurpose] = useState('')
  const [profiles, setProfiles] = useState([])
  const [moveContact, setMoveContact] = useState(null)
  const [moveForm, setMoveForm] = useState({ mode: 'left', company_id: '', job_title: '', role: '', notes: '' })
  const [nqOpen, setNqOpen] = useState(false)
  const [nqReason, setNqReason] = useState('')

  useEffect(() => { if (id) load() }, [id])
  function showFlash(msg) { setFlash(msg); setTimeout(() => setFlash(''), 8000) }

  async function load() {
    setLoading(true); setLoadError('')
    const { data: co, error: coErr } = await supabase.from('companies').select('*').eq('id', id).maybeSingle()
    if (coErr || !co) { setLoadError(coErr?.message || 'Company not found'); setLoading(false); return }
    setCompany(co)
    async function safeList(table, orderCol, asc = true) {
      // Prefer not-deleted; include null state. Retry without order if column missing.
      let q = supabase.from(table).select('*').eq('company_id', id).or('state.is.null,state.neq.deleted')
      if (orderCol) q = q.order(orderCol, { ascending: asc, nullsFirst: false })
      let res = await q
      if (res.error && /column|order|due_date|due_at|scheduled_at/i.test(res.error.message || '')) {
        res = await supabase.from(table).select('*').eq('company_id', id).or('state.is.null,state.neq.deleted')
      }
      if (res.error) {
        // last resort: company_id only
        res = await supabase.from(table).select('*').eq('company_id', id)
      }
      if (res.error) showFlash(table + ': ' + res.error.message)
      return res.data || []
    }
    const [ctRows, tkRows, mtRows, opRows] = await Promise.all([
      safeList('contacts', 'full_name', true),
      safeList('tasks', 'due_at', true),
      safeList('meetings_calls', 'scheduled_at', false),
      safeList('opportunities', 'created_at', false),
    ])
    setContacts(ctRows); setTasks(tkRows); setMeetings(mtRows); setOpps(opRows)
    if (co.owner_id) {
      const { data: prof } = await supabase.from('profiles').select('id, full_name, email').eq('id', co.owner_id).maybeSingle()
      setOwnerProfile(prof)
    } else setOwnerProfile(null)
    setLoading(false)
  }

  async function openTransfer() {
    const { data } = await supabase.from('profiles').select('id, full_name, email').eq('active', true)
    setProfiles(data || [])
    setTransferOpen(true)
  }
  async function confirmTransfer(e) {
    e.preventDefault()
    if (!transferTo || !transferPurpose.trim()) { showFlash('Choose a person and enter a purpose.'); return }
    setSaving(true)
    const { error } = await supabase.from('companies').update({ owner_id: transferTo }).eq('id', id)
    if (!error) {
      await supabase.from('ownership_transfers').insert({ company_id: id, from_user_id: company?.owner_id || null, to_user_id: transferTo, purpose: transferPurpose.trim(), transferred_by: access?.userId || null }).then(() => {})
    }
    setSaving(false)
    if (error) showFlash(error.message)
    else { setTransferOpen(false); setTransferTo(''); setTransferPurpose(''); showFlash('Ownership transferred.'); load() }
  }
  async function addOpp(e) {
    e.preventDefault()
    if (saving) return
    if (!canCreateActivity(access, company?.owner_id)) { alert('Only the Account Owner can create opportunities.'); return }
    setSaving(true)
    const { error } = await createOppWithOptionalTask({ ...oForm, company_id: id }, id)
    setSaving(false)
    if (error) showFlash(error.message)
    else { setShowOpp(false); setOForm(emptyOppForm()); load() }
  }
  async function updateLifecycle(val, notQualifiedReason) {
    const patch = { lifecycle_status: val }
    if (val === 'not_qualified') patch.not_qualified_reason = notQualifiedReason || null
    const { error } = await supabase.from('companies').update(patch).eq('id', id)
    if (error) showFlash(error.message); else { setNqOpen(false); load() }
  }
  function onLifecycleChange(val) { if (val === 'not_qualified') { setNqOpen(true); return } updateLifecycle(val) }
  async function saveNotQualified(e) { e.preventDefault(); if (!nqReason) { showFlash('Select a reason.'); return } updateLifecycle('not_qualified', nqReason) }
  function openEdit() {
    setEditCompany({ ...company, hq: company.hq_location || company.hq || '', employees: company.employee_count ?? company.employees ?? '', gst: company.gst_no || company.gst || '', locations: (company.metadata && company.metadata.locations) || [] })
  }
  async function saveCompany(e) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    const empRaw = editCompany.employees
    const empVal = empRaw === '' || empRaw == null ? null : Number(empRaw)
    const short = (editCompany.short_name || editCompany.name || '').trim()
    const payload = {
      name: short, legal_name: editCompany.legal_name || null,
      short_name: short || null, address: editCompany.address || null,
      pincode: editCompany.pincode || null, city: editCompany.city || null,
      hq_location: editCompany.hq || editCompany.hq_location || null,
      country: editCompany.country || null, employee_count: empVal != null && !Number.isNaN(empVal) ? empVal : null,
      board_no: editCompany.board_no || null, website: editCompany.website || null, email: editCompany.email || null,
      gst_no: editCompany.gst || editCompany.gst_no || null, industry: editCompany.industry || null, notes: editCompany.notes || null,
      metadata: { ...(company.metadata || {}), locations: editCompany.locations || [], hq: editCompany.hq || null },
    }
    let { error } = await supabase.from('companies').update(payload).eq('id', id)
    const dropped = []
    for (let i = 0; error && i < 6 && /column|schema cache|not found/i.test(error.message || ''); i++) {
      const m = (error.message || '').match(/['"]([a-z_]+)['"]/i)
      const bad = m && m[1]
      if (!bad || !(bad in payload) || bad === 'metadata') break
      dropped.push(bad)
      delete payload[bad]
      ;({ error } = await supabase.from('companies').update(payload).eq('id', id))
    }
    setSaving(false)
    if (error) showFlash('Could not save company: ' + error.message)
    else {
      setEditCompany(null)
      showFlash(dropped.length ? ('Company saved. Skipped missing column: ' + dropped.join(', ') + '. Run sql/021 if HQ or short name did not save.') : 'Company saved.')
      load()
    }
  }
  async function saveContact(e) {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    const meta = { ...(editContact.metadata || {}), salutation: editContact.salutation || (editContact.metadata && editContact.metadata.salutation) || '', promo_opt_out: !!(editContact.promo_opt_out || (editContact.metadata && editContact.metadata.promo_opt_out)) }
    const { error } = await supabase.from('contacts').update({
      full_name: editContact.full_name, job_title: editContact.job_title || null, role: editContact.role || null,
      email: editContact.email || null, phone: editContact.phone || null, phone_mobile_2: editContact.phone_mobile_2 || null,
      phone_landline: editContact.phone_landline || null, phone_extension: editContact.phone_extension || null, metadata: meta,
    }).eq('id', editContact.id)
    setSaving(false)
    if (error) showFlash(error.message); else { setEditContact(null); load() }
  }
  function openMove(ct) { setMoveContact(ct); setMoveForm({ mode: 'left', company_id: '', job_title: ct.job_title || '', role: ct.role || '', notes: '' }) }
  async function saveMove(e) {
    e.preventDefault(); if (!moveContact) return; setSaving(true)
    if (moveForm.mode === 'left') {
      const meta = { ...(moveContact.metadata || {}), left_at: new Date().toISOString(), left_notes: moveForm.notes || '' }
      const { error } = await supabase.from('contacts').update({ contact_status: 'left', metadata: meta }).eq('id', moveContact.id)
      setSaving(false)
      if (error) showFlash(error.message); else { setMoveContact(null); load() }
      return
    }
    const meta = { ...(moveContact.metadata || {}), previous_company_id: moveContact.company_id, transferred_at: new Date().toISOString() }
    const { error } = await supabase.from('contacts').update({ company_id: moveForm.company_id, job_title: moveForm.job_title || null, role: moveForm.role || null, contact_status: 'active', metadata: meta }).eq('id', moveContact.id)
    setSaving(false)
    if (error) showFlash(error.message); else { setMoveContact(null); load() }
  }
  async function restoreContact(ct) {
    const { error } = await supabase.from('contacts').update({ contact_status: 'active' }).eq('id', ct.id)
    if (error) showFlash(error.message); else load()
  }
  async function addContact(e) {
    e.preventDefault(); if (!cForm.full_name.trim()) return; setSaving(true)
    const meta = { promo_opt_out: !!cForm.promo_opt_out }
    if (cForm.salutation) meta.salutation = cForm.salutation
    const { error } = await supabase.from('contacts').insert({ company_id: id, full_name: cForm.full_name.trim(), job_title: cForm.job_title || null, role: cForm.role || null, email: cForm.email || null, phone: cForm.phone || null, phone_mobile_2: cForm.phone_mobile_2 || null, phone_landline: cForm.phone_landline || null, phone_extension: cForm.phone_extension || null, metadata: meta, contact_status: 'active', state: 'active' })
    setSaving(false)
    if (error) showFlash(error.message); else { setShowContact(false); setCForm({ full_name: '', job_title: '', role: '', email: '', phone: '', phone_mobile_2: '', phone_landline: '', phone_extension: '', salutation: '', promo_opt_out: false }); load() }
  }
  async function addTask(e) {
    e.preventDefault()
    if (saving) return
    if (!canCreateActivity(access, company?.owner_id)) { alert('Only the Account Owner can create tasks.'); return }
    if (!tForm.title.trim()) return
    setSaving(true)
    const { error } = await supabase.from('tasks').insert({ company_id: id, title: tForm.title.trim(), description: tForm.description || null, priority: tForm.priority || 'medium', due_at: tForm.due_at || null, due_date: tForm.due_at || null, status: 'open', state: 'active', source: 'user' })
    setSaving(false)
    if (error) showFlash(error.message); else { setShowTask(false); setTForm({ title: '', description: '', priority: 'medium', due_at: '', contact_id: '' }); load() }
  }
  async function addMeeting(e) {
    e.preventDefault()
    if (saving) return
    if (!canCreateActivity(access, company?.owner_id)) { alert('Only the Account Owner can log calls/meetings.'); return }
    setSaving(true)
    const meetStatus = (mForm.status === 'done' ? 'completed' : (mForm.status || 'open'))
    const { error } = await supabase.from('meetings_calls').insert({ company_id: id, type: mForm.type || 'call', subject: mForm.subject, description: mForm.description || null, outcome: mForm.outcome || null, next_action: mForm.next_action || null, scheduled_at: mForm.scheduled_at || null, status: meetStatus, state: 'active' })
    if (!error && (mForm.next_action || '').trim()) {
      await supabase.from('tasks').insert({ company_id: id, title: (mForm.next_action || '').trim().slice(0, 200), description: 'Next action from ' + (mForm.type || 'call') + ': ' + (mForm.subject || ''), priority: 'medium', status: 'open', state: 'active', source: 'user', metadata: { origin: 'meeting_next_action' } })
    }
    setSaving(false)
    if (error) showFlash(error.message); else { setShowMeeting(false); load() }
  }
  async function saveEditTask(e) {
    e.preventDefault(); setSaving(true)
    const status = editTask.status === 'done' ? 'completed' : (editTask.status || 'open')
    const { error } = await supabase.from('tasks').update({ title: editTask.title, status, priority: editTask.priority, due_at: editTask.due_at || null, due_date: editTask.due_at || null }).eq('id', editTask.id)
    if (!error && (status === 'completed' || status === 'done') && editTask.next_due) {
      await supabase.from('tasks').insert({ company_id: id, title: (editTask.next_title || ('Follow-up: ' + (editTask.title || ''))).slice(0, 200), description: 'Follow-up after: ' + (editTask.title || ''), priority: editTask.priority || 'medium', status: 'open', due_at: editTask.next_due, state: 'active', source: 'user', metadata: { origin: 'task_complete', parent_task_id: editTask.id } })
    }
    setSaving(false)
    if (error) showFlash(error.message); else { setEditTask(null); load() }
  }
  async function saveEditMeeting(e) {
    e.preventDefault(); setSaving(true)
    const meetStatus = (editMeeting.status === 'done' ? 'completed' : (editMeeting.status || 'open'))
    const { error } = await supabase.from('meetings_calls').update({ type: editMeeting.type, subject: editMeeting.subject, description: editMeeting.description || null, outcome: editMeeting.outcome || null, next_action: editMeeting.next_action || null, status: meetStatus, scheduled_at: editMeeting.scheduled_at || null }).eq('id', editMeeting.id)
    if (!error && (editMeeting.next_action || '').trim()) {
      await supabase.from('tasks').insert({ company_id: id, title: (editMeeting.next_action || '').trim().slice(0, 200), description: 'Next action from ' + (editMeeting.type || 'call') + ': ' + (editMeeting.subject || ''), priority: 'medium', status: 'open', state: 'active', source: 'user', metadata: { origin: 'meeting_next_action', meeting_id: editMeeting.id } })
    }
    setSaving(false)
    if (error) showFlash(error.message); else { setEditMeeting(null); load() }
  }

  if (loading) return <div className="loading" style={{ padding: 40 }}>Loading company…</div>
  if (!id || loadError || !company) {
    return (<div className="empty" style={{ padding: 40 }}>{loadError || (!id ? 'No company selected.' : 'Company not found.')}<div style={{ marginTop: 12 }}><button className="btn" onClick={() => go('companies')}>Back to companies</button></div></div>)
  }
  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'contacts', label: `Contacts (${contacts.length})` },
    { id: 'tasks', label: `Tasks (${tasks.length})` },
    { id: 'meetings', label: `Calls & meetings (${meetings.length})` },
    { id: 'opps', label: `Opportunities (${opps.length})` },
    { id: 'quoted', label: 'Quoted items' },
    { id: 'research', label: 'Research' },
  ]
  return (
    <div>
      {flash && <div className="notice" style={{ marginBottom: 10 }}>{flash}</div>}
      {selectedOpp ? (
        <OpportunityDetail opportunity={{ ...selectedOpp, companies: company }} contacts={contacts} onClose={() => { setSelectedOpp(null); load() }} onSaved={() => load()} onCopied={(created) => { setSelectedOpp({ ...selectedOpp, ...created, companies: company }); load() }} />
      ) : (
        <CompanyDetailBody
          company={company} contacts={contacts} tasks={tasks} meetings={meetings} opps={opps}
          activeContacts={contacts.filter(c => (c.contact_status || 'active') !== 'left')}
          leftContacts={contacts.filter(c => (c.contact_status || 'active') === 'left')}
          mayCreate={canCreateActivity(access, company?.owner_id)}
          ownerProfile={ownerProfile} signals={signals} tab={tab} tabs={tabs} setTab={setTab}
          access={access} go={go} id={id} flash={flash}
          setShowContact={setShowContact} setCForm={setCForm}
          setEditingContactId={() => {}} setDupHints={() => {}}
          setShowTask={setShowTask} setTForm={setTForm} setShowMeeting={setShowMeeting} setMForm={setMForm}
          setShowOpp={setShowOpp} setOForm={setOForm} setEditCompany={setEditCompany} setEditContact={setEditContact}
          setEditTask={setEditTask} setEditMeeting={setEditMeeting} selectedOpp={selectedOpp} setSelectedOpp={setSelectedOpp} load={load}
          openTransfer={openTransfer} openMove={openMove} restoreContact={restoreContact}
          onLifecycleChange={onLifecycleChange} openEdit={openEdit}
        />
      )}
      <CompanyDetailModals
        showContact={showContact} setShowContact={setShowContact} cForm={cForm} setCForm={setCForm} addContact={addContact}
        showTask={showTask} setShowTask={setShowTask} tForm={tForm} setTForm={setTForm} addTask={addTask}
        showMeeting={showMeeting} setShowMeeting={setShowMeeting} mForm={mForm} setMForm={setMForm} addMeeting={addMeeting}
        showOpp={showOpp} setShowOpp={setShowOpp} oForm={oForm} setOForm={setOForm} addOpp={addOpp}
        editCompany={editCompany} setEditCompany={setEditCompany} saveCompany={saveCompany}
        editContact={editContact} setEditContact={setEditContact} saveContact={saveContact}
        editTask={editTask} setEditTask={setEditTask} saveEditTask={saveEditTask}
        editMeeting={editMeeting} setEditMeeting={setEditMeeting} saveEditMeeting={saveEditMeeting}
        saving={saving} company={company} contacts={contacts} access={access} id={id} load={load}
        transferOpen={transferOpen} setTransferOpen={setTransferOpen} transferTo={transferTo} setTransferTo={setTransferTo}
        transferPurpose={transferPurpose} setTransferPurpose={setTransferPurpose} profiles={profiles} confirmTransfer={confirmTransfer}
        moveContact={moveContact} setMoveContact={setMoveContact} moveForm={moveForm} setMoveForm={setMoveForm} saveMove={saveMove}
        nqOpen={nqOpen} setNqOpen={setNqOpen} nqReason={nqReason} setNqReason={setNqReason} saveNotQualified={saveNotQualified}
      />
    </div>
  )
}
