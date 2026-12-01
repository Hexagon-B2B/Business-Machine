import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { LIFECYCLE, lifecycleLabel, isTaskOpen } from '../constants'
import { canCreateActivity } from '../access'
import CompanyDetailBody from './CompanyDetailBody'
import CompanyDetailModals from './CompanyDetailModals'
import OpportunityDetail from './OpportunityDetail'

const EMPTY_OPP = { name: '', requirement: '', stage: 'requirement', deal_size: '', expected_close: '', next_action: '', next_action_due: '', solution: '', primary_contact_id: '', lost_reason: '' }

export default function CompanyDetail({ id, go, access }) {
  const [company, setCompany] = useState(null)
  const [contacts, setContacts] = useState([])
  const [tasks, setTasks] = useState([])
  const [meetings, setMeetings] = useState([])
  const [opps, setOpps] = useState([])
  const [ownerProfile, setOwnerProfile] = useState(null)
  const [signals, setSignals] = useState([])
  const [tab, setTab] = useState('overview')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [showContact, setShowContact] = useState(false)
  const [showTask, setShowTask] = useState(false)
  const [showMeeting, setShowMeeting] = useState(false)
  const [showOpp, setShowOpp] = useState(false)
  const [cForm, setCForm] = useState({ full_name: '', job_title: '', role: '', email: '', phone: '', phone_mobile_2: '', phone_landline: '', phone_extension: '', salutation: '' })
  const [tForm, setTForm] = useState({ title: '', description: '', priority: 'medium', due_at: '', contact_id: '' })
  const [mForm, setMForm] = useState({ type: 'call', subject: '', description: '', outcome: '', next_action: '', scheduled_at: '', status: 'open', contact_id: '' })
  const [oForm, setOForm] = useState({ ...EMPTY_OPP })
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

  useEffect(() => { if (id) load() }, [id])

  async function load() {
    setLoading(true); setLoadError('')
    const { data: co, error: coErr } = await supabase.from('companies').select('*').eq('id', id).maybeSingle()
    if (coErr || !co) { setLoadError(coErr?.message || 'Company not found'); setLoading(false); return }
    setCompany(co)
    const [ct, tk, mt, op] = await Promise.all([
      supabase.from('contacts').select('*').eq('company_id', id).neq('state', 'deleted').order('full_name'),
      supabase.from('tasks').select('*').eq('company_id', id).neq('state', 'deleted').order('due_date'),
      supabase.from('meetings_calls').select('*').eq('company_id', id).neq('state', 'deleted').order('scheduled_at', { ascending: false }),
      supabase.from('opportunities').select('*').eq('company_id', id).neq('state', 'deleted').order('created_at', { ascending: false }),
    ])
    setContacts(ct.data || []); setTasks(tk.data || []); setMeetings(mt.data || []); setOpps(op.data || [])
    if (co.owner_id) {
      const { data: prof } = await supabase.from('profiles').select('id, full_name, email').eq('id', co.owner_id).maybeSingle()
      setOwnerProfile(prof)
    } else setOwnerProfile(null)
    setLoading(false)
  }

  async function addContact(e) {
    e.preventDefault()
    if (!cForm.full_name.trim()) return
    setSaving(true)
    const meta = cForm.salutation ? { salutation: cForm.salutation } : {}
    const { error } = await supabase.from('contacts').insert({
      company_id: id, full_name: cForm.full_name.trim(), job_title: cForm.job_title || null, role: cForm.role || null,
      email: cForm.email || null, phone: cForm.phone || null, phone_mobile_2: cForm.phone_mobile_2 || null,
      phone_landline: cForm.phone_landline || null, phone_extension: cForm.phone_extension || null,
      metadata: meta, contact_status: 'active', state: 'active',
    })
    setSaving(false)
    if (error) alert(error.message); else { setShowContact(false); setCForm({ full_name: '', job_title: '', role: '', email: '', phone: '', phone_mobile_2: '', phone_landline: '', phone_extension: '', salutation: '' }); load() }
  }

  async function addTask(e) {
    e.preventDefault()
    if (!canCreateActivity(access, company?.owner_id)) { alert('Only the Account Owner can create tasks.'); return }
    if (!tForm.title.trim()) return
    setSaving(true)
    const { error } = await supabase.from('tasks').insert({
      company_id: id, title: tForm.title.trim(), description: tForm.description || null,
      priority: tForm.priority || 'medium', due_date: tForm.due_at || null, status: 'open', state: 'active', source: 'user',
    })
    setSaving(false)
    if (error) alert(error.message); else { setShowTask(false); setTForm({ title: '', description: '', priority: 'medium', due_at: '', contact_id: '' }); load() }
  }

  async function addMeeting(e) {
    e.preventDefault()
    if (!canCreateActivity(access, company?.owner_id)) { alert('Only the Account Owner can log calls/meetings.'); return }
    setSaving(true)
    const { error } = await supabase.from('meetings_calls').insert({
      company_id: id, type: mForm.type || 'call', subject: mForm.subject, notes: mForm.description || null,
      outcome: mForm.outcome || null, next_action: mForm.next_action || null, scheduled_at: mForm.scheduled_at || null, status: mForm.status || 'open',
      created_by: access?.userId || null,
    })
    if (!error && (mForm.next_action || '').trim()) {
      await supabase.from('tasks').insert({
        company_id: id,
        title: (mForm.next_action || '').trim().slice(0, 200),
        description: 'Next action from ' + (mForm.type || 'call') + ': ' + (mForm.subject || ''),
        priority: 'medium', status: 'open', state: 'active', source: 'user',
        metadata: { origin: 'meeting_next_action' },
      })
    }
    setSaving(false)
    if (error) alert(error.message); else { setShowMeeting(false); load() }
  }

  async function saveEditTask(e) {
    e.preventDefault()
    setSaving(true)
    const status = editTask.status === 'done' ? 'completed' : (editTask.status || 'open')
    const { error } = await supabase.from('tasks').update({
      title: editTask.title, status, priority: editTask.priority, due_date: editTask.due_at || null,
    }).eq('id', editTask.id)
    if (!error && (status === 'completed' || status === 'done') && editTask.next_due) {
      await supabase.from('tasks').insert({
        company_id: id,
        title: (editTask.next_title || ('Follow-up: ' + (editTask.title || ''))).slice(0, 200),
        description: 'Follow-up after: ' + (editTask.title || ''),
        priority: editTask.priority || 'medium',
        status: 'open', due_at: editTask.next_due, state: 'active', source: 'user',
        metadata: { origin: 'task_complete', parent_task_id: editTask.id },
      })
    }
    setSaving(false)
    if (error) alert(error.message); else { setEditTask(null); load() }
  }

  async function saveEditMeeting(e) {
    e.preventDefault()
    setSaving(true)
    const { error } = await supabase.from('meetings_calls').update({
      type: editMeeting.type, subject: editMeeting.subject, outcome: editMeeting.outcome || null,
      next_action: editMeeting.next_action || null, status: editMeeting.status, scheduled_at: editMeeting.scheduled_at || null,
    }).eq('id', editMeeting.id)
    if (!error && (editMeeting.next_action || '').trim()) {
      await supabase.from('tasks').insert({
        company_id: id,
        title: (editMeeting.next_action || '').trim().slice(0, 200),
        description: 'Next action from ' + (editMeeting.type || 'call') + ': ' + (editMeeting.subject || ''),
        priority: 'medium', status: 'open', state: 'active', source: 'user',
        metadata: { origin: 'meeting_next_action', meeting_id: editMeeting.id },
      })
    }
    setSaving(false)
    if (error) alert(error.message); else { setEditMeeting(null); load() }
  }

  if (loading) return <div className="loading" style={{ padding: 40 }}>Loading company…</div>
  if (!id || loadError || !company) {
    return (
      <div className="empty" style={{ padding: 40 }}>
        {loadError || (!id ? 'No company selected.' : 'Company not found.')}
        <div style={{ marginTop: 12 }}><button className="btn" onClick={() => go('companies')}>Back to companies</button></div>
      </div>
    )
  }

  const tabs = [
    { id: 'overview', label: 'Overview' },
    { id: 'contacts', label: `Contacts (${contacts.length})` },
    { id: 'tasks', label: `Tasks (${tasks.filter(t => isTaskOpen(t.status)).length})` },
    { id: 'meetings', label: `Calls & meetings (${meetings.length})` },
    { id: 'opportunities', label: `Opportunities (${opps.length})` },
  ]

  return (
    <div>
      {selectedOpp ? (
        <OpportunityDetail opportunity={{ ...selectedOpp, companies: company, _contacts: contacts }} onBack={() => { setSelectedOpp(null); load() }} onTotalChange={v => setSelectedOpp(o => o ? { ...o, deal_size: v } : o)} />
      ) : (
        <CompanyDetailBody
          company={company} contacts={contacts} tasks={tasks} meetings={meetings} opps={opps}
          ownerProfile={ownerProfile} signals={signals} tab={tab} tabs={tabs} setTab={setTab}
          access={access} go={go} setShowContact={setShowContact} setCForm={setCForm}
          setShowTask={setShowTask} setTForm={setTForm} setShowMeeting={setShowMeeting} setMForm={setMForm}
          setShowOpp={setShowOpp} setEditCompany={setEditCompany} setEditContact={setEditContact}
          setEditTask={setEditTask} setEditMeeting={setEditMeeting} selectedOpp={selectedOpp} setSelectedOpp={setSelectedOpp} load={load}
          setTransferOpen={setTransferOpen} setMoveContact={setMoveContact}
        />
      )}
      <CompanyDetailModals
        showContact={showContact} setShowContact={setShowContact} cForm={cForm} setCForm={setCForm} addContact={addContact}
        showTask={showTask} setShowTask={setShowTask} tForm={tForm} setTForm={setTForm} addTask={addTask}
        showMeeting={showMeeting} setShowMeeting={setShowMeeting} mForm={mForm} setMForm={setMForm} addMeeting={addMeeting}
        showOpp={showOpp} setShowOpp={setShowOpp} oForm={oForm} setOForm={setOForm}
        editCompany={editCompany} setEditCompany={setEditCompany}
        editContact={editContact} setEditContact={setEditContact}
        editTask={editTask} setEditTask={setEditTask} saveEditTask={saveEditTask}
        editMeeting={editMeeting} setEditMeeting={setEditMeeting} saveEditMeeting={saveEditMeeting}
        saving={saving} company={company} contacts={contacts} access={access} id={id} load={load}
        transferOpen={transferOpen} setTransferOpen={setTransferOpen} transferTo={transferTo} setTransferTo={setTransferTo}
        transferPurpose={transferPurpose} setTransferPurpose={setTransferPurpose} profiles={profiles}
        moveContact={moveContact} setMoveContact={setMoveContact} moveForm={moveForm} setMoveForm={setMoveForm}
      />
    </div>
  )
}
