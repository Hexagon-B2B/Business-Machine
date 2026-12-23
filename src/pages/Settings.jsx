import { useState, useEffect } from 'react'
import { loadVendors as loadVendorsShared, saveVendor as saveVendorShared, deleteVendor as deleteVendorShared } from '../lib/vendors'
import { supabase } from '../supabase'
import { PageHead, Field, Modal, Actions, Badge, CompanySearchSelect } from '../ui'
import { getQuoteLogoUrl, resizeLogoFile, saveQuoteLogo, clearQuoteLogo, DEFAULT_LOGO_PATH } from '../lib/brandLogo'
import { useAuth } from '../access'
import { DEPARTMENTS } from '../constants'

const STORAGE_KEY = 'hexagon_project_links'
const VENDOR_KEY = 'hexagon_vendors'
const DEFAULT_LINKS = [
  { id: 'github', label: 'GitHub repo', url: 'https://github.com/Hexagon-B2B/Business-Machine' },
  { id: 'live', label: 'Live app', url: 'https://hexagon-b2b-os.vercel.app' },
]

function loadLinks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_LINKS.map(l => ({ ...l }))
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length) return parsed
  } catch {}
  return DEFAULT_LINKS.map(l => ({ ...l }))
}
function saveLinks(links) { localStorage.setItem(STORAGE_KEY, JSON.stringify(links)) }
function loadVendors() {
  try {
    const raw = JSON.parse(localStorage.getItem(VENDOR_KEY) || '[]')
    return Array.isArray(raw) ? raw : []
  } catch { return [] }
}
function saveVendors(list) { localStorage.setItem(VENDOR_KEY, JSON.stringify(list)) }
function roleLabel(role) {
  if (role === 'admin') return 'Admin'
  if (role === 'service') return 'Service'
  return 'Sales'
}

