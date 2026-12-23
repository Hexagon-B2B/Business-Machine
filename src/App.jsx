import { useState, useEffect } from 'react'
import { supabase } from './supabase'
import { AuthCtx, useAccessLoader } from './access'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Companies from './pages/Companies'
import CompanyDetail from './pages/CompanyDetail'
import Contacts from './pages/Contacts'
import Tasks from './pages/Tasks'
import MeetingsCalls from './pages/MeetingsCalls'
import Opportunities from './pages/Opportunities'
import Research from './pages/Research'
import PnL from './pages/PnL'
import RentalBilling from './pages/RentalBilling'
import Settings from './pages/Settings'
import Trash from './pages/Trash'
import { migrateAllQuoteNumbers } from './lib/quotations'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState('dashboard')
  const [selectedCompanyId, setSelectedCompanyId] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('hb2b_nav_collapsed') === '1')
  const [q, setQ] = useState('')
  const [hits, setHits] = useState([])
  const [access] = useAccessLoader(session)

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      setLoading(false)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => { setMenuOpen(false) }, [page, selectedCompanyId])

  useEffect(() => {
    const term = q.trim()
    if (term.length < 2) { setHits([]); return }
    let cancel = false
    const t = setTimeout(async () => {
      const { data } = await supabase.from('companies').select('id, name, city').ilike('name', '%' + term + '%').neq('state', 'deleted').limit(8)
      if (!cancel) setHits(data || [])
    }, 250)
    return () => { cancel = true; clearTimeout(t) }
  }, [q])

  useEffect(() => {
    if (!session) return
    if (localStorage.getItem('hb2b_quote_nos_migrated_v3')) return
    migrateAllQuoteNumbers().then(r => {
      if (r && (r.ok || r.updated > 0)) localStorage.setItem('hb2b_quote_nos_migrated_v3', '1')
      if (r && r.updated) console.info('Quote numbers migrated:', r.updated)
    }).catch(() => {})
  }, [session])

  if (loading || (session && access.loading)) {
    return <div className="loading">Loading Hexagon B2B...</div>
  }
  if (!session) return <Login />

  if (access.profile && access.profile.active === false) {
    return (
      <div className="empty" style={{ padding: 40 }}>
        Your account is inactive. Contact Admin.
        <div style={{ marginTop: 12 }}>
          <button type="button" className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      </div>
    )
  }

  function toggleNav() {
    setCollapsed(v => {
      localStorage.setItem('hb2b_nav_collapsed', v ? '0' : '1')
      return !v
    })
  }

  function quickAdd(target) {
    sessionStorage.setItem('hb2b_quick_add', '1')
    go(target)
  }

  const go = (p, companyId = null) => {
    setPage(p)
    setSelectedCompanyId(companyId)
    setMenuOpen(false)
  }

  const navGroups = [
    { id: 'today', label: 'Today', color: '#38bdf8', items: [['dashboard', 'Action Centre']] },
    { id: 'accounts', label: 'Accounts', color: '#34d399', items: [['companies', 'Companies'], ['contacts', 'Contacts']] },
    { id: 'work', label: 'Work', color: '#fbbf24', items: [['tasks', 'Tasks'], ['meetings', 'Meetings & Calls']] },
    { id: 'sales', label: 'Sales', color: '#a5b4fc', items: [['opportunities', 'Opportunities'], ['rental', 'Rental billing']] },
    { id: 'finance', label: 'Finance', color: '#2dd4bf', items: [['pnl', 'P&L']] },
    { id: 'research', label: 'Research', color: '#c4b5fd', items: [['research', 'Research & Signals']] },
    { id: 'admin', label: 'Admin', color: '#94a3b8', items: [['trash', 'Deleted items'], ['settings', 'Settings']] },
  ]
  const nav = navGroups.flatMap(g => g.items)
  const ICO = {
    dashboard: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    companies: 'M4 20V8l8-4 8 4v12H4z',
    contacts: 'M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm-7 8a7 7 0 0 1 14 0',
    tasks: 'M5 6h14M5 12h14M5 18h9',
    meetings: 'M5 6h14v12H5zM8 3v4M16 3v4',
    opportunities: 'M4 18l5-6 4 3 7-9',
    rental: 'M5 7h14v10H5zM8 7V5h8v2',
    pnl: 'M5 19V5M5 19h14M8 15l3-4 3 2 4-6',
    research: 'M11 11l6 6M6 11a5 5 0 1 1 5 5 5 5 0 0 1-5-5z',
    trash: 'M6 7h12M9 7V5h6v2M8 7l1 12h6l1-12',
    settings: 'M12 8a4 4 0 1 0 4 4 4 4 0 0 0-4-4z',
  }

  const roleTag = access.isAdmin ? 'Admin' : access.isService ? 'Service' : access.isSales ? 'Sales' : null

  return (
    <AuthCtx.Provider value={access}>
      <div className="app-shell">
        <div className="mobile-bar">
          <button type="button" className="menu-toggle" aria-label="Open menu" onClick={() => setMenuOpen(true)}>☰</button>
          <div className="mobile-bar-title">
            <div className="mobile-bar-eyebrow">HEXAGON B2B</div>
            <div>{nav.find(([id]) => id === page || (page === 'company' && id === 'companies'))?.[1] || 'Hexagon'}</div>
          </div>
        </div>
        {menuOpen && <div className="nav-backdrop" onClick={() => setMenuOpen(false)} />}
        <aside className={`app-nav ${menuOpen ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}>
          <div className="nav-brand">
            <div className="nav-brand-eyebrow">HEXAGON B2B</div>
            <div className="nav-brand-title">Sales & Business OS</div>
            <button type="button" className="nav-collapse" aria-label="Collapse menu" onClick={toggleNav}>{collapsed ? '›' : '‹'}</button>
            <button type="button" className="nav-close" aria-label="Close menu" onClick={() => setMenuOpen(false)}>×</button>
          </div>
          <nav className="nav-links">
            {navGroups.map(g => (
              <div key={g.id}>
                <div className="nav-group"><span className="nav-dot" style={{ background: g.color }} /><span>{g.label}</span></div>
                {g.items.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => go(id)}
                    title={label}
                    className={page === id || (page === 'company' && id === 'companies') ? 'nav-link active' : 'nav-link'}
                    style={page === id || (page === 'company' && id === 'companies') ? { boxShadow: 'inset 3px 0 0 ' + g.color } : undefined}
                  >
                    <svg className="nav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d={ICO[id] || ICO.dashboard} /></svg>
                    <span className="nav-label">{label}</span>
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="nav-footer">
            <div className="nav-email">{session.user.email}</div>
            {roleTag && <div className="nav-role" style={{ fontSize: 11, color: '#94a3b8', marginBottom: 8 }}>{roleTag}</div>}
            <button
              type="button"
              className="btn"
              style={{ width: '100%', background: '#1e293b', color: '#e2e8f0', border: 'none' }}
              onClick={() => supabase.auth.signOut()}
            >
              <span className="nav-sign-label">Sign out</span>
            </button>
          </div>
        </aside>

        <main className="app-main">
          <header className="topbar">
            <div className="topbar-search">
              <input className="input" placeholder="Search companies" value={q} onChange={e => setQ(e.target.value)} />
              {hits.length > 0 && (
                <div className="topbar-hits">
                  {hits.map(h => (
                    <button key={h.id} type="button" onClick={() => { setQ(''); setHits([]); go('company', h.id) }}>
                      <strong>{h.name}</strong>{h.city ? <span style={{ color: '#64748b' }}> · {h.city}</span> : null}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="topbar-actions">
              <button type="button" className="btn" style={{ minHeight: 36 }} onClick={() => quickAdd('companies')}>+ Company</button>
              <button type="button" className="btn" style={{ minHeight: 36 }} onClick={() => quickAdd('tasks')}>+ Task</button>
              <button type="button" className="btn" style={{ minHeight: 36 }} onClick={() => quickAdd('opportunities')}>+ Opportunity</button>
              <button type="button" className="btn" style={{ minHeight: 36 }} onClick={() => quickAdd('meetings')}>+ Call</button>
              <span style={{ fontSize: 12, color: '#64748b', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={session.user.email}>{roleTag || session.user.email}</span>
            </div>
          </header>
          {page === 'dashboard' && <Dashboard go={go} access={access} />}
          {page === 'companies' && <Companies go={go} access={access} />}
          {page === 'contacts' && <Contacts go={go} access={access} />}
          {page === 'company' && selectedCompanyId && <CompanyDetail id={selectedCompanyId} go={go} access={access} />}
          {page === 'company' && !selectedCompanyId && (
            <div className="empty" style={{ padding: 40 }}>
              No company selected.
              <div style={{ marginTop: 12 }}>
                <button type="button" className="btn" onClick={() => go('companies')}>← Companies</button>
              </div>
            </div>
          )}
          {page === 'tasks' && <Tasks go={go} access={access} />}
          {page === 'meetings' && <MeetingsCalls go={go} access={access} />}
          {page === 'opportunities' && <Opportunities go={go} access={access} />}
          {page === 'pnl' && <PnL go={go} />}
          {page === 'rental' && <RentalBilling go={go} />}
          {page === 'research' && <Research go={go} access={access} />}
          {page === 'trash' && <Trash go={go} access={access} />}
          {page === 'settings' && <Settings />}
        </main>
      </div>
    </AuthCtx.Provider>
  )
}
