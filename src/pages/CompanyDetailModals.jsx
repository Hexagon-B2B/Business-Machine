import { Field, Modal, Actions, CompanySearchSelect } from '../ui'

export default function CompanyDetailModals({
  cForm, setCForm, dupHints, setDupHints, checkDup, editingContactId, showContact, setShowContact, saveContact,
  saving, showTask, setShowTask, tForm, setTForm, saveTask, showMeeting, setShowMeeting, mForm, setMForm, saveMeeting,
  showOpp, setShowOpp, oForm, setOForm, saveOpp, contacts, moveContact, setMoveContact, moveForm, setMoveForm, saveMove,
  isLeft, leftReason, showTransfer, setShowTransfer, transferForm, setTransferForm, saveTransfer, teamProfiles, ownerProfile,
}) {
  return (
    <>
      {showContact && (
        <Modal title={editingContactId ? 'Edit contact' : 'Add contact'} onClose={() => setShowContact(false)} width={520}>
          <form onSubmit={saveContact}>
            <Field label="Full name *"><input className="input" required value={cForm.full_name} onChange={e => setCForm({ ...cForm, full_name: e.target.value })} /></Field>
            <Field label="Salutation">
              <select className="input" value={cForm.salutation || ''} onChange={e => setCForm({ ...cForm, salutation: e.target.value })}>
                <option value="">— None —</option>
                <option value="Mr.">Mr.</option>
                <option value="Ms.">Ms.</option>
                <option value="Mrs.">Mrs.</option>
                <option value="Dr.">Dr.</option>
              </select>
            </Field>
            <Field label="Job title"><input className="input" value={cForm.job_title || ''} onChange={e => setCForm({ ...cForm, job_title: e.target.value })} /></Field>
            <Field label="Role"><select className="input" value={cForm.role || ''} onChange={e => setCForm({ ...cForm, role: e.target.value })}><option value="">—</option><option value="decision_maker">Decision maker</option><option value="influencer">Influencer</option><option value="user">User</option><option value="other">Other</option></select></Field>
            <Field label="Email"><input className="input" type="email" value={cForm.email || ''} onChange={e => setCForm({ ...cForm, email: e.target.value })} onBlur={() => checkDup && checkDup('email', cForm.email)} /></Field>
            {dupHints?.email && <div style={{ fontSize: 12, color: '#b45309', marginBottom: 8 }}>{dupHints.email}</div>}
            <Field label="Mobile"><input className="input" value={cForm.phone || ''} onChange={e => setCForm({ ...cForm, phone: e.target.value })} /></Field>
            <Field label="Mobile 2"><input className="input" value={cForm.phone_mobile_2 || ''} onChange={e => setCForm({ ...cForm, phone_mobile_2: e.target.value })} /></Field>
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
      {showTransfer && (
        <Modal title="Transfer ownership" onClose={() => setShowTransfer(false)} width={520}>
          <form onSubmit={saveTransfer}>
            <div style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>
              Current owner: <strong>{ownerProfile?.full_name || ownerProfile?.email || 'Unassigned'}</strong>.
            </div>
            <Field label="New owner *">
              <select className="input" required value={transferForm.new_owner_id} onChange={e => setTransferForm({ ...transferForm, new_owner_id: e.target.value })}>
                <option value="">— Select —</option>
                {(teamProfiles || []).map(p => (
                  <option key={p.id} value={p.id}>{p.full_name || p.email} ({p.role})</option>
                ))}
              </select>
            </Field>
            <Field label="Purpose *"><textarea className="input" required rows={2} value={transferForm.purpose} onChange={e => setTransferForm({ ...transferForm, purpose: e.target.value })} /></Field>
            <Actions saving={saving} onCancel={() => setShowTransfer(false)} label="Transfer" />
          </form>
        </Modal>
      )}
    </>
  )
}
