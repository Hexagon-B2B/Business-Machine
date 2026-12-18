export const DEFAULT_TAX_PCT = 18

export { nextQuoteNo, customerQuoteNo, indianFy, companyInitials, formatQuoteDate } from './quoteNumber'

export function emptyItem(overrides = {}) {
  return {
    id: 'tmp_' + Math.random().toString(36).slice(2, 9),
    line_type: 'product',
    parent_id: null,
    product_name: '',
    specification: '',
    brand: '',
    model_part_no: '',
    vendor: '',
    quantity: 1,
    transfer_price: '',
    customer_price: '',
    margin_pct: '',
    min_margin_pct: '',
    billing: 'on_bill',
    charge_kind: '',
    notes: '',
    optionality: 'mandatory',
    ...overrides,
  }
}

export function emptyUpgrade(parentId, quantity = 1) {
  return emptyItem({ line_type: 'upgrade', parent_id: parentId, quantity: quantity || 1 })
}

export function emptyCharge(kind) {
  const k = typeof kind === 'string' && kind ? kind : 'other'
  return emptyItem({
    line_type: 'charge',
    charge_kind: k,
    product_name: k === 'installation' ? 'Installation' : k === 'warranty' ? 'Warranty' : k === 'transport' ? 'Transport' : '',
    quantity: 1,
    billing: 'on_bill',
  })
}

export function lineTransferTotal(item) {
  const q = Number(item.quantity) || 0
  const p = Number(item.transfer_price ?? item.cost_price) || 0
  return Math.round(q * p * 100) / 100
}

export function childUpgrades(items, parentId) {
  return (items || []).filter(it => it.line_type === 'upgrade' && String(it.parent_id) === String(parentId))
}

export function groupRollup(base, items) {
  const ups = childUpgrades(items, base.id)
  const qty = Number(base.quantity) || 1
  const baseUnitTP = Number(base.transfer_price ?? base.cost_price) || 0
  let unitUpTP = 0
  let unitUpSell = 0
  let upgradeStdExtra = 0
  for (const u of ups) {
    const uUnitTP = Number(u.transfer_price ?? u.cost_price) || 0
    const perBaseUnitTP = uUnitTP
    unitUpTP += perBaseUnitTP
    let std = null
    if (u.margin_pct !== '' && u.margin_pct != null) {
      const n = Number(u.margin_pct)
      if (!Number.isNaN(n)) std = n
    }
    if (std == null && u.min_margin_pct !== '' && u.min_margin_pct != null) {
      const n = Number(u.min_margin_pct)
      if (!Number.isNaN(n)) std = n
    }
    const sell = std != null ? perBaseUnitTP * (1 + std / 100) : perBaseUnitTP
    unitUpSell += sell
    upgradeStdExtra += sell - perBaseUnitTP
  }
  unitUpTP = Math.round(unitUpTP * 100) / 100
  unitUpSell = Math.round(unitUpSell * 100) / 100
  upgradeStdExtra = Math.round(upgradeStdExtra * 100) / 100
  const baseXfer = Math.round(baseUnitTP * qty * 100) / 100
  const upXfer = Math.round(unitUpTP * qty * 100) / 100
  const transferTotal = Math.round((baseXfer + upXfer) * 100) / 100
  const parts = []
  const baseName = (base.product_name || '').trim() || 'Product'
  const baseSpec = [base.brand, base.specification].filter(Boolean).join(' ')
  parts.push(baseSpec ? `${baseName} (${baseSpec})` : baseName)
  for (const u of ups) {
    const un = (u.product_name || '').trim()
    if (!un) continue
    const us = [u.brand, u.specification].filter(Boolean).join(' ')
    parts.push(us ? `${un} (${us})` : un)
  }
  const mergedDescription =
    ups.length > 0
      ? `${parts[0]} + ${parts.slice(1).join(' + ')} [additional to base: ${ups.length} upgrade${ups.length > 1 ? 's' : ''}]`
      : parts[0]
  let minMarginPct = null
  if (base.min_margin_pct !== '' && base.min_margin_pct != null) {
    const m = Number(base.min_margin_pct)
    if (!Number.isNaN(m)) minMarginPct = m
  }
  let markupPct = null
  if (base.margin_pct !== '' && base.margin_pct != null) {
    const m = Number(base.margin_pct)
    if (!Number.isNaN(m)) markupPct = m
  }
  const packageUnitBeforeMin = Math.round((baseUnitTP + unitUpSell) * 100) / 100
  let packageUnit = packageUnitBeforeMin
  if (minMarginPct != null) {
    packageUnit = packageUnit * (1 + minMarginPct / 100)
  }
  const packageUnitAfterMin = Math.round(packageUnit * 100) / 100
  // When margin is set (including 0) or cost basis exists, always recompute — do not stick to stale customer_price
  let unitCustomer
  if (markupPct != null) {
    // Same basis as reverse calc from customer rate (packageUnitAfterMin) so rate ↔ % does not drift
    unitCustomer = packageUnitAfterMin * (1 + markupPct / 100)
  } else if (minMarginPct != null) {
    unitCustomer = packageUnit
  } else if (baseUnitTP > 0 || unitUpSell > 0) {
    unitCustomer = packageUnitBeforeMin
  } else if (base.customer_price !== '' && base.customer_price != null && !Number.isNaN(Number(base.customer_price))) {
    unitCustomer = Number(base.customer_price)
  } else {
    unitCustomer = packageUnitBeforeMin
  }
  unitCustomer = Math.round(unitCustomer * 100) / 100
  let customerTotal = Math.round(unitCustomer * qty * 100) / 100
  if (base.billing === 'off_invoice') customerTotal = 0
  const effectiveMargin =
    transferTotal > 0 ? Math.round(((customerTotal - transferTotal) / transferTotal) * 1000) / 10 : 0
  const belowMin = minMarginPct != null && effectiveMargin < minMarginPct - 0.05
  const displayMargin = markupPct != null ? markupPct : effectiveMargin
  return {
    base, upgrades: ups, transferTotal, customerTotal, upgradeStdExtra,
    marginPct: displayMargin != null && !Number.isNaN(displayMargin) ? displayMargin : effectiveMargin,
    minMarginPct, markupPct, belowMin, mergedDescription, qty, unitCustomer,
    packageUnitBeforeMin, packageUnitAfterMin, unitUpSell, baseUnitTP,
    isOptional: (base.optionality || 'mandatory') === 'optional',
  }
}

