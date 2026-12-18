import { supabase } from '../supabase'
import { logActivity } from './activityLog'
import {
  emptyItem, groupRollup, quoteGroups, quoteCustomerTotal, quoteTransferTotal, quoteMargin, customerQuoteNo,
  normalizeItem, nextQuoteNo, companyInitials, indianFy, lineCustomerTotal, DEFAULT_TAX_PCT, quoteTaxSummary, lineGstPct, itemIdentity,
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
    quotes = quotes.map(q => q.id === opts.supersedePreviousId ? { ...q, status: 'superseded', previous_status: q.status || 'sent' } : q)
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
      idMap[raw] = raw.startsWith('tmp_') ? 'li_' + Math.random().toString(36).slice(2, 10) : (it.id || ('li_' + Math.random().toString(36).slice(2, 10)))
    })
    const rowItems = items.filter(it => (it.product_name || '').trim() || it.line_type === 'charge').map((it, i) => ({
      id: idMap[String(it.id)] || it.id,
      parent_id: it.parent_id && idMap[String(it.parent_id)] ? idMap[String(it.parent_id)] : (it.parent_id || null),
      line_type: it.line_type || 'product',
      product_name: it.product_name || '',
      specification: it.specification || '',
      brand: it.brand || '',
      model_part_no: it.model_part_no || '',
      vendor: it.vendor || '',
      quantity: Number(it.quantity) || 1,
      transfer_price: it.transfer_price === '' || it.transfer_price == null ? null : Number(it.transfer_price),
      customer_price: it.customer_price === '' || it.customer_price == null ? null : Number(it.customer_price),
      margin_pct: it.margin_pct === '' || it.margin_pct == null ? null : Number(it.margin_pct),
      min_margin_pct: it.min_margin_pct === '' || it.min_margin_pct == null ? null : Number(it.min_margin_pct),
      billing: it.billing || 'on_bill',
      charge_kind: typeof it.charge_kind === 'string' ? it.charge_kind : '',
      notes: it.notes || '',
      optionality: it.optionality === 'optional' ? 'optional' : 'mandatory',
      sort_order: i,
    }))
    const newKeys = new Set(rowItems.map(itemIdentity).filter(Boolean))
    const archive = Array.isArray(existing.removed_archive) ? existing.removed_archive.slice() : []
    const archivedKeys = new Set(archive.map(itemIdentity))
    for (const it of (existing.quotation_items || [])) {
      const key = itemIdentity(it)
      if (!key || !String(it.product_name || '').trim()) continue
      if (newKeys.has(key) || archivedKeys.has(key)) continue
      archive.push(it)
      archivedKeys.add(key)
    }
    const updated = {
      ...existing,
      removed_archive: archive,
      validity_date: opts.validity_date || null,
      delivery_tat: opts.delivery_tat || null,
      payment_terms: opts.payment_terms || null,
      transport_terms: opts.transport_terms || null,
      delivery_location: opts.delivery_location || null,
      special_terms: opts.special_terms || null,
      revision_reason: opts.revision_reason || existing.revision_reason || null,
      no_regret_price: !!opts.no_regret_price,
      notes: opts.notes || null,
      status: opts.status || existing.status || 'draft',
      total_value: customerTotal,
      transfer_total: transferTotal,
      margin_pct: margin,
      quotation_items: rowItems,
      updated_at: new Date().toISOString(),
    }
    quotes = quotes.map(q => q.id === opts.updateQuoteId ? updated : q)
    meta.quotes = quotes
    const { error: upErr } = await supabase.from('opportunities').update({ metadata: meta, deal_size: customerTotal }).eq('id', opts.opportunityId)
    if (upErr) return { quote: null, error: upErr }
    return { quote: updated, error: null }
  }

  const version = (quotes.reduce((m, q) => Math.max(m, Number(q.version) || 0), 0) || 0) + 1
  const baseNo = quotes.find(q => q.id === opts.supersedePreviousId)?.quotation_no || quotes[0]?.quotation_no
  // Store the base number only (no -Vn). Version is appended by customerQuoteNo.
  let quotation_no = baseNo ? String(baseNo).replace(/-V\d+$/i, '') : ''
  if (!quotation_no) {
    const companyQuotes = await loadCompanyQuotes(companyId)
    let legalName = ''
    let shortName = ''
    if (companyId) {
      const { data: co } = await supabase.from('companies').select('name, legal_name').eq('id', companyId).maybeSingle()
      if (co) { legalName = co.legal_name || ''; shortName = co.name || '' }
    }
    quotation_no = nextQuoteNo(companyQuotes, { legalName, shortName })
  }
  const id = 'qt_' + Math.random().toString(36).slice(2, 12)
  const idMap = {}
  items.forEach(it => {
    idMap[String(it.id)] = 'li_' + Math.random().toString(36).slice(2, 10)
  })
  const rowItems = items.filter(it => (it.product_name || '').trim() || it.line_type === 'charge').map((it, i) => ({
    id: idMap[String(it.id)],
    parent_id: it.parent_id && idMap[String(it.parent_id)] ? idMap[String(it.parent_id)] : (it.parent_id || null),
    line_type: it.line_type || 'product',
    product_name: it.product_name || '',
    specification: it.specification || '',
    brand: it.brand || '',
    model_part_no: it.model_part_no || '',
    vendor: it.vendor || '',
    quantity: Number(it.quantity) || 1,
    transfer_price: it.transfer_price === '' || it.transfer_price == null ? null : Number(it.transfer_price),
    customer_price: it.customer_price === '' || it.customer_price == null ? null : Number(it.customer_price),
    margin_pct: it.margin_pct === '' || it.margin_pct == null ? null : Number(it.margin_pct),
    min_margin_pct: it.min_margin_pct === '' || it.min_margin_pct == null ? null : Number(it.min_margin_pct),
    billing: it.billing || 'on_bill',
    charge_kind: typeof it.charge_kind === 'string' ? it.charge_kind : '',
    notes: it.notes || '',
    optionality: it.optionality === 'optional' ? 'optional' : 'mandatory',
    gst_pct: it.gst_pct === '' || it.gst_pct == null ? null : Number(it.gst_pct),
    sort_order: i,
  }))
  const quote = {
    id,
    opportunity_id: opts.opportunityId,
    company_id: companyId,
    quotation_no,
    version,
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
    total_value: customerTotal,
    transfer_total: transferTotal,
    margin_pct: margin,
    quotation_items: rowItems,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
  quotes.unshift(quote)
  meta.quotes = quotes
  const { error: upErr } = await supabase.from('opportunities').update({ metadata: meta, deal_size: customerTotal }).eq('id', opts.opportunityId)
  if (upErr) return { quote: null, error: upErr }
  try { await logActivity({ entity: 'quotation', entity_id: id, action: 'created', detail: quotation_no }) } catch (_) {}
  return { quote, error: null }
}

