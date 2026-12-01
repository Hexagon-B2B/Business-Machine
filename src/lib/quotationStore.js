import { supabase } from '../supabase'
import { logActivity } from './activityLog'
import {
  emptyItem, groupRollup, quoteGroups, quoteCustomerTotal, quoteTransferTotal, quoteMargin, customerQuoteNo,
  normalizeItem, nextQuoteNo, companyInitials, indianFy, lineCustomerTotal, DEFAULT_TAX_PCT,
} from './quotationMath'

export async function loadQuotesForOpp(opportunityId) {
  if (!opportunityId) return { quotes: [], error: { message: 'No opportunity id' }, storage: 'metadata' }
  const { data: opp, error: oppErr } = await supabase.from('opportunities').select('id, metadata').eq('id', opportunityId).single()
  if (!oppErr && opp) {
    const quotes = (Array.isArray(opp?.metadata?.quotes) ? opp.metadata.quotes : []).map(q => ({
      ...q, quotation_items: (q.quotation_items || []).map(normalizeItem),
    }))
    quotes.sort((a, b) => (b.version || 0) - (a.version || 0))
    if (quotes.length) return { quotes, error: null, storage: 'metadata' }
  }
  const { data, error } = await supabase.from('quotations').select('*, quotation_items(*)').eq('opportunity_id', opportunityId).order('version', { ascending: false })
  if (!error && data && data.length) {
    return {
      quotes: data.map(q => ({ ...q, quotation_items: (q.quotation_items || []).map(normalizeItem) })),
      error: null,
      storage: 'tables',
    }
  }
  return { quotes: [], error: null, storage: 'metadata' }
}

async function loadCompanyQuotes(companyId) {
  if (!companyId) return []
  const { data: opps } = await supabase.from('opportunities').select('id, metadata').eq('company_id', companyId)
  const all = []
  for (const o of opps || []) {
    for (const q of (o.metadata?.quotes || [])) all.push(q)
  }
  return all
}

