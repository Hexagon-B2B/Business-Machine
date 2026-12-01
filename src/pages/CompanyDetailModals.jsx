import { Modal, Field, Actions, CompanySearchSelect } from '../ui'
import { OpportunityCreateFields } from '../components/OpportunityShared'
import { ROLES, NOT_QUALIFIED_REASONS } from '../constants'

export default function CompanyDetailModals(p) {
  const {
    company, contacts, id, saving,
    cForm, setCForm, dupHints, setDupHints, checkDup, editingContactId, showContact, setShowContact, saveContact,
    moveContact, setMoveContact, moveForm, setMoveForm, saveMove,
    showTask, setShowTask, tForm, setTForm, addTask,
    editTask, setEditTask, saveEditTask,
    showMeeting, setShowMeeting, mForm, setMForm, addMeeting,
    editMeeting, setEditMeeting, saveEditMeeting,
    showOpp, setShowOpp, oForm, setOForm, addOpp,
    showEdit, setShowEdit, eForm, setEForm, saveCompany,
    showNotQualified, setShowNotQualified, nqReason, setNqReason, saveNotQualified,
    showTransfer, setShowTransfer, transferTo, setTransferTo, transferReason, setTransferReason,
    transferBusy, teamProfiles, ownerProfile, confirmTransfer,
  } = p

  return (
    <>
      {showContact && (
        <Modal title={editingContactId ? 'Edit contact' : 'Add contact'} onClose={() => setShowContact(false)} width={560}>
          <form onSubmit={saveContact}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 12 }}>
              <Field label="Full name *"><input className="input" required value={cForm.full_name || ''} onChange={e => setCForm({ ...cForm, full_name: e.target.value })} /></Field>
              <Field label="Salutation (Kind Attention)">
                <select className="input" value={cForm.salutation || ''} onChange={e => setCForm({ ...cForm, salutation: e.target.value })}>
                  <option value="">— None —</option>
                  <option value="Mr.">Mr.</option>
                  <option value="Ms.">Ms.</option>
                  <option value="Mrs.">Mrs.</option>
                  <option value="Dr.">Dr.</option>
                </select>
              </Field>
            </div>
            <Field label="Job title"><input className="input" value={cForm.job_title || ''} onChange={e => setCForm({ ...cForm, job_title: e.target.value })} /></Field>
            <Field label="Role"><select className="input" value={cForm.role || ''} onChange={e => setCForm({ ...cForm, role: e.target.value })}><option value="">—</option>{ROLES.map(r => <option key={r} value={r}>{r}</option>)}</select></Field>
            <Field label="Email"><input className="input" type="email" value={cForm.email || ''} onChange={e => setCForm({ ...cForm, email: e.target.value })} onBlur={e => checkDup && checkDup('email', e.target.value)} />{dupHints?.email && <div style={{ fontSize: 12, color: '#b45309', marginTop: 4 }}>{dupHints.email}</div>}</Field>
            <Field label="Mobile"><input className="input" value={cForm.phone || ''} onChange={e => setCForm({ ...cForm, phone: e.target.value })} onBlur={e => checkDup && checkDup('phone', e.target.value)} />{dupHints?.phone && <div style={{ fontSize: 12, color: '#b45309', marginTop: 4 }}>{dupHints.phone}</div>}</Field>
            <Field label="Mobile 2"><input className="input" value={cForm.phone_mobile_2 || ''} onChange={e => setCForm({ ...cForm, phone_mobile_2: e.target.value })} onBlur={e => checkDup && checkDup('phone_mobile_2', e.target.value)} />{dupHints?.phone_mobile_2 && <div style={{ fontSize: 12, color: '#b45309', marginTop: 4 }}>{dupHints.phone_mobile_2}</div>}</Field>
            <Field label="Landline"><input className="input" value={cForm.phone_landline || ''} onChange={e => setCForm({ ...cForm, phone_landline: e.target.value })} /></Field>
            <Field label="Extension"><input className="input" value={cForm.phone_extension || ''} onChange={e => setCForm({ ...cForm, phone_extension: e.target.value })} /></Field>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, marginBottom: 12 }}>
              <input type="checkbox" checked={!!cForm.promo_opt_out} onChange={e => setCForm({ ...cForm, promo_opt_out: e.target.checked })} />
              No promo / do not market
            </label>
            <Actions saving={saving} onCancel={() => setShowContact(false)} label={editingContactId ? 'Save contact' : 'Add contact'} />
          </form>
        </Modal>
      )}

      {moveContact && (
        <Modal title={`Move — ${moveContact.full_name || ''}`} onClose={() => setMoveContact(null)} width={520}>
          <form onSubmit={saveMove}>
            <Field label="Action">
              <select className="input" value={moveForm.mode} onChange={e => setMoveForm({ ...moveForm, mode: e.target.value })}>
                <option value="left">Mark as Left</option>
                <option value="transfer">Transfer to another company</option>
              </select>
            </Field>
            {moveForm.mode === 'transfer' && (
              <>
                <Field label="New company *">
                  <CompanySearchSelect value={moveForm.new_company_id} onChange={id => setMoveForm({ ...moveForm, new_company_id: id })} required />
                </Field>
                <Field label="New job title"><input className="input" value={moveForm.job_title} onChange={e => setMoveForm({ ...moveForm, job_title: e.target.value })} /></Field>
                <Field label="Role"><input className="input" value={moveForm.role} onChange={e => setMoveForm({ ...moveForm, role: e.target.value })} /></Field>
              </>
            )}
            {moveForm.mode === 'left' && (
              <Field label="Left reason"><input className="input" value={moveForm.left_reason} onChange={e => setMoveForm({ ...moveForm, left_reason: e.target.value })} /></Field>
            )}
            <Field label="Notes"><textarea className="input" rows={2} value={moveForm.notes} onChange={e => setMoveForm({ ...moveForm, notes: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setMoveContact(null)} label="Save" />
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
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </Field>
              <Field label="Due date"><input className="input" type="date" value={tForm.due_at} onChange={e => setTForm({ ...tForm, due_at: e.target.value })} /></Field>
            </div>
            <Actions saving={saving} onCancel={() => setShowTask(false)} label="Create task" />
          </form>
        </Modal>
      )}

      {editTask && (
        <Modal title="Edit task" onClose={() => setEditTask(null)} width={520}>
          <form onSubmit={saveEditTask}>
            <Field label="Title *"><input className="input" required value={editTask.title || ''} onChange={e => setEditTask({ ...editTask, title: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Status">
                <select className="input" value={editTask.status || 'open'} onChange={e => setEditTask({ ...editTask, status: e.target.value })}>
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </Field>
              <Field label="Priority">
                <select className="input" value={editTask.priority || 'medium'} onChange={e => setEditTask({ ...editTask, priority: e.target.value })}>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
              </Field>
            </div>
            <Field label="Due date"><input className="input" type="date" value={String(editTask.due_at || editTask.due_date || '').slice(0, 10)} onChange={e => setEditTask({ ...editTask, due_at: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setEditTask(null)} label="Save task" />
          </form>
        </Modal>
      )}

      {showMeeting && (
        <Modal title="Log call / meeting" onClose={() => setShowMeeting(false)} width={560}>
          <form onSubmit={addMeeting}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Type">
                <select className="input" value={mForm.type} onChange={e => setMForm({ ...mForm, type: e.target.value })}>
                  <option value="call">Call</option>
                  <option value="meeting">Meeting</option>
                  <option value="visit">Visit</option>
                  <option value="message">Message</option>
                </select>
              </Field>
              <Field label="Status">
                <select className="input" value={mForm.status} onChange={e => setMForm({ ...mForm, status: e.target.value })}>
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done</option>
                </select>
              </Field>
            </div>
            <Field label="Subject *"><input className="input" required value={mForm.subject} onChange={e => setMForm({ ...mForm, subject: e.target.value })} /></Field>
            <Field label="When"><input className="input" type="datetime-local" value={mForm.scheduled_at} onChange={e => setMForm({ ...mForm, scheduled_at: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="input" rows={2} value={mForm.description} onChange={e => setMForm({ ...mForm, description: e.target.value })} /></Field>
            <Field label="Outcome"><input className="input" value={mForm.outcome} onChange={e => setMForm({ ...mForm, outcome: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setShowMeeting(false)} label="Save" />
          </form>
        </Modal>
      )}

      {editMeeting && (
        <Modal title="Edit call / meeting" onClose={() => setEditMeeting(null)} width={560}>
          <form onSubmit={saveEditMeeting}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Type">
                <select className="input" value={editMeeting.type || 'call'} onChange={e => setEditMeeting({ ...editMeeting, type: e.target.value })}>
                  <option value="call">Call</option>
                  <option value="meeting">Meeting</option>
                  <option value="visit">Visit</option>
                  <option value="message">Message</option>
                </select>
              </Field>
              <Field label="Status">
                <select className="input" value={editMeeting.status || 'open'} onChange={e => setEditMeeting({ ...editMeeting, status: e.target.value })}>
                  <option value="open">Open</option>
                  <option value="in_progress">In progress</option>
                  <option value="done">Done</option>
                </select>
              </Field>
            </div>
            <Field label="Subject *"><input className="input" required value={editMeeting.subject || ''} onChange={e => setEditMeeting({ ...editMeeting, subject: e.target.value })} /></Field>
            <Field label="When"><input className="input" type="datetime-local" value={String(editMeeting.scheduled_at || '').slice(0, 16)} onChange={e => setEditMeeting({ ...editMeeting, scheduled_at: e.target.value })} /></Field>
            <Field label="Outcome"><input className="input" value={editMeeting.outcome || ''} onChange={e => setEditMeeting({ ...editMeeting, outcome: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setEditMeeting(null)} label="Save" />
          </form>
        </Modal>
      )}

      {showOpp && (
        <Modal title="New opportunity" onClose={() => setShowOpp(false)} width={720}>
          <form onSubmit={addOpp}>
            <OpportunityCreateFields form={oForm} setForm={setOForm} contacts={contacts || []} />
            <Actions saving={saving} onCancel={() => setShowOpp(false)} label="Create opportunity" />
          </form>
        </Modal>
      )}

      {showEdit && (
        <Modal title="Edit company" onClose={() => setShowEdit(false)} width={720}>
          <form onSubmit={saveCompany}>
            <Field label="Name *"><input className="input" required value={eForm.name || ''} onChange={e => setEForm({ ...eForm, name: e.target.value })} /></Field>
            <Field label="Legal name"><input className="input" value={eForm.legal_name || ''} onChange={e => setEForm({ ...eForm, legal_name: e.target.value })} /></Field>
            <Field label="Short name"><input className="input" value={eForm.short_name || ''} onChange={e => setEForm({ ...eForm, short_name: e.target.value })} /></Field>
            <Field label="Primary address"><textarea className="input" rows={2} value={eForm.address || ''} onChange={e => setEForm({ ...eForm, address: e.target.value })} /></Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
              <Field label="City"><input className="input" value={eForm.city || ''} onChange={e => setEForm({ ...eForm, city: e.target.value })} /></Field>
              <Field label="Pincode"><input className="input" value={eForm.pincode || ''} onChange={e => setEForm({ ...eForm, pincode: e.target.value })} /></Field>
              <Field label="Country"><input className="input" value={eForm.country || ''} onChange={e => setEForm({ ...eForm, country: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="HQ"><input className="input" value={eForm.hq || ''} onChange={e => setEForm({ ...eForm, hq: e.target.value })} /></Field>
              <Field label="Board Tele No"><input className="input" value={eForm.board_no || ''} onChange={e => setEForm({ ...eForm, board_no: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Employees"><input className="input" type="number" value={eForm.employees || ''} onChange={e => setEForm({ ...eForm, employees: e.target.value })} /></Field>
              <Field label="GST"><input className="input" value={eForm.gst || ''} onChange={e => setEForm({ ...eForm, gst: e.target.value })} /></Field>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <Field label="Website"><input className="input" value={eForm.website || ''} onChange={e => setEForm({ ...eForm, website: e.target.value })} /></Field>
              <Field label="Email"><input className="input" type="email" value={eForm.email || ''} onChange={e => setEForm({ ...eForm, email: e.target.value })} /></Field>
            </div>
            <Field label="Industry"><input className="input" value={eForm.industry || ''} onChange={e => setEForm({ ...eForm, industry: e.target.value })} /></Field>
            <Field label="Notes"><textarea className="input" rows={2} value={eForm.notes || ''} onChange={e => setEForm({ ...eForm, notes: e.target.value })} /></Field>
            <div style={{ marginTop: 12, padding: 12, border: '1px solid #e2e8f0', borderRadius: 8 }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Additional locations</div>
              {(eForm.locations || []).map((loc, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 6, marginBottom: 10, paddingBottom: 8, borderBottom: '1px solid #f1f5f9' }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8 }}>
                    <input className="input" placeholder="Label" value={loc.label || ''} onChange={e => { const locations = [...(eForm.locations || [])]; locations[i] = { ...locations[i], label: e.target.value }; setEForm({ ...eForm, locations }) }} />
                    <input className="input" placeholder="City" value={loc.city || ''} onChange={e => { const locations = [...(eForm.locations || [])]; locations[i] = { ...locations[i], city: e.target.value }; setEForm({ ...eForm, locations }) }} />
                    <input className="input" placeholder="Pincode" value={loc.pincode || ''} onChange={e => { const locations = [...(eForm.locations || [])]; locations[i] = { ...locations[i], pincode: e.target.value }; setEForm({ ...eForm, locations }) }} />
                    <button type="button" className="btn" onClick={() => setEForm({ ...eForm, locations: (eForm.locations || []).filter((_, j) => j !== i) })}>×</button>
                  </div>
                  <textarea className="input" rows={2} placeholder="Address" value={loc.address || ''} onChange={e => { const locations = [...(eForm.locations || [])]; locations[i] = { ...locations[i], address: e.target.value }; setEForm({ ...eForm, locations }) }} />
                </div>
              ))}
              <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => setEForm({ ...eForm, locations: [...(eForm.locations || []), { label: '', address: '', city: '', pincode: '' }] })}>+ Location</button>
            </div>
            <Actions saving={saving} onCancel={() => setShowEdit(false)} label="Save company" />
          </form>
        </Modal>
      )}

      {showNotQualified && (
        <Modal title="Not Qualified — reason" onClose={() => { setShowNotQualified(false); setNqReason('') }} width={420}>
          <form onSubmit={saveNotQualified}>
            <Field label="Reason *">
              <select className="input" required value={nqReason} onChange={e => setNqReason(e.target.value)}>
                <option value="">Select…</option>
                {NOT_QUALIFIED_REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
            </Field>
            <Actions saving={false} onCancel={() => { setShowNotQualified(false); setNqReason('') }} label="Confirm" />
          </form>
        </Modal>
      )}

      {showTransfer && (
        <Modal title="Transfer Account Owner" onClose={() => setShowTransfer(false)} width={480}>
          <form onSubmit={confirmTransfer}>
            <p style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
              Current owner: <strong>{ownerProfile?.full_name || ownerProfile?.email || '—'}</strong>
            </p>
            <Field label="New Account Owner *">
              <select className="input" required value={transferTo} onChange={e => setTransferTo(e.target.value)}>
                <option value="">Select…</option>
                {(teamProfiles || []).filter(p => p.id !== company?.owner_id).map(p => (
                  <option key={p.id} value={p.id}>{p.full_name || p.email}</option>
                ))}
              </select>
            </Field>
            <Field label="Purpose of transfer *">
              <textarea className="input" rows={2} required value={transferReason} onChange={e => setTransferReason(e.target.value)} />
            </Field>
            <Actions saving={transferBusy} onCancel={() => setShowTransfer(false)} label="Confirm transfer" />
          </form>
        </Modal>
      )}
    </>
  )
}