export function quoteGroups(items) {
  const products = (items || []).filter(it => (it.line_type || 'product') === 'product')
  return products.map(p => groupRollup(p, items))
}

export function lineCustomerTotal(item) {
  if (item.line_type === 'upgrade') return 0
  if (item.billing === 'off_invoice') return 0
  const q = Number(item.quantity) || 0
  const p = Number(item.customer_price ?? item.unit_price) || 0
  return Math.round(q * p * 100) / 100
}

export function lineGstPct(item) {
  if (!item) return DEFAULT_TAX_PCT
  const raw = item.gst_pct
  if (raw === '' || raw == null) return DEFAULT_TAX_PCT
  const n = Number(raw)
  return Number.isNaN(n) ? DEFAULT_TAX_PCT : n
}

export function quoteTaxSummary(items) {
  const groups = quoteGroups(items)
  const charges = (items || []).filter(it => it.line_type === 'charge')
  let subtotal = 0
  let tax = 0
  const byRate = {}
  function add(amt, pct) {
    const t = Math.round(amt * pct) / 100
    subtotal += amt
    tax += t
    const key = String(pct)
    if (!byRate[key]) byRate[key] = { pct, taxable: 0, tax: 0 }
    byRate[key].taxable += amt
    byRate[key].tax += t
  }
  for (const g of groups) add(Number(g.customerTotal) || 0, lineGstPct(g.base))
  for (const c of charges) add(lineCustomerTotal(c), lineGstPct(c))
  subtotal = Math.round(subtotal * 100) / 100
  tax = Math.round(tax * 100) / 100
  return { subtotal, tax, grand: Math.round((subtotal + tax) * 100) / 100, rates: Object.values(byRate) }
}

export function quoteCustomerTotal(items) {
  const groups = quoteGroups(items)
  const productCust = groups.reduce((s, g) => s + (g.customerTotal || 0), 0)
  const charges = (items || []).filter(it => it.line_type === 'charge')
  const chargeCust = charges.reduce((s, c) => s + lineCustomerTotal(c), 0)
  return Math.round((productCust + chargeCust) * 100) / 100
}