export async function saveQuotation(opts) {
  if (!opts.opportunityId) return { quote: null, error: { message: 'Missing opportunity id' } }
  const { data: opp, error: loadErr } = await supabase.from('opportunities').select('id, metadata, company_id').eq('id', opts.opportunityId).single()
  if (loadErr) return { quote: null, error: loadErr }
  const companyId = opts.companyId || opp.company_id
  const meta = { ...(opp.metadata || {}) }
  let quotes = Array.isArray(meta.quotes) ? meta.quotes.slice() : []
  if (opts.supersedePreviousId) {
    quotes = quotes.map(q => q.id === opts.supersedePreviousId ? { ...q, status: 'superseded' } : q)
  }
  const items = (opts.items || []).map(normalizeItem)
  const customerTotal = quoteCustomerTotal(items)
  const transferTotal = quoteTransferTotal(items)
  const margin = quoteMargin(items)
  const groups = quoteGroups(items)

  if (opts.updateQuoteId) {
    const existing = quotes.find(q => q.id === opts.updateQuoteId)
    if (!existing) return { quote: null, error: { message: 'Draft not found to update' } }
    const idMap = {}
    items.forEach(it => {
      const raw = String(it.id || '')
      idMap[it.id] = raw.startsWith('tmp_') ? 'li_' + Math.random().toString(36).slice(2, 10) : (it.id || ('li_' + Math.random().toString(36).slice(2, 10)))
    })
    const rowItems = items.filter(it => (it.product_name || '').trim() || it.line_type === 'charge').map((it, i) => ({
      id: idMap[it.id] || it.id,
      parent_id: it.parent_id && idMap[it.parent_id] ? idMap[it.parent_id] : (it.parent_id || null),
      line_type: it.line_type || 'product',
      product_name: it.product_name || '',
      specification: it.specification || '',
      brand: it.brand || '',
      model_part_no: it.model_part_no || '',
      vendor: it.vendor || '',
      quantity: Number(it.quantity) || 1,
      transfer_price: it.transfer_price !== '' && it.transfer_price != null ? Number(it.transfer_price) : null,
      customer_price: it.customer_price !== '' && it.customer_price != null ? Number(it.customer_price) : null,
      margin_pct: it.margin_pct !== '' && it.margin_pct != null ? Number(it.margin_pct) : null,
      min_margin_pct: it.min_margin_pct !== '' && it.min_margin_pct != null ? Number(it.min_margin_pct) : null,
      billing: it.billing || 'on_bill',
      charge_kind: typeof it.charge_kind === 'string' ? it.charge_kind : '',
      notes: it.notes || '',
      optionality: it.optionality === 'optional' ? 'optional' : 'mandatory',
      sort_order: i,
    }))
    const updated = {
      ...existing,
      status: opts.status || existing.status || 'draft',
      validity_date: opts.validity_date || null,
      delivery_tat: opts.delivery_tat || null,
      payment_terms: opts.payment_terms || null,
      transport_terms: opts.transport_terms || null,
      delivery_location: opts.delivery_location || null,
      special_terms: opts.special_terms || null,
      revision_reason: opts.revision_reason || existing.revision_reason || null,
      no_regret_price: !!opts.no_regret_price,
      notes: opts.notes || null,
      quotation_items: rowItems,
      total_value: customerTotal,
      transfer_total: transferTotal,
      margin_pct: margin,
      totals: { total_ex_tax: customerTotal, transfer: transferTotal, margin },
      updated_at: new Date().toISOString(),
    }
    quotes = quotes.map(q => q.id === opts.updateQuoteId ? updated : q)
    meta.quotes = quotes
    const dealPatch = customerTotal > 0 ? { metadata: meta, deal_size: customerTotal } : { metadata: meta }
    const { error } = await supabase.from('opportunities').update(dealPatch).eq('id', opts.opportunityId)
    if (error) return { quote: null, error }
    return { quote: updated, error: null }
  }

  const id = 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)
  const version = opts.supersedePreviousId
    ? (Number((quotes.find(q => q.id === opts.supersedePreviousId) || {}).version) || 1) + 1 : 1

  let quotation_no
  if (opts.supersedePreviousId) {
    quotation_no = (quotes.find(q => q.id === opts.supersedePreviousId) || {}).quotation_no || null
  }
  if (!quotation_no) {
    let legalName = opts.companyLegalName || ''
    let shortName = opts.companyName || ''
    if ((!legalName && !shortName) && companyId) {
      const { data: co } = await supabase.from('companies').select('name, legal_name').eq('id', companyId).maybeSingle()
      if (co) {
        legalName = co.legal_name || ''
        shortName = co.name || ''
      }
    }
    const companyQuotes = await loadCompanyQuotes(companyId)
    quotation_no = nextQuoteNo(companyQuotes, { legalName, shortName })
  }

  const idMap = {}
  items.forEach(it => {
    const raw = String(it.id || '')
    idMap[it.id] = raw.startsWith('tmp_') ? 'li_' + Math.random().toString(36).slice(2, 10) : (it.id || ('li_' + Math.random().toString(36).slice(2, 10)))
  })
  const rowItems = items.filter(it => (it.product_name || '').trim() || it.line_type === 'charge').map((it, i) => ({
    id: idMap[it.id] || it.id,
    parent_id: it.parent_id && idMap[it.parent_id] ? idMap[it.parent_id] : (it.parent_id || null),
    line_type: it.line_type || 'product',
    product_name: it.product_name || '',
    specification: it.specification || '',
    brand: it.brand || '',
    model_part_no: it.model_part_no || '',
    vendor: it.vendor || '',
    quantity: Number(it.quantity) || 1,
    transfer_price: it.transfer_price !== '' && it.transfer_price != null ? Number(it.transfer_price) : null,
    customer_price: it.customer_price !== '' && it.customer_price != null ? Number(it.customer_price) : null,
    margin_pct: it.margin_pct !== '' && it.margin_pct != null ? Number(it.margin_pct) : null,
    min_margin_pct: it.min_margin_pct !== '' && it.min_margin_pct != null ? Number(it.min_margin_pct) : null,
    billing: it.billing || 'on_bill',
    charge_kind: typeof it.charge_kind === 'string' ? it.charge_kind : '',
    notes: it.notes || '',
    optionality: it.optionality === 'optional' ? 'optional' : 'mandatory',
    sort_order: i,
  }))
  const quote = {
    id,
    version,
    quotation_no,
    status: opts.status || 'draft',
    validity_date: opts.validity_date || null,
    delivery_tat: opts.delivery_tat || null,
    payment_terms: opts.payment_terms || null,
    transport_terms: opts.transport_terms || null,
    delivery_location: opts.delivery_location || null,
    special_terms: opts.special_terms || null,
    revision_reason: opts.revision_reason || null,
    no_regret_price: !!opts.no_regret_price,
    notes: opts.notes || null,
    quotation_items: rowItems,
    total_value: customerTotal,
    transfer_total: transferTotal,
    margin_pct: margin,
    totals: { total_ex_tax: customerTotal, transfer: transferTotal, margin },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  quotes.push(quote)
  meta.quotes = quotes
  const dealPatch = customerTotal > 0 ? { metadata: meta, deal_size: customerTotal } : { metadata: meta }
  const { error } = await supabase.from('opportunities').update(dealPatch).eq('id', opts.opportunityId)
  if (error) return { quote: null, error }
  try {
    await logActivity({ company_id: companyId, opportunity_id: opts.opportunityId, type: 'quotation_saved', summary: customerQuoteNo(quote) })
  } catch (_) {}
  return { quote, error: null }
}