export async function updateQuoteStatus(opportunityId, quoteId, status) {
  const { data: opp, error: loadErr } = await supabase.from('opportunities').select('id, metadata').eq('id', opportunityId).single()
  if (loadErr) return { error: loadErr }
  const meta = { ...(opp.metadata || {}) }
  const quotes = (Array.isArray(meta.quotes) ? meta.quotes : []).map(q => {
    if (q.id !== quoteId) return q
    const next = { ...q, status, updated_at: new Date().toISOString() }
    if (status === 'sent') next.sent_at = new Date().toISOString()
    return next
  })
  meta.quotes = quotes
  const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', opportunityId)
  return { error }
}

export async function discardDraftQuote(opportunityId, quoteId) {
  const { data: opp, error: loadErr } = await supabase.from('opportunities').select('id, metadata').eq('id', opportunityId).single()
  if (loadErr) return { error: loadErr }
  const meta = { ...(opp.metadata || {}) }
  let quotes = Array.isArray(meta.quotes) ? meta.quotes.slice() : []
  const draft = quotes.find(q => q.id === quoteId)
  if (!draft) return { error: { message: 'Draft not found' } }
  if ((draft.status || '') !== 'draft') return { error: { message: 'Only a draft can be discarded' } }
  const superseded = quotes.filter(q => q.status === 'superseded').sort((a, b) => (b.version || 0) - (a.version || 0))[0]
  quotes = quotes.filter(q => q.id !== quoteId)
  if (superseded) {
    const restoreTo = superseded.previous_status && superseded.previous_status !== 'superseded' ? superseded.previous_status : 'sent'
    quotes = quotes.map(q => q.id === superseded.id ? { ...q, status: restoreTo, previous_status: null } : q)
  }
  meta.quotes = quotes
  const { error } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', opportunityId)
  return { error }
}

