import { useState } from 'react'
import { supabase } from '../supabase'

const FIELDS = [
  ['legal_name', 'Legal name'],
  ['address', 'Address'],
  ['city', 'City'],
  ['pincode', 'Pincode'],
  ['country', 'Country'],
  ['hq', 'HQ'],
  ['board_no', 'Board Tele No'],
  ['employees', 'Employees'],
  ['gst', 'GST'],
  ['website', 'Website'],
  ['email', 'Email'],
  ['industry', 'Industry'],
  ['notes', 'Notes'],
]

const ROLES = ['Procurement', 'IT', 'Sourcing', 'HR']

function extractFromText(raw) {
  const text = String(raw || '')
  const emails = [...new Set((text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map(e => e.toLowerCase()))]
  const phones = [...new Set((text.match(/(?:\+91[\s-]?)?[6-9]\d{9}|\b0\d{2,4}[\s-]?\d{6,8}\b/g) || []))]
  const gst = (text.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z\d]Z[A-Z\d]\b/) || [])[0] || ''
  const cin = (text.match(/\b[UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}\b/) || [])[0] || ''
  const contacts = []
  const lines = text.split(/\n+/)
  for (const line of lines) {
    const role = ROLES.find(r => new RegExp(r, 'i').test(line) || (r === 'IT' && /\bIT\b|information technology|cio\b/i.test(line)) || (r === 'HR' && /human resource/i.test(line)) || (r === 'Procurement' && /purchase|procurement|buyer/i.test(line)) || (r === 'Sourcing' && /sourcing|vendor/i.test(line)))
    if (!role) continue
    const email = (line.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0] || ''
    const phone = (line.match(/(?:\+91[\s-]?)?[6-9]\d{9}/) || [])[0] || ''
    const name = line.replace(email, '').replace(phone, '').replace(/procurement|purchase|sourcing|human resources|hr\b|it\b|cio/gi, '').replace(/[|•·\-–—]+/g, ' ').trim().slice(0, 80)
    if (name || email) contacts.push({ full_name: name || role + ' contact', job_title: role, role, email, phone, source: 'paste' })
  }
  return { emails, phones, gst, cin, contacts }
}

