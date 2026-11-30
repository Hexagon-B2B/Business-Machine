import { supabase } from '../supabase'

const VENDOR_KEY = 'hexagon_vendors'
const VENDOR_BACKUP_KEY = 'hexagon_vendors_backup'
const TOMBSTONE_KEY = 'hexagon_vendors_removed'

function loadLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(VENDOR_KEY) || '[]')
    return Array.isArray(raw) ? raw : []
  } catch { return [] }
}

function loadBackup() {
  try {
    const raw = JSON.parse(localStorage.getItem(VENDOR_BACKUP_KEY) || '[]')
    return Array.isArray(raw) ? raw : []
  } catch { return [] }
}

function loadTombstones() {
  try {
    const raw = JSON.parse(localStorage.getItem(TOMBSTONE_KEY) || '[]')
    return Array.isArray(raw) ? raw.map(s => String(s).toLowerCase()) : []
  } catch { return [] }
}

function saveTombstones(names) {
  try {
    const uniq = Array.from(new Set((names || []).map(s => String(s).toLowerCase()).filter(Boolean)))
    localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(uniq))
  } catch (_) {}
}

/** Write list as the current truth. Backup mirrors it (may shrink on delete). */
function saveLocal(list) {
  try {
    const arr = Array.isArray(list) ? list : []
    localStorage.setItem(VENDOR_KEY, JSON.stringify(arr))
    localStorage.setItem(VENDOR_BACKUP_KEY, JSON.stringify(arr))
  } catch (_) {}
  return list
}

function normName(v) {
  return String(v?.name || '').trim().toLowerCase()
}

function newId() {
  return 'v_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
}

/** Union by name (case-insensitive); prefer non-empty fields. Skip tombstoned names. */
function mergeByName(...lists) {
  const dead = new Set(loadTombstones())
  const map = new Map()
  for (const list of lists) {
    for (const v of (list || [])) {
      const name = normName(v)
      if (!name || dead.has(name)) continue
      const id = v.id || newId()
      const prev = map.get(name)
      if (!prev) {
        map.set(name, {
          id,
          name: (v.name || '').trim(),
          legal_name: v.legal_name || '',
          location: v.location || '',
          brands: v.brands || '',
        })
      } else {
        map.set(name, {
          id: prev.id || id,
          name: prev.name || (v.name || '').trim(),
          legal_name: prev.legal_name || v.legal_name || '',
          location: prev.location || v.location || '',
          brands: prev.brands || v.brands || '',
        })
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }))
}

function applyLocalRow(row, existingId) {
  const list = mergeByName(loadLocal(), loadBackup())
  let next
  if (existingId) {
    next = list.map(x => String(x.id) === String(existingId) ? { ...x, ...row, id: x.id } : x)
    if (!next.some(x => String(x.id) === String(existingId))) next = [...next, row]
  } else if (list.some(x => normName(x) === normName(row))) {
    next = list.map(x => normName(x) === normName(row) ? { ...x, ...row, id: x.id || row.id } : x)
  } else {
    next = [...list, row]
  }
  // Clear tombstone if re-adding same name
  const dead = loadTombstones().filter(n => n !== normName(row))
  saveTombstones(dead)
  saveLocal(next)
  return next
}

/** Load vendors: merge local + remote; push missing local rows; respect removals. */
export async function loadVendors() {
  const local = loadLocal()
  const backup = local.length ? local : loadBackup()

  try {
    const { data, error } = await supabase
      .from('vendors')
      .select('id, name, legal_name, location, brands')
      .order('name', { ascending: true })
    if (error) throw error
    const remote = Array.isArray(data) ? data : []
    const dead = new Set(loadTombstones())

    // Drop tombstoned rows still on server
    for (const r of remote) {
      if (dead.has(normName(r))) {
        try { await supabase.from('vendors').delete().eq('id', r.id) } catch (_) {}
      }
    }

    const liveRemote = remote.filter(r => !dead.has(normName(r)))
    const merged = mergeByName(liveRemote, local, backup)

    const remoteNames = new Set(liveRemote.map(normName).filter(Boolean))
    for (const v of merged) {
      if (!remoteNames.has(normName(v))) {
        try {
          await supabase.from('vendors').upsert({
            id: v.id || newId(),
            name: v.name,
            legal_name: v.legal_name || '',
            location: v.location || '',
            brands: v.brands || '',
            updated_at: new Date().toISOString(),
          }, { onConflict: 'id' })
        } catch (_) {}
      }
    }

    let final = merged
    try {
      const { data: again } = await supabase
        .from('vendors')
        .select('id, name, legal_name, location, brands')
        .order('name', { ascending: true })
      if (Array.isArray(again)) {
        final = mergeByName(again.filter(r => !dead.has(normName(r))), local)
      }
    } catch (_) {}

    saveLocal(final)
    return final
  } catch (_) {
    const fallback = mergeByName(local, backup)
    saveLocal(fallback)
    return fallback
  }
}

/** Save vendor: update local list immediately, then sync to Supabase. */
export async function saveVendor(v, existingId) {
  const id = existingId || v.id || newId()
  const row = {
    id,
    name: (v.name || '').trim(),
    legal_name: (v.legal_name || '').trim(),
    location: (v.location || '').trim(),
    brands: (v.brands || '').trim(),
  }
  if (!row.name) return loadLocal()

  // Immediate local update so UI reflects at once
  const next = applyLocalRow(row, existingId)

  try {
    const { error } = await supabase.from('vendors').upsert({
      ...row,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'id' })
    if (error) {
      // Keep local; still return what user sees
      console.warn('vendor upsert:', error.message)
      return next
    }
  } catch (e) {
    console.warn('vendor upsert failed', e)
    return next
  }
  return next
}

/** Delete vendor: remove from local + backup immediately, then remote. */
export async function deleteVendor(id) {
  const list = mergeByName(loadLocal(), loadBackup())
  const target = list.find(x => String(x.id) === String(id))
  const nameKey = target ? normName(target) : ''

  // Immediate UI list (by id and name)
  const next = list.filter(x => String(x.id) !== String(id) && normName(x) !== nameKey)
  saveLocal(next)

  if (nameKey) {
    const dead = loadTombstones()
    if (!dead.includes(nameKey)) saveTombstones([...dead, nameKey])
  }

  try {
    if (id) await supabase.from('vendors').delete().eq('id', id)
    if (nameKey) {
      // Also delete any remote rows with same name (id mismatch)
      const { data } = await supabase.from('vendors').select('id, name')
      for (const r of (data || [])) {
        if (normName(r) === nameKey) {
          try { await supabase.from('vendors').delete().eq('id', r.id) } catch (_) {}
        }
      }
    }
  } catch (e) {
    console.warn('vendor delete failed', e)
  }

  return next
}

/** Sync helper used by VendorSelect (keeps API similar to old localStorage helpers). */
export function loadVendorsFromStorage() {
  return mergeByName(loadLocal(), loadBackup())
}