export async function updateQuoteStatus(opportunityId, quoteId, status) {
  const { data: opp, error: loadErr } = await supabase.from('opportunities').select('id, metadata').eq('id', opportunityId).single()
  if (loadErr) return { error: loadErr }
  const meta = { ...(opp.metadata || {}) }
  const quotes = (Array.isArray(meta.quotes) ? meta.quotes : []).map(q => q.id === quoteId ? { ...q, status } : q)
  meta.quotes = quotes
  const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', opportunityId)
  return { error }
}

export function formatQuoteForExcel(quote, { taxPct = DEFAULT_TAX_PCT } = {}) {
  if (!quote) return ''
  const items = quote.quotation_items || []
  const groups = quoteGroups(items)
  const lines = []
  lines.push(['SL No', 'Brand', 'Description', 'Rate', 'Qty', 'Amount'].join('\t'))
  let sl = 1
  let subtotal = 0
  for (const g of groups) {
    if (g.isOptional) continue
    const rate = g.qty > 0 ? Math.round((g.customerTotal / g.qty) * 100) / 100 : g.customerTotal
    lines.push([sl++, (g.base.brand || '').trim(), g.mergedDescription, rate, g.qty, g.customerTotal].join('\t'))
    subtotal += g.customerTotal
  }
  const optional = groups.filter(g => g.isOptional)
  if (optional.length) {
    lines.push('')
    lines.push('Optional items')
    for (const g of optional) {
      const rate = g.qty > 0 ? Math.round((g.customerTotal / g.qty) * 100) / 100 : g.customerTotal
      lines.push([sl++, (g.base.brand || '').trim(), g.mergedDescription, rate, g.qty, g.customerTotal].join('\t'))
    }
  }
  const charges = items.filter(it => it.line_type === 'charge')
  for (const c of charges) {
    const amt = lineCustomerTotal(c)
    lines.push([sl++, '', c.product_name || c.charge_kind || 'Charge', Number(c.customer_price) || 0, Number(c.quantity) || 1, amt].join('\t'))
    subtotal += amt
  }
  const tax = Math.round(subtotal * (taxPct / 100) * 100) / 100
  lines.push('')
  lines.push(['', '', 'Subtotal', '', '', subtotal].join('\t'))
  lines.push(['', '', `Tax ${taxPct}%`, '', '', tax].join('\t'))
  lines.push(['', '', 'Grand total', '', '', Math.round((subtotal + tax) * 100) / 100].join('\t'))
  const header = [
    `Quotation: ${customerQuoteNo(quote)}`,
    quote.validity_date ? `Validity: ${quote.validity_date}` : '',
    quote.delivery_tat ? `Delivery TAT: ${quote.delivery_tat}` : '',
  ].filter(Boolean).join(' | ')
  return header + '\n' + lines.join('\n')
}

