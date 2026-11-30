import { supabase } from '../supabase'

const VENDOR_KEY = 'hexagon_vendors'
const VENDOR_BACKUP_KEY = 'hexagon_vendors_backup'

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

function saveLocal(list) {
  try {
    const arr = list || []
    localStorage.setItem(VENDOR_KEY, JSON.stringify(arr))
    // Never shrink the backup — keep the richest known set for recovery
    const prev = loadBackup()
    const merged = mergeByName(prev, arr)
    localStorage.setItem(VENDOR_BACKUP_KEY, JSON.stringify(merged))
  } catch (_) {}
  return list
}

function normName(v) {
  return String(v?.name || '').trim().toLowerCase()
}

/** Union by name (case-insensitive); prefer non-empty fields. */
function mergeByName(...lists) {
  const map = new Map()
  for (const list of lists) {
    for (const v of (list || [])) {
      const name = normName(v)
      if (!name) continue
      const id = v.id || ('v_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))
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

/** Load vendors: always merge local + backup + remote; push any missing local rows up. */
export async function loadVendors() {
  const local = loadLocal()
  const backup = loadBackup()
  // Snapshot current local into backup before any network work (recovers if a prior version overwrote)
  try {
    if (local.length) {
      const snap = mergeByName(backup, local)
      localStorage.setItem(VENDOR_BACKUP_KEY, JSON.stringify(snap))
    }
  } catch (_) {}

  try {
    const { data, error } = await supabase
      .from('vendors')
      .select('id, name, legal_name, location, brands')
      .order('name', { ascending: true })
    if (error) throw error
    const remote = Array.isArray(data) ? data : []

    const merged = mergeByName(remote, local, backup)

    // Upsert any rows that are not already on the server (by name)
    const remoteNames = new Set(remote.map(normName).filter(Boolean))
    for (const v of merged) {
      if (!remoteNames.has(normName(v))) {
        try {
          await supabase.from('vendors').upsert({
            id: v.id || ('v_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
            name: v.name,
            legal_name: v.legal_name || '',
            location: v.location || '',
            brands: v.brands || '',
          }, { onConflict: 'id' })
        } catch (_) {}
      }
    }

    // Re-read after upserts so IDs stay consistent
    let final = merged
    try {
      const { data: again } = await supabase
        .from('vendors')
        .select('id, name, legal_name, location, brands')
        .order('name', { ascending: true })
      if (Array.isArray(again) && again.length) {
        final = mergeByName(again, local, backup)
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

export async function saveVendor(v, existingId) {
  const id = existingId || v.id || ('v_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6))
  const row = {
    id,
    name: (v.name || '').trim(),
    legal_name: v.legal_name || '',
    location: v.location || '',
    brands: v.brands || '',
  }
  if (!row.name) return loadVendors()

  try {
    const { error } = await supabase.from('vendors').upsert(row, { onConflict: 'id' })
    if (error) throw error
  } catch (_) {
    const list = mergeByName(loadLocal(), loadBackup(), [row])
    const byId = existingId ? list.map(x => String(x.id) === String(existingId) ? { ...x, ...row } : x) : list
    const hasName = byId.some(x => normName(x) === normName(row))
    const next = hasName
      ? byId.map(x => normName(x) === normName(row) ? { ...x, ...row, id: x.id || row.id } : x)
      : [...byId, row]
    saveLocal(next)
    return next
  }
  return loadVendors()
}

export async function deleteVendor(id) {
  try {
    await supabase.from('vendors').delete().eq('id', id)
  } catch (_) {}
  const next = mergeByName(loadLocal(), loadBackup()).filter(x => String(x.id) !== String(id))
  try {
    const bak = loadBackup().filter(x => String(x.id) !== String(id))
    localStorage.setItem(VENDOR_BACKUP_KEY, JSON.stringify(bak))
  } catch (_) {}
  saveLocal(next)
  try {
    return await loadVendors()
  } catch {
    return next
  }
}

/** Sync helper used by VendorSelect (keeps API similar to old localStorage helpers). */
export function loadVendorsFromStorage() {
  return mergeByName(loadLocal(), loadBackup())
}