export function formatQuoteForExcel(quote, { taxPct = DEFAULT_TAX_PCT } = {}) {
  if (!quote) return ''
  const items = quote.quotation_items || []
  const groups = quoteGroups(items)
  const lines = []
  lines.push(['SL No', 'Brand', 'Description', 'Rate', 'Qty', 'GST %', 'Amount (ex-tax)'].join('\t'))
  let sl = 0
  for (const g of groups.filter(x => !x.isOptional)) {
    sl += 1
    const rate = g.unitCustomer != null ? g.unitCustomer : (g.qty ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
    const name = (g.base.product_name || 'Product').trim()
    const brand = g.base.brand || ''
    const extras = (g.upgrades || []).map(u => (u.product_name || '').trim()).filter(Boolean)
    const desc = extras.length ? name + ' Incl: ' + extras.join(', ') : name
    lines.push([sl, brand, desc, Number(rate), g.qty || 1, lineGstPct(g.base), Number(g.customerTotal || 0)].join('\t'))
  }
  const optional = groups.filter(x => x.isOptional)
  if (optional.length) {
    lines.push(['', '', 'Optional items', '', '', '', ''].join('\t'))
    for (const g of optional) {
      sl += 1
      const rate = g.unitCustomer != null ? g.unitCustomer : (g.qty ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
      lines.push([sl, g.base.brand || '', (g.base.product_name || 'Product') + ' (optional)', Number(rate), g.qty || 1, lineGstPct(g.base), Number(g.customerTotal || 0)].join('\t'))
    }
  }
  const charges = items.filter(it => it.line_type === 'charge')
  for (const c of charges) {
    sl += 1
    const amt = lineCustomerTotal(c)
    lines.push([sl, '', c.product_name || c.charge_kind || 'Charge', Number(c.customer_price) || 0, Number(c.quantity) || 1, lineGstPct(c), amt].join('\t'))
  }
  let total = 0
  for (const g of groups) total += Number(g.customerTotal) || 0
  for (const c of charges) total += lineCustomerTotal(c)
  const tax = quoteTaxSummary(items)
  lines.push(['', '', 'Subtotal (ex-tax)', '', '', '', Math.round(tax.subtotal * 100) / 100].join('\t'))
  lines.push(['', '', 'Total tax', '', '', '', Math.round(tax.tax * 100) / 100].join('\t'))
  lines.push(['', '', 'Total quotation value', '', '', '', Math.round(tax.grand * 100) / 100].join('\t'))
  lines.push(['', '', 'Tax summary', '', '', '', ''].join('\t'))
  for (const r of tax.rates) lines.push(['', '', 'GST @ ' + r.pct + '%', '', '', '', Math.round(r.tax)].join('\t'))
  return lines.join('\n')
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
          opportunity_stage: o.stage,
          quote_no: customerQuoteNo(q),
          quote_status: q.status,
          quote_date: q.created_at || q.updated_at || null,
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
          if ((Number(x.quote.version) || 1) === 1 && String(x.quote.created_at || '') <= String(q.created_at || '')) inherited = x.quote
        }
        if (inherited && idToBase[inherited.id]) idToBase[q.id] = idToBase[inherited.id]
      }
      if (!idToBase[q.id]) {
        const key = fy + '|' + cust
        fySeq[key] = (fySeq[key] || 0) + 1
        idToBase[q.id] = 'HB2B-' + fy + '-' + cust + '-' + String(fySeq[key]).padStart(3, '0')
      }
    }
    for (const o of list) {
      const meta = { ...(o.metadata || {}) }
      const qs = Array.isArray(meta.quotes) ? meta.quotes.slice() : []
      let changed = false
      for (const q of qs) {
        const base = idToBase[q.id]
        if (!base) continue
        const ver = Number(q.version) || 1
        const next = ver > 1 ? base + '-V' + ver : base
        if (q.quotation_no !== next) { q.quotation_no = next; changed = true }
      }
      if (changed) {
        meta.quotes = qs
        const { error: upErr } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', o.id)
        if (upErr) errors.push(upErr.message)
        else updated += 1
      }
    }
  }
  return { ok: errors.length === 0, updated, errors }
}