export default function Settings() {
  const auth = useAuth()
  const isAdmin = auth?.isAdmin
  const [links, setLinks] = useState(() => loadLinks())
  const [vendors, setVendors] = useState(() => loadVendors())
  useEffect(() => {
    let cancelled = false
    loadVendorsShared().then(rows => {
      if (!cancelled && Array.isArray(rows)) setVendors(rows)
    })
    return () => { cancelled = true }
  }, [])
  const [editingVendorId, setEditingVendorId] = useState(null)
  const [logoPreview, setLogoPreview] = useState(() => {
    try { return getQuoteLogoUrl() } catch { return DEFAULT_LOGO_PATH }
  })
  const [logoBusy, setLogoBusy] = useState(false)
  const [vForm, setVForm] = useState({ name: '', legal_name: '', location: '', brands: '' })
  const [label, setLabel] = useState('')
  const [url, setUrl] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [team, setTeam] = useState([])
  const [teamLoading, setTeamLoading] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [saving, setSaving] = useState(false)
  const [form, setForm] = useState({ full_name: '', email: '', password: '', role: 'sales' })
  const [assignUser, setAssignUser] = useState(null)
  const [assignIds, setAssignIds] = useState([])
  const [pickCompany, setPickCompany] = useState('')
  const [assignBusy, setAssignBusy] = useState(false)

  useEffect(() => { setLinks(loadLinks()) }, [])
  useEffect(() => { if (isAdmin) loadTeam() }, [isAdmin])

  function flash(m) { setMsg(m); setErr(''); setTimeout(() => setMsg(''), 3500) }
  function flashErr(m) { setErr(m); setMsg('') }

  async function loadTeam() {
    setTeamLoading(true)
    const { data, error } = await supabase.from('profiles').select('id, email, full_name, role, active, created_at').order('created_at', { ascending: true })
    if (error) { flashErr('Team list needs SQL 014. Run sql/014_profiles_assignments.sql in Supabase. (' + error.message + ')'); setTeam([]) }
    else setTeam(data || [])
    setTeamLoading(false)
  }

  function addLink(e) {
    e.preventDefault()
    const l = label.trim(); let u = url.trim()
    if (!l || !u) { flash('Label and URL are required.'); return }
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u
    const next = [...links, { id: 'custom_' + Date.now(), label: l, url: u }]
    setLinks(next); saveLinks(next); setLabel(''); setUrl(''); flash('Link added.')
  }
  function removeLink(id) {
    const next = links.filter(x => x.id !== id); setLinks(next); saveLinks(next); flash('Link removed.')
  }
  function resetDefaults() {
    const next = DEFAULT_LINKS.map(l => ({ ...l })); setLinks(next); saveLinks(next); flash('Reset to defaults.')
  }

  async function createTeamUser(e) {
    e.preventDefault()
    const email = form.email.trim().toLowerCase()
    const password = form.password
    const full_name = form.full_name.trim()
    const role = form.role === 'service' ? 'service' : 'sales'
    if (!email || !password) { flashErr('Email and temporary password are required.'); return }
    if (password.length < 8) { flashErr('Password must be at least 8 characters.'); return }
    setSaving(true); setErr('')
    let created = null
    try {
      const session = (await supabase.auth.getSession()).data.session
      const res = await fetch('/api/create-team-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: session?.access_token ? `Bearer ${session.access_token}` : '' },
        body: JSON.stringify({ email, password, full_name, role }),
      })
      const body = await res.json().catch(() => ({}))
      if (res.ok && body.userId) created = body
      else if (res.status !== 404 && res.status !== 501) { setSaving(false); flashErr(body.error || 'Could not create user via API.'); return }
    } catch {}
    if (!created) {
      const { data: signData, error: signErr } = await supabase.auth.signUp({ email, password, options: { data: { full_name, role } } })
      if (signErr) { setSaving(false); flashErr(signErr.message); return }
      const newId = signData?.user?.id
      if (!newId) { setSaving(false); flashErr('User may need email confirmation. Configure /api/create-team-user or disable email confirm in Supabase.'); return }
      const { error: pErr } = await supabase.from('profiles').upsert({ id: newId, email, full_name: full_name || email.split('@')[0], role, active: true, updated_at: new Date().toISOString() })
      if (pErr) { setSaving(false); flashErr('Auth user created but profile failed: ' + pErr.message + ' — run SQL 014.'); return }
      await supabase.auth.signOut()
      setSaving(false); setShowCreate(false); setForm({ full_name: '', email: '', password: '', role: 'sales' })
      flashErr('Account created. Sign in again as Admin, then assign companies.')
      return
    }
    setSaving(false); setShowCreate(false); setForm({ full_name: '', email: '', password: '', role: 'sales' })
    flash('Account created for ' + email + '. Assign companies next.'); await loadTeam()
  }

  async function openAssign(user) {
    setAssignUser(user); setPickCompany('')
    const { data } = await supabase.from('company_assignments').select('company_id, companies(name)').eq('user_id', user.id)
    setAssignIds((data || []).map(r => ({ id: r.company_id, name: r.companies?.name || r.company_id })))
  }
  async function addAssignment() {
    if (!assignUser || !pickCompany) return
    if (assignIds.some(a => a.id === pickCompany)) { flash('Already assigned.'); return }
    setAssignBusy(true)
    const { error } = await supabase.from('company_assignments').insert({ user_id: assignUser.id, company_id: pickCompany, assigned_by: auth?.profile?.id || null })
    setAssignBusy(false)
    if (error) { flashErr(error.message); return }
    setPickCompany(''); await openAssign(assignUser); flash('Company assigned.')
  }
  async function removeAssignment(companyId) {
    if (!assignUser) return
    setAssignBusy(true)
    const { error } = await supabase.from('company_assignments').delete().eq('user_id', assignUser.id).eq('company_id', companyId)
    setAssignBusy(false)
    if (error) { flashErr(error.message); return }
    await openAssign(assignUser)
  }
  async function setActive(user, active) {
    const { error } = await supabase.from('profiles').update({ active, updated_at: new Date().toISOString() }).eq('id', user.id)
    if (error) flashErr(error.message)
    else { flash(active ? 'User activated.' : 'User deactivated.'); loadTeam() }
  }

  return (
    <div style={{ padding: 28 }}>
      <PageHead eyebrow="Workspace" title="Settings" subtitle="Logo, vendors, project links, team accounts, and company access. Team management is Admin only." />
      {msg && <div className="notice" style={{ marginBottom: 12, background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}>{msg}</div>}
      {err && <div className="notice" style={{ marginBottom: 12, background: '#fef2f2', borderColor: '#fecaca', color: '#991b1b' }}>{err}</div>}

      <div className="card" style={{ marginBottom: 16, padding: 16 }}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>Departments</div>
        <p style={{ fontSize: 13, color: '#64748b', marginBottom: 10 }}>Live departments have screens. Service is reserved — the role exists, the ticket page does not, until that process is agreed.</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {DEPARTMENTS.map(d => (
            <div key={d.id} style={{ flex: '1 1 200px', padding: '8px 10px', borderRadius: 10, border: '1px solid ' + (d.status === 'live' ? '#bbf7d0' : '#e2e8f0'), background: d.status === 'live' ? '#f0fdf4' : '#f8fafc' }}>
              <div style={{ fontWeight: 800, fontSize: 13 }}>{d.label} <span style={{ fontWeight: 700, fontSize: 10, color: d.status === 'live' ? '#047857' : '#64748b' }}>{d.status}</span></div>
              <div style={{ fontSize: 12, color: '#475569', marginTop: 2 }}>{d.owns}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20, padding: 18 }}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>Quotation logo</div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
          Upload any size image (PNG, JPG, WebP). The app resizes it for PDF quotations and print. Leave empty to use the default Hexagon logo.
        </div>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ width: 200, height: 100, border: '1px solid #e2e8f0', borderRadius: 10, background: '#f8fafc', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
            {logoPreview ? (
              <img src={logoPreview} alt="Quote logo preview" style={{ maxWidth: '100%', maxHeight: 90, objectFit: 'contain' }} />
            ) : (
              <span style={{ fontSize: 12, color: '#94a3b8' }}>No logo</span>
            )}
          </div>
          <div style={{ flex: 1, minWidth: 220 }}>
            <input
              type="file"
              accept="image/*"
              disabled={logoBusy}
              onChange={async (e) => {
                const file = e.target.files && e.target.files[0]
                e.target.value = ''
                if (!file) return
                setLogoBusy(true); setErr('')
                try {
                  const dataUrl = await resizeLogoFile(file)
                  saveQuoteLogo(dataUrl)
                  setLogoPreview(dataUrl)
                  setMsg('Logo saved for quotations on this browser.')
                } catch (ex) {
                  setErr(ex.message || 'Could not process logo')
                }
                setLogoBusy(false)
              }}
            />
            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn" disabled={logoBusy} onClick={() => {
                clearQuoteLogo()
                setLogoPreview(DEFAULT_LOGO_PATH)
                setMsg('Reverted to default logo.')
              }}>Use default logo</button>
            </div>
            <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 8 }}>
              Stored in this browser. For a permanent change on all devices, replace <code>public/quote-logo.jpg</code> in the repo.
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20, padding: 18 }}>
        <div style={{ fontWeight: 800, fontSize: 15, marginBottom: 4 }}>Vendor registration</div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
          Short name, legal name, location and brands. Shared across devices (run sql/018_vendors.sql once). Available in the quotation editor Vendor field.
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Short name *</div>
            <input className="input" value={vForm.name} onChange={e => setVForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Redington" />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Legal name</div>
            <input className="input" value={vForm.legal_name} onChange={e => setVForm(f => ({ ...f, legal_name: e.target.value }))} />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Location</div>
            <input className="input" value={vForm.location} onChange={e => setVForm(f => ({ ...f, location: e.target.value }))} placeholder="City / hub" />
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', marginBottom: 4 }}>Brands</div>
            <input className="input" value={vForm.brands} onChange={e => setVForm(f => ({ ...f, brands: e.target.value }))} placeholder="HP, Dell, …" />
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <button type="button" className="btn primary" onClick={async () => {
            if (!(vForm.name || '').trim()) { setErr('Vendor short name is required.'); return }
            const payload = {
              name: vForm.name.trim(),
              legal_name: (vForm.legal_name || '').trim(),
              location: (vForm.location || '').trim(),
              brands: (vForm.brands || '').trim(),
            }
            const next = await saveVendorShared(payload, editingVendorId || undefined)
            setVendors(next)
            saveVendors(next)
            setEditingVendorId(null)
            setMsg(editingVendorId ? 'Vendor updated.' : 'Vendor saved.')
            setErr('')
            setVForm({ name: '', legal_name: '', location: '', brands: '' })
          }}>{editingVendorId ? 'Save changes' : 'Add vendor'}</button>
          {editingVendorId && (
            <button type="button" className="btn" onClick={() => {
              setEditingVendorId(null)
              setVForm({ name: '', legal_name: '', location: '', brands: '' })
            }}>Cancel edit</button>
          )}
        </div>
        {vendors.length === 0 ? (
          <div style={{ fontSize: 13, color: '#94a3b8' }}>No vendors yet.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left', padding: 6, borderBottom: '1px solid #e2e8f0' }}>Short</th>
                <th style={{ textAlign: 'left', padding: 6, borderBottom: '1px solid #e2e8f0' }}>Legal</th>
                <th style={{ textAlign: 'left', padding: 6, borderBottom: '1px solid #e2e8f0' }}>Location</th>
                <th style={{ textAlign: 'left', padding: 6, borderBottom: '1px solid #e2e8f0' }}>Brands</th>
                <th style={{ width: 140 }} />
              </tr>
            </thead>
            <tbody>
              {vendors.map(v => (
                <tr key={v.id}>
                  <td style={{ padding: 6, borderBottom: '1px solid #f1f5f9', fontWeight: 600 }}>{v.name}</td>
                  <td style={{ padding: 6, borderBottom: '1px solid #f1f5f9' }}>{v.legal_name || '—'}</td>
                  <td style={{ padding: 6, borderBottom: '1px solid #f1f5f9' }}>{v.location || '—'}</td>
                  <td style={{ padding: 6, borderBottom: '1px solid #f1f5f9' }}>{v.brands || '—'}</td>
                  <td style={{ padding: 6, borderBottom: '1px solid #f1f5f9', whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn" style={{ fontSize: 11, marginRight: 4 }} onClick={() => {
                      setEditingVendorId(v.id)
                      setVForm({
                        name: v.name || '',
                        legal_name: v.legal_name || '',
                        location: v.location || '',
                        brands: v.brands || '',
                      })
                      setMsg('Editing vendor — update fields above and click Save changes.')
                    }}>Edit</button>
                    <button type="button" className="btn" style={{ fontSize: 11 }} onClick={async () => {
                      if (editingVendorId === v.id) { setEditingVendorId(null); setVForm({ name: '', legal_name: '', location: '', brands: '' }) }
                      const next = await deleteVendorShared(v.id)
                      setVendors(next)
                      saveVendors(next)
                    }}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {isAdmin && (
        <div className="card" style={{ marginBottom: 16, maxWidth: 720 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 8 }}>
            <div>
              <h2 style={{ fontSize: 15, marginBottom: 4 }}>Team accounts</h2>
              <p style={{ fontSize: 13, color: '#64748b', margin: 0 }}>Admin sees all companies. Sales and Service only see companies you assign.</p>
            </div>
            <button type="button" className="btn primary" onClick={() => setShowCreate(true)}>+ Create account</button>
          </div>
          {teamLoading ? <div className="loading" style={{ padding: 20 }}>Loading team…</div>
            : team.length === 0 ? <div className="empty" style={{ padding: 16 }}>No profiles yet. Run sql/014_profiles_assignments.sql in Supabase, then refresh.</div>
            : (
              <table className="table" style={{ minWidth: 0 }}>
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead>
                <tbody>
                  {team.map(u => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 600 }}>{u.full_name || '—'}</td>
                      <td>{u.email}</td>
                      <td><Badge tone={u.role === 'admin' ? 'blue' : u.role === 'service' ? 'yellow' : 'green'}>{roleLabel(u.role)}</Badge></td>
                      <td>{u.active === false ? <Badge tone="gray">Inactive</Badge> : <Badge tone="green">Active</Badge>}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {u.role !== 'admin' && (
                          <>
                            <button type="button" className="btn" style={{ fontSize: 11, marginRight: 4 }} onClick={() => openAssign(u)}>Assign companies</button>
                            <button type="button" className="btn" style={{ fontSize: 11 }} onClick={() => setActive(u, u.active === false)}>{u.active === false ? 'Activate' : 'Deactivate'}</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          <p style={{ fontSize: 12, color: '#64748b', marginTop: 12 }}>Optional: set SUPABASE_SERVICE_ROLE_KEY on Vercel for /api/create-team-user.</p>
        </div>
      )}

      {!isAdmin && (
        <div className="card" style={{ marginBottom: 16, maxWidth: 640 }}>
          <h2 style={{ fontSize: 15, marginBottom: 8 }}>Your access</h2>
          <p style={{ fontSize: 13, color: '#64748b' }}>Company access is controlled by Admin. Contact your Admin to be assigned companies.</p>
        </div>
      )}

      <div className="card" style={{ marginBottom: 16, maxWidth: 720 }}>
        <h2 style={{ fontSize: 15, marginBottom: 4 }}>Project links</h2>
        <p style={{ fontSize: 13, color: '#64748b', marginBottom: 12 }}>Shortcuts stored in this browser. Open, edit the label or URL, or remove.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
          {links.map(l => (
            <div key={l.id} style={{ display: 'grid', gridTemplateColumns: '140px 1fr auto auto', gap: 8, alignItems: 'center', padding: '8px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 10 }}>
              <input className="input" style={{ minHeight: 36, fontWeight: 600 }} value={l.label} onChange={e => {
                const next = links.map(x => x.id === l.id ? { ...x, label: e.target.value } : x)
                setLinks(next); saveLinks(next)
              }} />
              <input className="input" style={{ minHeight: 36, fontSize: 13 }} value={l.url} onChange={e => {
                const next = links.map(x => x.id === l.id ? { ...x, url: e.target.value } : x)
                setLinks(next); saveLinks(next)
              }} />
              <a className="btn" href={l.url} target="_blank" rel="noreferrer" style={{ minHeight: 36, fontSize: 12 }}>Open</a>
              <button type="button" className="btn" style={{ minHeight: 36, fontSize: 12 }} onClick={() => removeLink(l.id)}>Remove</button>
            </div>
          ))}
          {!links.length && <div style={{ fontSize: 13, color: '#94a3b8' }}>No links yet.</div>}
        </div>
        <form onSubmit={addLink} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: 1, minWidth: 120 }}>
            <label className="label">Label</label>
            <input className="input" value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Grok" />
          </div>
          <div style={{ flex: 2, minWidth: 180 }}>
            <label className="label">URL</label>
            <input className="input" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" />
          </div>
          <button type="submit" className="btn primary">Add link</button>
          <button type="button" className="btn" onClick={resetDefaults}>Reset defaults</button>
        </form>
      </div>

      {showCreate && (
        <Modal title="Create team account" onClose={() => setShowCreate(false)} width={480}>
          <form onSubmit={createTeamUser}>
            <Field label="Full name"><input className="input" value={form.full_name} onChange={e => setForm(f => ({ ...f, full_name: e.target.value }))} /></Field>
            <Field label="Email *"><input className="input" type="email" required value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></Field>
            <Field label="Temporary password *"><input className="input" type="password" required value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} /></Field>
            <Field label="Role">
              <select className="input" value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))}>
                <option value="sales">Sales</option>
                <option value="service">Service</option>
              </select>
            </Field>
            <Actions saving={saving} onCancel={() => setShowCreate(false)} label="Create account" />
          </form>
        </Modal>
      )}

      {assignUser && (
        <Modal title={`Assign companies — ${assignUser.full_name || assignUser.email}`} onClose={() => setAssignUser(null)} width={520}>
          <div style={{ marginBottom: 12 }}>
            <CompanySearchSelect value={pickCompany} onChange={setPickCompany} placeholder="Search company to assign…" />
            <button type="button" className="btn primary" style={{ marginTop: 8 }} disabled={assignBusy || !pickCompany} onClick={addAssignment}>Assign</button>
          </div>
          {assignIds.length === 0 ? <div className="empty" style={{ padding: 12 }}>No companies assigned yet.</div> : (
            <ul style={{ listStyle: 'none', padding: 0 }}>
              {assignIds.map(a => (
                <li key={a.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid #f1f5f9' }}>
                  <span>{a.name}</span>
                  <button type="button" className="btn" style={{ fontSize: 11 }} disabled={assignBusy} onClick={() => removeAssignment(a.id)}>Remove</button>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </div>
  )
}
