import { supabase } from '../supabase'

const VENDOR_KEY = 'hexagon_vendors'

function loadLocal() {
  try {
    const raw = JSON.parse(localStorage.getItem(VENDOR_KEY) || '[]')
    return Array.isArray(raw) ? raw : []
  } catch { return [] }
}

function saveLocal(list) {
  try { localStorage.setItem(VENDOR_KEY, JSON.stringify(list || [])) } catch (_) {}
  return list
}

/** Load vendors: Supabase shared list first; merge/migrate localStorage once. */
export async function loadVendors() {
  const local = loadLocal()
  try {
    const { data, error } = await supabase
      .from('vendors')
      .select('id, name, legal_name, location, brands')
      .order('name', { ascending: true })
    if (error) throw error
    const remote = Array.isArray(data) ? data : []
    // One-time migrate local-only rows into shared table
    if (local.length && remote.length === 0) {
      for (const v of local) {
        await supabase.from('vendors').upsert({
          id: v.id || ('v_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
          name: v.name,
          legal_name: v.legal_name || '',
          location: v.location || '',
          brands: v.brands || '',
        }, { onConflict: 'id' })
      }
      const { data: again } = await supabase.from('vendors').select('id, name, legal_name, location, brands').order('name')
      const list = again || local
      saveLocal(list)
      return list
    }
    // Prefer remote as source of truth; keep local cache
    if (remote.length) {
      saveLocal(remote)
      return remote
    }
    return local
  } catch (_) {
    return local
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
    // local fallback
    const list = loadLocal()
    if (existingId) {
      const next = list.map(x => String(x.id) === String(existingId) ? { ...x, ...row } : x)
      saveLocal(next)
      return next
    }
    if (list.some(x => String(x.name).toLowerCase() === row.name.toLowerCase())) return list
    const next = [...list, row]
    saveLocal(next)
    return next
  }
  return loadVendors()
}

export async function deleteVendor(id) {
  try {
    await supabase.from('vendors').delete().eq('id', id)
  } catch (_) {}
  const next = loadLocal().filter(x => String(x.id) !== String(id))
  saveLocal(next)
  try {
    return await loadVendors()
  } catch {
    return next
  }
}

/** Sync helper used by VendorSelect (keeps API similar to old localStorage helpers). */
export function loadVendorsFromStorage() {
  return loadLocal()
}
