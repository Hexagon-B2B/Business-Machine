import { Modal, Field, Actions } from '../ui'
import { CompanySearchSelect } from '../ui'
import { NOT_QUALIFIED_REASONS } from '../constants'

export default function CompanyDetailModals(p) {
  const {
    showContact, setShowContact, cForm, setCForm, addContact,
    showTask, setShowTask, tForm, setTForm, addTask,
    showMeeting, setShowMeeting, mForm, setMForm, addMeeting,
    showOpp, setShowOpp, oForm, setOForm, addOpp,
    editCompany, setEditCompany, saveCompany,
    editContact, setEditContact, saveContact,
    editTask, setEditTask, saveEditTask,
    editMeeting, setEditMeeting, saveEditMeeting,
    saving, contacts,
    transferOpen, setTransferOpen, transferTo, setTransferTo, transferPurpose, setTransferPurpose, profiles, confirmTransfer,
    moveContact, setMoveContact, moveForm, setMoveForm, saveMove,
    nqOpen, setNqOpen, nqReason, setNqReason, saveNotQualified,
  } = p

  return (
    <>
      {showContact && (
        <Modal title="New contact" onClose={() => setShowContact(false)} width={560}>
          <form onSubmit={addContact}>
            <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 12 }}>
              <Field label="Salutation"><input className="input" value={cForm.salutation || ''} onChange={e => setCForm({ ...cForm, salutation: e.target.value })} placeholder="Mr / Ms" /></Field>
              <Field label="Full name *"><input className="input" required value={cForm.full_name} onChange={e => setCForm({ ...cForm, full_name: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Job title"><input className="input" value={cForm.job_title} onChange={e => setCForm({ ...cForm, job_title: e.target.value })} /></Field>
              <Field label="Role"><input className="input" value={cForm.role} onChange={e => setCForm({ ...cForm, role: e.target.value })} /></Field>
            </div>
            <Field label="Email"><input className="input" type="email" value={cForm.email} onChange={e => setCForm({ ...cForm, email: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Mobile"><input className="input" value={cForm.phone} onChange={e => setCForm({ ...cForm, phone: e.target.value })} /></Field>
              <Field label="Mobile 2"><input className="input" value={cForm.phone_mobile_2} onChange={e => setCForm({ ...cForm, phone_mobile_2: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Landline"><input className="input" value={cForm.phone_landline} onChange={e => setCForm({ ...cForm, phone_landline: e.target.value })} /></Field>
              <Field label="Extension"><input className="input" value={cForm.phone_extension} onChange={e => setCForm({ ...cForm, phone_extension: e.target.value })} /></Field>
            </div>
            <Actions saving={saving} onCancel={() => setShowContact(false)} label="Save contact" />
          </form>
        </Modal>
      )}

      {showTask && (
        <Modal title="New task" onClose={() => setShowTask(false)} width={520}>
          <form onSubmit={addTask}>
            <Field label="Title *"><input className="input" required value={tForm.title} onChange={e => setTForm({ ...tForm, title: e.target.value })} /></Field>
            <Field label="Description"><textarea className="input" rows={2} value={tForm.description} onChange={e => setTForm({ ...tForm, description: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Priority">
                <select className="input" value={tForm.priority} onChange={e => setTForm({ ...tForm, priority: e.target.value })}>
                  <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                </select>
              </Field>
              <Field label="Due"><input className="input" type="date" value={tForm.due_at} onChange={e => setTForm({ ...tForm, due_at: e.target.value })} /></Field>
            </div>
            <Actions saving={saving} onCancel={() => setShowTask(false)} label="Create task" />
          </form>
        </Modal>
      )}

      {showMeeting && (
        <Modal title="Log call / meeting" onClose={() => setShowMeeting(false)} width={560}>
          <form onSubmit={addMeeting}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Type">
                <select className="input" value={mForm.type} onChange={e => setMForm({ ...mForm, type: e.target.value })}>
                  <option value="call">Call</option><option value="meeting">Meeting</option><option value="visit">Visit</option><option value="message">Message</option>
                </select>
              </Field>
              <Field label="Status">
                <select className="input" value={mForm.status} onChange={e => setMForm({ ...mForm, status: e.target.value })}>
                  <option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option>
                </select>
              </Field>
            </div>
            <Field label="Subject *"><input className="input" required value={mForm.subject} onChange={e => setMForm({ ...mForm, subject: e.target.value })} /></Field>
            <Field label="When"><input className="input" type="datetime-local" value={mForm.scheduled_at} onChange={e => setMForm({ ...mForm, scheduled_at: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="input" rows={2} value={mForm.description} onChange={e => setMForm({ ...mForm, description: e.target.value })} /></Field>
            <Field label="Outcome"><input className="input" value={mForm.outcome} onChange={e => setMForm({ ...mForm, outcome: e.target.value })} /></Field>
            <Field label="Next action (creates a task)"><input className="input" value={mForm.next_action || ''} onChange={e => setMForm({ ...mForm, next_action: e.target.value })} placeholder="What to do next" /></Field>
            <Actions saving={saving} onCancel={() => setShowMeeting(false)} label="Save" />
          </form>
        </Modal>
      )}

      {showOpp && (
        <Modal title="New opportunity" onClose={() => setShowOpp(false)} width={640}>
          <form onSubmit={addOpp}>
            <Field label="Name"><input className="input" value={oForm.name} onChange={e => setOForm({ ...oForm, name: e.target.value })} /></Field>
            <Field label="Requirement *"><textarea className="input" rows={2} required value={oForm.requirement} onChange={e => setOForm({ ...oForm, requirement: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Stage">
                <select className="input" value={oForm.stage} onChange={e => setOForm({ ...oForm, stage: e.target.value })}>
                  <option value="requirement">Requirement</option><option value="qualification">Qualification</option><option value="discovery">Discovery</option>
                  <option value="solution">Solution</option><option value="quotation">Quotation</option><option value="negotiation">Negotiation</option><option value="decision">Decision</option>
                </select>
              </Field>
              <Field label="Deal size estimate"><input className="input" type="number" value={oForm.deal_size} onChange={e => setOForm({ ...oForm, deal_size: e.target.value })} /></Field>
            </div>
            <Field label="Primary contact">
              <select className="input" value={oForm.primary_contact_id} onChange={e => setOForm({ ...oForm, primary_contact_id: e.target.value })}>
                <option value="">—</option>
                {(contacts || []).map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}
              </select>
            </Field>
            <Actions saving={saving} onCancel={() => setShowOpp(false)} label="Create opportunity" />
          </form>
        </Modal>
      )}

      {editTask && (
        <Modal title="Edit task" onClose={() => setEditTask(null)} width={520}>
          <form onSubmit={saveEditTask}>
            <Field label="Title *"><input className="input" required value={editTask.title || ''} onChange={e => setEditTask({ ...editTask, title: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Status">
                <select className="input" value={editTask.status === 'completed' ? 'done' : (editTask.status || 'open')} onChange={e => setEditTask({ ...editTask, status: e.target.value })}>
                  <option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option><option value="cancelled">Cancelled</option>
                </select>
              </Field>
              <Field label="Priority">
                <select className="input" value={editTask.priority || 'medium'} onChange={e => setEditTask({ ...editTask, priority: e.target.value })}>
                  <option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
                </select>
              </Field>
            </div>
            <Field label="Due date"><input className="input" type="date" value={String(editTask.due_at || editTask.due_date || '').slice(0, 10)} onChange={e => setEditTask({ ...editTask, due_at: e.target.value })} /></Field>
            {(editTask.status === 'done' || editTask.status === 'completed') && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <Field label="Next task title"><input className="input" value={editTask.next_title || ''} onChange={e => setEditTask({ ...editTask, next_title: e.target.value })} placeholder="Follow-up" /></Field>
                <Field label="Next due"><input className="input" type="date" value={editTask.next_due || ''} onChange={e => setEditTask({ ...editTask, next_due: e.target.value })} /></Field>
              </div>
            )}
            <Actions saving={saving} onCancel={() => setEditTask(null)} label="Save task" />
          </form>
        </Modal>
      )}

      {editMeeting && (
        <Modal title="Edit call / meeting" onClose={() => setEditMeeting(null)} width={560}>
          <form onSubmit={saveEditMeeting}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Type">
                <select className="input" value={editMeeting.type || 'call'} onChange={e => setEditMeeting({ ...editMeeting, type: e.target.value })}>
                  <option value="call">Call</option><option value="meeting">Meeting</option><option value="visit">Visit</option><option value="message">Message</option>
                </select>
              </Field>
              <Field label="Status">
                <select className="input" value={editMeeting.status || 'open'} onChange={e => setEditMeeting({ ...editMeeting, status: e.target.value })}>
                  <option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option>
                </select>
              </Field>
            </div>
            <Field label="Subject *"><input className="input" required value={editMeeting.subject || ''} onChange={e => setEditMeeting({ ...editMeeting, subject: e.target.value })} /></Field>
            <Field label="When"><input className="input" type="datetime-local" value={String(editMeeting.scheduled_at || '').slice(0, 16)} onChange={e => setEditMeeting({ ...editMeeting, scheduled_at: e.target.value })} /></Field>
            <Field label="Outcome"><input className="input" value={editMeeting.outcome || ''} onChange={e => setEditMeeting({ ...editMeeting, outcome: e.target.value })} /></Field>
            <Field label="Next action (creates a task)"><input className="input" value={editMeeting.next_action || ''} onChange={e => setEditMeeting({ ...editMeeting, next_action: e.target.value })} placeholder="What to do next" /></Field>
            <Actions saving={saving} onCancel={() => setEditMeeting(null)} label="Save" />
          </form>
        </Modal>
      )}

      {transferOpen && (
        <Modal title="Transfer ownership" onClose={() => setTransferOpen(false)} width={480}>
          <form onSubmit={confirmTransfer}>
            <Field label="New owner">
              <select className="input" value={transferTo} onChange={e => setTransferTo(e.target.value)} required>
                <option value="">Select</option>
                {(profiles || []).map(pr => <option key={pr.id} value={pr.id}>{pr.full_name || pr.email}</option>)}
              </select>
            </Field>
            <Field label="Purpose *"><textarea className="input" rows={2} required value={transferPurpose} onChange={e => setTransferPurpose(e.target.value)} /></Field>
            <Actions saving={saving} onCancel={() => setTransferOpen(false)} label="Transfer" />
          </form>
        </Modal>
      )}

      {moveContact && (
        <Modal title="Move contact" onClose={() => setMoveContact(null)} width={520}>
          <form onSubmit={saveMove}>
            <Field label="Mode">
              <select className="input" value={moveForm.mode} onChange={e => setMoveForm({ ...moveForm, mode: e.target.value })}>
                <option value="left">Left company</option>
                <option value="transfer">Transfer to another company</option>
              </select>
            </Field>
            {moveForm.mode === 'transfer' && (
              <>
                <Field label="Company"><CompanySearchSelect value={moveForm.company_id} onChange={v => setMoveForm({ ...moveForm, company_id: v })} /></Field>
                <Field label="Job title"><input className="input" value={moveForm.job_title} onChange={e => setMoveForm({ ...moveForm, job_title: e.target.value })} /></Field>
                <Field label="Role"><input className="input" value={moveForm.role} onChange={e => setMoveForm({ ...moveForm, role: e.target.value })} /></Field>
              </>
            )}
            <Field label="Notes"><textarea className="input" rows={2} value={moveForm.notes} onChange={e => setMoveForm({ ...moveForm, notes: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setMoveContact(null)} label="Save" />
          </form>
        </Modal>
      )}

      {nqOpen && (
        <Modal title="Not qualified" onClose={() => setNqOpen(false)} width={420}>
          <form onSubmit={saveNotQualified}>
            <Field label="Reason">
              <select className="input" value={nqReason} onChange={e => setNqReason(e.target.value)} required>
                <option value="">Select</option>
                {(NOT_QUALIFIED_REASONS || []).map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </Field>
            <Actions saving={saving} onCancel={() => setNqOpen(false)} label="Save" />
          </form>
        </Modal>
      )}
    </>
  )
}