export default function ResearchDraft({ company, onSaved }) {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [paste, setPaste] = useState('')
  const [draft, setDraft] = useState(company?.metadata?.research_draft || null)
  const [picked, setPicked] = useState({})
  const [pickedContacts, setPickedContacts] = useState({})

  function propose(extracted, source) {
    const current = company || {}
    const fields = {}
    const map = {
      legal_name: extracted.title || '',
      email: extracted.emails?.[0] || '',
      board_no: extracted.phones?.[0] || '',
      gst: extracted.gst || '',
      notes: extracted.description || extracted.snippet || '',
      website: extracted.url || current.website || '',
    }
    for (const [key] of FIELDS) {
      const suggested = map[key] || ''
      if (!suggested) continue
      fields[key] = { current: current[key] || '', suggested, source }
    }
    const contacts = (extracted.contacts || []).slice(0, 12)
    const next = { ran_at: new Date().toISOString(), source, fields, contacts }
    setDraft(next)
    const p = {}
    Object.keys(fields).forEach(k => { p[k] = true })
    setPicked(p)
    const pc = {}
    contacts.forEach((_, i) => { pc[i] = true })
    setPickedContacts(pc)
  }

  async function runWebsite() {
    const url = (company?.website || '').trim()
    if (!url) { setMsg('No website on this company. Paste a page instead.'); return }
    setBusy(true)
    setMsg('')
    try {
      const r = await fetch('/api/research', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: url.startsWith('http') ? url : 'https://' + url }) })
      const data = await r.json()
      if (!data.ok) { setMsg(data.error || 'Could not read the site'); setBusy(false); return }
      propose(data, 'website')
      setMsg('Draft ready from website. Review, then Save selected.')
    } catch (e) {
      setMsg(e.message || 'Research failed')
    } finally {
      setBusy(false)
    }
  }

  function runPaste() {
    if (!paste.trim()) { setMsg('Paste text from Zaubacorp, LinkedIn or any page first.'); return }
    const ex = extractFromText(paste)
    propose({ ...ex, description: paste.slice(0, 600), contacts: ex.contacts }, 'paste')
    setMsg('Draft ready from pasted text. Review, then Save selected.')
  }

  async function saveSelected() {
    if (!draft) return
    setBusy(true)
    setMsg('')
    try {
      const updates = {}
      const COL = { employees: 'employee_count', gst: 'gst_no', hq: 'hq_location' }
      for (const [key] of FIELDS) {
        if (!picked[key] || !draft.fields?.[key]?.suggested) continue
        const col = COL[key] || key
        let val = draft.fields[key].suggested
        if (col === 'employee_count') {
          const n = Number(val)
          val = Number.isNaN(n) ? null : n
        }
        updates[col] = val
      }
      const meta = { ...(company.metadata || {}), research_draft: { ...draft, saved_at: new Date().toISOString() } }
      const { error } = await supabase.from('companies').update({ ...updates, metadata: meta }).eq('id', company.id)
      if (error) throw error
      const toAdd = (draft.contacts || []).filter((_, i) => pickedContacts[i])
      for (const c of toAdd) {
        if (!c.full_name) continue
        await supabase.from('contacts').insert({
          company_id: company.id,
          full_name: c.full_name,
          job_title: c.job_title || c.role || '',
          role: c.role || '',
          email: c.email || null,
          phone: c.phone || null,
          contact_status: 'active',
          metadata: { research_draft: true, source: c.source || draft.source },
        })
      }
      setMsg('Saved. Accepted fields updated. Accepted contacts added as draft contacts.')
      if (onSaved) onSaved()
    } catch (e) {
      setMsg(e.message || 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card" style={{ padding: 14 }}>
      <div style={{ fontWeight: 800, marginBottom: 6 }}>Research draft</div>
      <div style={{ fontSize: 12, color: '#64748b', marginBottom: 12 }}>
        Suggests updates for the company form and draft contacts (Procurement, IT, Sourcing, HR). Nothing is saved until you accept. LinkedIn and Zaubacorp block bots — open them in your browser and paste the text.
      </div>
      {msg && <div className="notice" style={{ marginBottom: 10 }}>{msg}</div>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <button type="button" className="btn primary" disabled={busy} onClick={runWebsite}>{busy ? 'Working…' : 'Research website'}</button>
      </div>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', marginBottom: 4 }}>Paste from Zaubacorp, LinkedIn or any page</div>
        <textarea className="input" rows={5} value={paste} onChange={e => setPaste(e.target.value)} placeholder="Paste the company or people text here" />
        <button type="button" className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={runPaste}>Build draft from paste</button>
      </div>
      {draft && (
        <div>
          <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>Suggested fields — tick what to keep</div>
          <div className="table-wrap">
            <table className="table" style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th style={{ width: 40 }}></th>
                  <th>Field</th>
                  <th>Current</th>
                  <th>Suggested</th>
                </tr>
              </thead>
              <tbody>
                {FIELDS.map(([key, label]) => {
                  const f = draft.fields?.[key]
                  if (!f) return null
                  return (
                    <tr key={key}>
                      <td><input type="checkbox" checked={!!picked[key]} onChange={e => setPicked(p => ({ ...p, [key]: e.target.checked }))} /></td>
                      <td style={{ fontWeight: 600 }}>{label}</td>
                      <td style={{ color: '#64748b' }}>{f.current || '—'}</td>
                      <td>{f.suggested}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div style={{ fontWeight: 700, fontSize: 13, margin: '14px 0 8px' }}>Suggested contacts — saved as draft contacts</div>
          {(draft.contacts || []).length === 0 ? (
            <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 10 }}>No named contacts found. Paste a team or LinkedIn section that mentions Procurement, IT, Sourcing or HR.</div>
          ) : (
            <div className="table-wrap" style={{ marginBottom: 10 }}>
              <table className="table">
                <thead><tr><th></th><th>Name</th><th>Role</th><th>Email</th><th>Phone</th></tr></thead>
                <tbody>
                  {draft.contacts.map((c, i) => (
                    <tr key={i}>
                      <td><input type="checkbox" checked={!!pickedContacts[i]} onChange={e => setPickedContacts(p => ({ ...p, [i]: e.target.checked }))} /></td>
                      <td>{c.full_name}</td>
                      <td>{c.role || c.job_title}</td>
                      <td>{c.email || '—'}</td>
                      <td>{c.phone || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button type="button" className="btn success" disabled={busy} onClick={saveSelected}>Save selected</button>
        </div>
      )}
    </div>
  )
}
