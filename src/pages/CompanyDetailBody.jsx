import CompanyQuotedItems from '../components/CompanyQuotedItems'
import ResearchDraft from '../components/ResearchDraft'
import { OpportunityDetail } from '../components/OpportunityShared'
import { Badge } from '../ui'
import { lifecycleLabel, isTaskOpen } from '../constants'
import { isLeft, phoneLine } from './companyDetailHelpers'

export default function CompanyDetailBody(p) {
  const {
    access, activeContacts, company, contacts,
    flash, go, id, leftContacts, mayCreate,
    meetings, opps, ownerProfile, signals,
    tab, tabs, tasks, setTab, load,
    openEdit, openTransfer, onLifecycleChange,
    setShowContact, setEditingContactId, setCForm, setDupHints, setEditContact,
    setShowTask, setTForm, setShowMeeting, setMForm,
    setShowOpp, setOForm, openMove, restoreContact,
    setEditTask, setEditMeeting, selectedOpp, setSelectedOpp,
  } = p

  if (selectedOpp) {
    return (
      <div style={{ padding: 28 }}>
        <OpportunityDetail
          opportunity={selectedOpp}
          contacts={contacts}
          onClose={() => { setSelectedOpp(null); load && load() }}
          onSaved={() => load && load()}
          goCompany={() => {}}
        />
      </div>
    )
  }

  return (
    <div style={{ padding: 28 }}>
      <button type="button" className="btn" style={{ marginBottom: 12 }} onClick={() => go('companies')}>← Companies</button>
      {flash && <div className="notice" style={{ marginBottom: 12 }}>{flash}</div>}

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{company.name}</div>
          <div style={{ fontSize: 13, color: '#64748b' }}>
            {company.legal_name || company.city || '—'}
            {ownerProfile && <span> · Owner: {ownerProfile.full_name || ownerProfile.email}</span>}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={openEdit}>Edit company</button>
          {mayCreate && <button type="button" className="btn" onClick={() => { setEditingContactId(null); setCForm({ full_name: '', salutation: '', job_title: '', role: '', email: '', phone: '', phone_mobile_2: '', phone_landline: '', phone_extension: '', promo_opt_out: false }); setDupHints({}); setShowContact(true) }}>+ Contact</button>}
          {mayCreate && <button type="button" className="btn" onClick={() => { setTForm({ title: '', description: '', priority: 'medium', due_at: '', contact_id: '' }); setShowTask(true) }}>+ Task</button>}
          {mayCreate && <button type="button" className="btn" onClick={() => { setMForm({ type: 'call', subject: '', description: '', outcome: '', next_action: '', scheduled_at: '', status: 'open', contact_id: '' }); setShowMeeting(true) }}>+ Call/Meeting</button>}
          {mayCreate && <button type="button" className="btn primary" onClick={() => { setOForm && setOForm({}); setShowOpp(true) }}>+ Opportunity</button>}
          {access?.role === 'admin' && <button type="button" className="btn" onClick={openTransfer}>Transfer owner</button>}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {tabs.map(t => (
          <button key={t.id} type="button" className={`btn ${tab === t.id ? 'primary' : ''}`} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="card" style={{ padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13 }}>Lifecycle</strong>
            <select className="input" style={{ maxWidth: 280, minHeight: 40 }} value={company.lifecycle_status || ''} onChange={e => onLifecycleChange(e.target.value)}>
              <option value="">—</option>
              {['prospect_no_contact','wishlist_1','wishlist_2','first_contact','spoc_identified','rfq_only','active','lost','not_qualified'].map(s => (
                <option key={s} value={s}>{lifecycleLabel(s)}</option>
              ))}
            </select>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            {[
              ['Short name', company.name],
              ['Legal name', company.legal_name],
              ['Industry', company.industry],
              ['City', company.city],
              ['Pincode', company.pincode],
              ['Country', company.country],
              ['HQ', company.hq_location || company.hq],
              ['Employees', company.employee_count ?? company.employees],
              ['GST', company.gst_no || company.gst],
              ['Board Tele No', company.board_no],
              ['Email', company.email],
              ['Website', company.website],
            ].map(([label, val]) => (
              <div key={label} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '8px 10px' }}>
                <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
                <div style={{ fontSize: 13, fontWeight: 600, marginTop: 2, wordBreak: 'break-word' }}>{val || '—'}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10, padding: '8px 10px' }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Primary address</div>
            <div style={{ fontSize: 13, marginTop: 2, whiteSpace: 'pre-wrap' }}>{company.address || '—'}</div>
          </div>
          {company.notes ? (
            <div style={{ marginTop: 10, background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 10, padding: '8px 10px' }}>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#92400e', textTransform: 'uppercase' }}>Notes</div>
              <div style={{ fontSize: 13, marginTop: 2, whiteSpace: 'pre-wrap' }}>{company.notes}</div>
            </div>
          ) : null}
          {Array.isArray(company.metadata?.locations) && company.metadata.locations.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#475569', marginBottom: 6 }}>Additional locations</div>
              {company.metadata.locations.map((loc, i) => (
                <div key={i} style={{ fontSize: 12, color: '#334155', padding: '4px 0', borderTop: '1px solid #f1f5f9' }}>
                  <strong>{loc.label || 'Location'}</strong>{loc.city ? ` · ${loc.city}` : ''}{loc.pincode ? ` · ${loc.pincode}` : ''}
                  {loc.address ? <div style={{ color: '#64748b' }}>{loc.address}</div> : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'contacts' && (
        <div className="card table-wrap" style={{ padding: 0, maxHeight: "calc(100vh - 240px)", overflow: "auto" }}>
          <table className="table">
            <thead><tr><th>Name</th><th>Title</th><th>Phones</th><th>Email</th><th></th></tr></thead>
            <tbody>
              {(activeContacts || contacts || []).map(ct => (
                <tr key={ct.id}>
                  <td style={{ fontWeight: 600 }}>{ct.full_name}{(ct.metadata && ct.metadata.promo_opt_out) && <span style={{ marginLeft: 6 }}><Badge tone="yellow">No promo</Badge></span>}</td>
                  <td>{ct.job_title || '—'}</td>
                  <td style={{ fontSize: 12 }}>{phoneLine(ct)}</td>
                  <td>{ct.email || '—'}</td>
                  <td>
                    <button type="button" className="btn" style={{ fontSize: 11, marginRight: 4 }} onClick={() => setEditContact({ ...ct, salutation: (ct.metadata && ct.metadata.salutation) || '', promo_opt_out: !!(ct.metadata && ct.metadata.promo_opt_out) })}>Edit</button>
                    <button type="button" className="btn" style={{ fontSize: 11 }} onClick={() => openMove(ct)}>Move</button>
                  </td>
                </tr>
              ))}
              {!(activeContacts || contacts || []).length && <tr><td colSpan={5} className="empty">No active contacts</td></tr>}
            </tbody>
          </table>
          {(leftContacts || []).length > 0 && (
            <div style={{ padding: 12 }}>
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Left</div>
              {(leftContacts || []).map(ct => (
                <div key={ct.id} style={{ display: 'flex', justifyContent: 'space-between', padding: 6 }}>
                  <span>{ct.full_name}</span>
                  <button type="button" className="btn" style={{ fontSize: 11 }} onClick={() => restoreContact(ct)}>Restore</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="card table-wrap" style={{ padding: 0, maxHeight: "calc(100vh - 240px)", overflow: "auto" }}>
          <table className="table">
            <thead><tr><th>Title</th><th>Status</th><th>Due</th><th></th></tr></thead>
            <tbody>
              {tasks.map(t => (
                <tr key={t.id}>
                  <td style={{ fontWeight: 600 }}>{t.title}</td>
                  <td><Badge>{t.status}</Badge></td>
                  <td>{t.due_date || t.due_at || '—'}</td>
                  <td><button type="button" className="btn" style={{ fontSize: 11 }} onClick={() => setEditTask({ ...t, due_at: t.due_date || t.due_at || '' })}>Edit</button></td>
                </tr>
              ))}
              {!tasks.length && <tr><td colSpan={4} className="empty">No tasks</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'meetings' && (
        <div className="card table-wrap" style={{ padding: 0, maxHeight: "calc(100vh - 240px)", overflow: "auto" }}>
          <table className="table">
            <thead><tr><th>Type</th><th>Subject</th><th>When</th><th></th></tr></thead>
            <tbody>
              {meetings.map(m => (
                <tr key={m.id}>
                  <td><Badge>{m.type}</Badge></td>
                  <td style={{ fontWeight: 600 }}>{m.subject}</td>
                  <td>{m.scheduled_at ? new Date(m.scheduled_at).toLocaleString() : '—'}</td>
                  <td><button type="button" className="btn" style={{ fontSize: 11 }} onClick={() => setEditMeeting(m)}>Edit</button></td>
                </tr>
              ))}
              {!meetings.length && <tr><td colSpan={4} className="empty">No meetings/calls</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'opps' && (
        <div className="card table-wrap" style={{ padding: 0, maxHeight: "calc(100vh - 240px)", overflow: "auto" }}>
          <table className="table">
            <thead><tr><th>Opportunity</th><th>Stage</th><th>Value</th></tr></thead>
            <tbody>
              {opps.map(o => (
                <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => setSelectedOpp(o)}>
                  <td style={{ fontWeight: 600 }}>{o.name}</td>
                  <td><Badge>{o.stage}</Badge></td>
                  <td>{o.deal_size != null ? '₹' + Number(o.deal_size).toLocaleString('en-IN') : '—'}</td>
                </tr>
              ))}
              {!opps.length && <tr><td colSpan={3} className="empty">No opportunities</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'quoted' && <CompanyQuotedItems companyId={id} opportunities={opps} onOpenOpportunity={setSelectedOpp} />}
      {tab === 'research' && (
        company ? <ResearchDraft company={company} onSaved={load} /> : <div className="empty">No company loaded.</div>
      )}
    </div>
  )
}