export function quoteTransferTotal(items) {
  const groups = quoteGroups(items)
  const productXfer = groups.reduce((s, g) => s + (Number(g.transferTotal) || 0), 0)
  const charges = (items || []).filter(it => it.line_type === 'charge')
  const chargeXfer = charges.reduce((s, c) => s + lineTransferTotal(c), 0)
  return Math.round((productXfer + chargeXfer) * 100) / 100
}

export function syncUpgradeQty(items) {
  const list = items || []
  const products = list.filter(it => (it.line_type || 'product') === 'product')
  const baseQty = {}
  for (const it of products) baseQty[String(it.id)] = Number(it.quantity) || 1
  const only = products.length === 1 ? products[0] : null
  return list.map(it => {
    if (it.line_type !== 'upgrade') return it
    let parentId = it.parent_id ? String(it.parent_id) : ''
    if (!parentId || baseQty[parentId] == null) {
      if (!only) return it
      parentId = String(only.id)
    }
    const q = baseQty[parentId]
    if (!q) return it
    if (Number(it.quantity) === q && String(it.parent_id || '') === parentId) return it
    return { ...it, parent_id: parentId, quantity: q }
  })
}

export function lineQtyForDisplay(it, items) {
  if (!it || it.line_type !== 'upgrade') return Number(it?.quantity) || 1
  const synced = syncUpgradeQty(items || [])
  const found = synced.find(x => String(x.id) === String(it.id))
  return Number(found?.quantity) || Number(it.quantity) || 1
}

export function quoteMargin(items) {
  const cust = quoteCustomerTotal(items)
  const xfer = quoteTransferTotal(items)
  const amount = Math.round((cust - xfer) * 100) / 100
  const pct = xfer > 0 ? Math.round((amount / xfer) * 1000) / 10 : 0
  return { amount, pct }
}

export function normalizeItem(it) {
  return {
    ...emptyItem(), ...it,
    id: it.id || 'tmp_' + Math.random().toString(36).slice(2, 9),
    transfer_price: it.transfer_price ?? it.cost_price ?? '',
    customer_price: it.customer_price ?? it.unit_price ?? '',
    margin_pct: it.margin_pct ?? '',
    min_margin_pct: it.min_margin_pct ?? '',
    line_type: it.line_type || 'product',
    billing: it.billing || 'on_bill',
    optionality: it.optionality === 'optional' ? 'optional' : 'mandatory',
  }
}


/** Identity for matching a line across quote versions (ids change on revise). */
export function itemIdentity(it) {
  if (!it) return ''
  const spec = String(it.specification || '').replace(/\s+/g, ' ').trim().toLowerCase()
  return [
    String(it.line_type || 'product').toLowerCase(),
    String(it.product_name || '').trim().toLowerCase(),
    String(it.brand || '').trim().toLowerCase(),
    String(it.model_part_no || '').trim().toLowerCase(),
    spec,
    String(Number(it.quantity) || 1),
  ].join('|')
}

/** Latest quote that is not superseded. Falls back to highest version. */
export function latestActiveQuote(quotes) {
  const list = Array.isArray(quotes) ? quotes.filter(Boolean) : []
  if (!list.length) return null
  const active = list.filter(q => String(q.status || '') !== 'superseded')
  const pool = active.length ? active : list
  return [...pool].sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0]
}

/**
 * Lines removed in a later revision: present on an earlier quote, absent from the latest.
 * Not included in totals, PO, invoice or dispatch until reinstated.
 */
export function removedItemsFromQuotes(quotes) {
  const latest = latestActiveQuote(quotes)
  if (!latest) return []
  const latestKeys = new Set((latest.quotation_items || []).map(itemIdentity).filter(Boolean))
  const seen = new Set()
  const removed = []
  function consider(it, q) {
    if (!it) return
    const key = itemIdentity(it)
    if (!key || !String(it.product_name || '').trim()) return
    if (latestKeys.has(key) || seen.has(key)) return
    seen.add(key)
    removed.push({
      ...it,
      _identity: key,
      _from_quote: (q && q.quotation_no) || '',
      _from_version: (q && q.version) || 1,
      _from_quote_id: (q && q.id) || latest.id,
    })
  }
  const earlier = (quotes || []).filter(q => q && q.id !== latest.id)
  earlier.sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))
  for (const q of earlier) {
    for (const it of (q.quotation_items || [])) consider(it, q)
    for (const it of (q.removed_archive || [])) consider(it, q)
  }
  for (const it of (latest.removed_archive || [])) consider(it, latest)
  return removed
}
