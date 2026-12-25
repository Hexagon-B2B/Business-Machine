/** Shared project shortcuts. Same list in Settings and Action Centre. */

export const PROJECT_LINKS_KEY = 'hexagon_project_links'

export const DEFAULT_PROJECT_LINKS = [
  { id: 'github', label: 'GitHub repo', url: 'https://github.com/Hexagon-B2B/Business-Machine' },
  { id: 'live', label: 'Live app', url: 'https://hexagon-b2b-os.vercel.app' },
]

function clean(list) {
  return (Array.isArray(list) ? list : [])
    .filter(l => l && (l.label || l.url))
    .map(l => ({
      id: String(l.id || ('link_' + Math.random().toString(36).slice(2, 8))),
      label: String(l.label || 'Link').trim() || 'Link',
      url: String(l.url || '').trim(),
    }))
    .filter(l => l.url)
}

/** Load saved links and put any missing defaults back at the front. */
export function loadProjectLinks() {
  let saved = []
  try {
    const raw = localStorage.getItem(PROJECT_LINKS_KEY)
    if (raw) saved = clean(JSON.parse(raw))
  } catch {}
  const have = new Set(saved.map(l => l.id))
  const missing = DEFAULT_PROJECT_LINKS.filter(d => !have.has(d.id)).map(d => ({ ...d }))
  const next = [...missing, ...saved]
  if (missing.length || !saved.length) {
    try { localStorage.setItem(PROJECT_LINKS_KEY, JSON.stringify(next)) } catch {}
  }
  return next
}

export function saveProjectLinks(links) {
  const next = clean(links)
  try { localStorage.setItem(PROJECT_LINKS_KEY, JSON.stringify(next)) } catch {}
  return next
}

export function resetProjectLinks() {
  const next = DEFAULT_PROJECT_LINKS.map(l => ({ ...l }))
  try { localStorage.setItem(PROJECT_LINKS_KEY, JSON.stringify(next)) } catch {}
  return next
}