export async function loadCompanyQuotedItems(companyId) {
  if (!companyId) return { rows: [], error: null }
  const { data: opps, error } = await supabase
    .from('opportunities')
    .select('id, name, stage, metadata, deal_size')
    .eq('company_id', companyId)
    .neq('state', 'deleted')
  if (error) return { rows: [], error }
  const rows = []
  for (const o of opps || []) {
    for (const q of (o.metadata?.quotes || [])) {
      if (q.status === 'superseded') continue
      for (const it of (q.quotation_items || [])) {
        rows.push({
          opportunity_id: o.id,
          opportunity_name: o.name,
          stage: o.stage,
          quote_no: customerQuoteNo(q),
          quote_status: q.status,
          ...it,
        })
      }
    }
  }
  return { rows, error: null }
}

export async function migrateAllQuoteNumbers() {
  const { data: opps, error } = await supabase.from('opportunities').select('id, company_id, metadata')
  if (error) return { ok: false, updated: 0, errors: [error.message] }
  const byCompany = {}
  for (const o of opps || []) {
    const cid = o.company_id || '_'
    if (!byCompany[cid]) byCompany[cid] = []
    byCompany[cid].push(o)
  }
  let updated = 0
  const errors = []
  for (const [cid, list] of Object.entries(byCompany)) {
    let co = { name: '', legal_name: '' }
    if (cid !== '_') {
      const { data } = await supabase.from('companies').select('name, legal_name').eq('id', cid).maybeSingle()
      if (data) co = data
    }
    const items = []
    for (const o of list) {
      for (const q of (o.metadata?.quotes || [])) {
        items.push({ oppId: o.id, quote: q })
      }
    }
    if (!items.length) continue
    items.sort((a, b) => {
      const da = String(a.quote.created_at || '')
      const db = String(b.quote.created_at || '')
      if (da !== db) return da.localeCompare(db)
      return (Number(a.quote.version) || 1) - (Number(b.quote.version) || 1)
    })
    const cust = companyInitials(co.legal_name, co.name)
    function fyOf(iso) {
      const d = iso ? new Date(iso) : new Date()
      if (Number.isNaN(d.getTime())) return indianFy()
      return indianFy(d)
    }
    const idToBase = {}
    const fySeq = {}
    for (const { oppId, quote: q } of items) {
      const ver = Number(q.version) || 1
      const fy = fyOf(q.created_at)
      if (ver > 1) {
        let inherited = null
        for (const x of items) {
          if (x.oppId !== oppId || x.quote.id === q.id) continue
          const xv = Number(x.quote.version) || 1
          if (xv < ver && idToBase[x.quote.id]) inherited = idToBase[x.quote.id]
        }
        if (inherited) {
          idToBase[q.id] = inherited
          continue
        }
      }
      const next = (fySeq[fy] || 0) + 1
      fySeq[fy] = next
      idToBase[q.id] = `HB2B-${fy}-${cust}-` + String(next).padStart(3, '0')
    }
    for (const o of list) {
      const meta = { ...(o.metadata || {}) }
      const qs = Array.isArray(meta.quotes) ? meta.quotes : []
      if (!qs.length) continue
      let changed = false
      const nextQs = qs.map(q => {
        const neu = idToBase[q.id]
        const cur = String(q.quotation_no || '').replace(/-V\d+$/i, '')
        if (!neu || neu === cur) return q
        changed = true
        return { ...q, quotation_no: neu, previous_quotation_no: q.quotation_no || q.previous_quotation_no }
      })
      if (!changed) continue
      meta.quotes = nextQs
      const { error: e2 } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', o.id)
      if (e2) errors.push(e2.message)
      else updated += 1
    }
  }
  return { ok: errors.length === 0, updated, errors }
}
