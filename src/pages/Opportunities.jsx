import { useState, useEffect } from 'react'
import { supabase } from '../supabase'
import { OPP_STAGES, OPP_STAGE_META, PAGE_SIZE, oppStageLabel, oppStageTone } from '../constants'
import { PageHead, FilterTabs, DataTable, Modal, Field, Actions, Badge, CompanySearchSelect } from '../ui'
import {
  EMPTY_OPP_FORM,
  emptyOppForm,
  OpportunityCreateFields,
  OpportunityDetail,
  createOppWithOptionalTask,
} from '../components/OpportunityShared'

function stageTone(stage) {
  return oppStageTone(stage)
}

function quoteTotal(o) {
  const latest = latestQuote(o)
  if (!latest) return null
  const t = latest?.total_value ?? latest?.totals?.total_ex_tax ?? latest?.total_ex_tax
  return t != null && !Number.isNaN(Number(t)) ? Number(t) : null
}

function displayValue(o) {
  const q = quoteTotal(o)
  if (q != null) return q
  if (o?.deal_size != null && !Number.isNaN(Number(o.deal_size))) return Number(o.deal_size)
  return null
}

function formatInr(n) {
  if (n == null || Number.isNaN(Number(n))) return '—'
  return '₹' + Math.round(Number(n)).toLocaleString('en-IN')
}

function latestQuote(o) {
  const quotes = o?.metadata?.quotes
  if (!Array.isArray(quotes) || !quotes.length) return null
  const active = quotes.filter(q => String(q.status || '') !== 'superseded')
  const pool = active.length ? active : quotes
  return [...pool].sort((a, b) => (Number(b.version) || 0) - (Number(a.version) || 0))[0]
}

function poNoForOpp(o) {
  const meta = o?.metadata || {}
  return String(meta.purchase_order_no || o.purchase_order_no || '').trim()
}

function itemDescription(it) {
  if (!it) return 'Item'
  const name = (it.product_name || '').trim() || 'Item'
  const extra = [it.brand, it.specification, it.model_part_no].filter(Boolean).join(' · ')
  return extra ? `${name} (${extra})` : name
}

function quoteItemMap(o) {
  const q = latestQuote(o)
  const map = new Map()
  for (const it of (q?.quotation_items || [])) {
    if (it?.id) map.set(String(it.id), it)
    const key = (it.product_name || '').trim().toLowerCase()
    if (key && !map.has('name:' + key)) map.set('name:' + key, it)
  }
  return map
}

function resolveQuoteItem(map, line) {
  if (!line) return null
  if (line.item_id && map.has(String(line.item_id))) return map.get(String(line.item_id))
  const name = (line.product_name || '').trim().toLowerCase()
  if (name && map.has('name:' + name)) return map.get('name:' + name)
  return null
}

function numOrBlank(v) {
  if (v === '' || v == null) return ''
  const n = Number(v)
  return Number.isNaN(n) ? '' : n
}

function wonRow(cells) {
  return cells.map(c => {
    const v = c == null ? '' : String(c)
    return v.includes('\t') || v.includes('\n') ? '"' + v.replace(/"/g, '""') + '"' : v
  }).join('\t')
}

function buildWonInvoicesTsv(opps) {
  const header = ['Sl No', 'Invoice date', 'Invoice No', 'PO No', 'Product Description', 'Unit rate to customer', 'Total (Before Tax)', 'Vendor Name', 'Transfer price per unit', 'Quantity', 'Transportation cost', 'Other Cost', 'Notes']
  const lines = [header.join('\t')]
  let sl = 0

  for (const o of opps || []) {
    const po = poNoForOpp(o)
    const meta = o?.metadata || {}
    const dispatches = Array.isArray(meta.dispatches) ? meta.dispatches : []
    const map = quoteItemMap(o)
    const oppInvoices = (Array.isArray(meta.invoices) && meta.invoices.length)
      ? meta.invoices
      : (meta.invoice_no ? [{ invoice_no: meta.invoice_no, invoice_date: meta.invoice_date || '' }] : [])

    function pushLine({ invDate, invNo, desc, unit, qty, vendor, tp, transport, other, notes }) {
      sl += 1
      const qn = Number(qty) || 0
      const rate = unit === '' || unit == null || Number.isNaN(Number(unit)) ? '' : Number(unit)
      const total = rate === '' ? '' : Math.round(rate * qn * 100) / 100
      lines.push(wonRow([
        sl,
        invDate || '',
        invNo || '',
        po,
        desc || '',
        numOrBlank(rate),
        numOrBlank(total),
        vendor || '',
        numOrBlank(tp),
        Number.isNaN(qn) ? '' : qn,
        transport === '' || transport == null ? '' : numOrBlank(transport),
        other === '' || other == null ? '' : numOrBlank(other),
        notes || '',
      ]))
    }

    if (dispatches.length) {
      let any = false
      for (const d of dispatches) {
        const invNo = String(d.invoice_no || meta.invoice_no || '').trim()
        const invDate = d.invoice_date ? String(d.invoice_date).slice(0, 10) : (meta.invoice_date ? String(meta.invoice_date).slice(0, 10) : '')
        const dLines = Array.isArray(d.lines) ? d.lines : []
        const transport = d.transport_cost != null && d.transport_cost !== '' ? Number(d.transport_cost) : ''
        const other = d.other_cost != null && d.other_cost !== '' ? Number(d.other_cost) : ''
        const notes = (d.notes || '').trim()
        if (!dLines.length) {
          pushLine({ invDate, invNo, desc: (d.label || 'Dispatch') + ' (no lines)', unit: '', qty: '', vendor: '', tp: '', transport, other, notes })
          any = true
          continue
        }
        dLines.forEach((ln, idx) => {
          const it = resolveQuoteItem(map, ln)
          const desc = it ? itemDescription(it) : (ln.product_name || 'Item')
          const tp = it ? (it.transfer_price ?? it.cost_price) : ''
          const cp = it ? (it.customer_price ?? it.unit_price) : ''
          const qty = ln.qty != null && ln.qty !== '' ? Number(ln.qty) : (it?.quantity ?? 1)
          // Costs and notes on the first line of each dispatch so Excel totals are not doubled
          pushLine({
            invDate, invNo, desc, unit: cp, qty,
            vendor: it ? String(it.vendor || '').trim() : '',
            tp,
            transport: idx === 0 ? transport : '',
            other: idx === 0 ? other : '',
            notes: idx === 0 ? notes : '',
          })
          any = true
        })
      }
      if (any) continue
    }

    const q = latestQuote(o)
    const items = (q?.quotation_items || []).filter(it => {
      const t = it.line_type || 'product'
      return t === 'product' || t === 'upgrade' || t === 'charge'
    })
    const inv = oppInvoices[0] || {}
    const invNo = String(inv.invoice_no || meta.invoice_no || '').trim()
    const invDate = inv.invoice_date ? String(inv.invoice_date).slice(0, 10) : (meta.invoice_date ? String(meta.invoice_date).slice(0, 10) : '')
    if (!items.length) {
      pushLine({ invDate, invNo, desc: (o.name || 'Won opportunity') + ' (no quote lines)', unit: '', qty: '', vendor: '', tp: '', transport: '', other: '', notes: '' })
      continue
    }
    for (const it of items) {
      const tp = it.transfer_price ?? it.cost_price
      const cp = it.customer_price ?? it.unit_price
      const qty = it.quantity != null && it.quantity !== '' ? Number(it.quantity) : 1
      pushLine({
        invDate, invNo, desc: itemDescription(it), unit: cp, qty,
        vendor: String(it.vendor || '').trim(), tp,
        transport: '', other: '', notes: '',
      })
    }
    // Extra opportunity invoices (no dispatch) listed so none are lost
    for (const extra of oppInvoices.slice(1)) {
      pushLine({
        invDate: extra.invoice_date ? String(extra.invoice_date).slice(0, 10) : '',
        invNo: String(extra.invoice_no || '').trim(),
        desc: 'Additional invoice (same PO)',
        unit: '', qty: '', vendor: '', tp: '', transport: '', other: '', notes: '',
      })
    }
  }
  return lines.join('\n')
}


export default function Opportunities({ go }) {
  const [items, setItems] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState('board')
  const [stageFilter, setStageFilter] = useState('open')
  const [page, setPage] = useState(1)
  const [sortKey, setSortKey] = useState('created_at')
  const [sortDir, setSortDir] = useState('desc')
  const [q, setQ] = useState('')
  const [showCreate, setShowCreate] = useState(false)
  const [selected, setSelected] = useState(null)
  const [openQuotes, setOpenQuotes] = useState(false)
  const [form, setForm] = useState(emptyOppForm())
  const [createContacts, setCreateContacts] = useState([])
  const [saving, setSaving] = useState(false)
  const [flash, setFlash] = useState('')
  const [err, setErr] = useState('')
  const [copyBusy, setCopyBusy] = useState(false)
  const [selectedIds, setSelectedIds] = useState(() => new Set())

  useEffect(() => { load() }, [page, sortKey, sortDir, stageFilter, view, q])
  useEffect(() => { if (sessionStorage.getItem('hb2b_quick_add') === '1') { sessionStorage.removeItem('hb2b_quick_add'); setShowCreate(true) } }, [])

  useEffect(() => {
    if (!showCreate || !form.company_id) { setCreateContacts([]); return }
    let cancelled = false
    ;(async () => {
      let { data, error } = await supabase
        .from('contacts')
        .select('id, full_name, job_title, role, email, contact_status, company_id')
        .eq('company_id', form.company_id)
        .order('full_name')
      if (error) {
        ;({ data } = await supabase.from('contacts').select('id, full_name, job_title, role, email, company_id').eq('company_id', form.company_id).order('full_name'))
      }
      if (cancelled) return
      const rows = (data || []).filter(c => {
        const st = (c.contact_status || 'active').toLowerCase()
        return st !== 'left' && st !== 'inactive'
      })
      setCreateContacts(rows)
    })()
    return () => { cancelled = true }
  }, [showCreate, form.company_id])

  async function load() {
    setLoading(true)
    setErr('')
    try {
      const SORT_MAP = {
        name: { col: 'name' },
        company: { col: 'name', foreignTable: 'companies' },
        stage: { col: 'stage' },
        value: { col: 'deal_size' },
        close: { col: 'expected_close_date' },
        created_at: { col: 'created_at' },
      }
      const sortSpec = SORT_MAP[sortKey] || SORT_MAP.created_at
      const term = (q || '').trim().replace(/%/g, '')
      if (view === 'board') {
        let query = supabase
          .from('opportunities')
          .select('id, name, stage, deal_size, currency, expected_close_date, opportunity_code, requirement_description, pain_points, metadata, lost_reason, primary_contact_id, company_id, companies(name, legal_name, city)')
          .or('state.is.null,state.neq.deleted')
          .not('stage', 'in', '(won,lost)')
          .order('created_at', { ascending: false })
          .limit(200)
        if (term) query = query.or(`name.ilike.%${term}%,requirement_description.ilike.%${term}%`)
        const { data, error } = await query
        if (error) throw error
        setItems(data || [])
        setTotal((data || []).length)
      } else {
        const from = (page - 1) * PAGE_SIZE
        const to = from + PAGE_SIZE - 1
        let query = supabase
          .from('opportunities')
          .select('id, name, stage, deal_size, currency, expected_close_date, opportunity_code, requirement_description, pain_points, metadata, lost_reason, primary_contact_id, company_id, companies(name, legal_name, city)', { count: 'exact' })
          .or('state.is.null,state.neq.deleted')
        if (stageFilter === 'open') query = query.not('stage', 'in', '(won,lost)')
        else if (stageFilter === 'closed') query = query.in('stage', ['won', 'lost'])
        else if (stageFilter !== 'all') query = query.eq('stage', stageFilter)
        if (term) query = query.or(`name.ilike.%${term}%,requirement_description.ilike.%${term}%`)
        if (sortSpec.foreignTable) {
          query = query.order(sortSpec.col, { ascending: sortDir === 'asc', nullsFirst: false, foreignTable: sortSpec.foreignTable })
        } else {
          query = query.order(sortSpec.col, { ascending: sortDir === 'asc', nullsFirst: false })
        }
        query = query.range(from, to)
        const { data, error, count } = await query
        if (error) throw error
        setItems(data || [])
        setTotal(count || 0)
      }
    } catch (e) {
      setErr(e.message || 'Load failed')
      setItems([])
      setTotal(0)
    }
    setLoading(false)
  }

  function onSort(key) {
    setPage(1)
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortKey(key); setSortDir('asc') }
  }

  function toggleSelect(id) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll(rows, select) {
    setSelectedIds(prev => {
      const next = new Set(prev)
      for (const r of rows || []) {
        if (select) next.add(r.id)
        else next.delete(r.id)
      }
      return next
    })
  }

  async function handleCreate(e) {
    e.preventDefault()
    if (saving) return
    setSaving(true); setErr('')
    if (!form.company_id) { setSaving(false); setErr('Select a company'); return }
    const { error } = await createOppWithOptionalTask(form, form.company_id)
    setSaving(false)
    if (error) { setErr(error.message || 'Create failed'); return }
    setShowCreate(false)
    setForm(emptyOppForm())
    setCreateContacts([])
    setFlash('Opportunity created')
    setTimeout(() => setFlash(''), 2500)
    load()
  }

  async function copyWonForExcel() {
    setCopyBusy(true)
    setErr('')
    try {
      const ids = Array.from(selectedIds)
      if (!ids.length) {
        setFlash('Select one or more rows first (List view → checkboxes), then copy.')
        setTimeout(() => setFlash(''), 4000)
        setCopyBusy(false)
        return
      }
      const { data, error } = await supabase
        .from('opportunities')
        .select('id, name, stage, metadata, companies(name)')
        .in('id', ids)
        .neq('state', 'deleted')
      if (error) throw error
      const won = (data || []).filter(r => String(r.stage || '').toLowerCase() === 'won')
      if (!won.length) {
        setFlash('None of the selected rows are Won. Filter to Won, select rows, then copy.')
        setTimeout(() => setFlash(''), 4000)
        setCopyBusy(false)
        return
      }
      const tsv = buildWonInvoicesTsv(won)
      await navigator.clipboard.writeText(tsv)
      setFlash(`Copied ${won.length} selected won deal(s) for Excel. Use Mark as copied when you have pasted them.`)
      setTimeout(() => setFlash(''), 5000)
    } catch (e) {
      setErr(e.message || 'Could not copy won invoices')
    }
    setCopyBusy(false)
  }

  async function markSelectedCopied() {
    const ids = Array.from(selectedIds)
    if (!ids.length) { setFlash('Select one or more Won rows first.'); setTimeout(() => setFlash(''), 4000); return }
    setCopyBusy(true)
    try {
      const { data, error } = await supabase.from('opportunities').select('id, stage, metadata').in('id', ids).neq('state', 'deleted')
      if (error) throw error
      const won = (data || []).filter(r => String(r.stage || '').toLowerCase() === 'won')
      if (!won.length) { setFlash('None of the selected rows are Won.'); setTimeout(() => setFlash(''), 4000); setCopyBusy(false); return }
      for (const r of won) {
        const meta = { ...(r.metadata || {}), books_copied: true, books_copied_at: new Date().toISOString() }
        const { error: upErr } = await supabase.from('opportunities').update({ metadata: meta }).eq('id', r.id)
        if (upErr) throw upErr
      }
      setFlash(`Marked ${won.length} won deal(s) as copied.`)
      setTimeout(() => setFlash(''), 4000)
      setSelectedIds(new Set())
      load()
    } catch (e) {
      setErr(e.message || 'Could not mark as copied')
    }
    setCopyBusy(false)
  }

  async function softDeleteSelected() {
    const ids = Array.from(selectedIds)
    if (!ids.length) {
      setFlash('Select one or more rows in List view first, then Delete.')
      setTimeout(() => setFlash(''), 3500)
      return
    }
    if (!window.confirm(`Move ${ids.length} selected opportunity(ies) to Trash?`)) return
    setCopyBusy(true)
    setErr('')
    try {
      const payload = { state: 'deleted', deleted_at: new Date().toISOString() }
      let { error } = await supabase.from('opportunities').update(payload).in('id', ids)
      if (error && /deleted_at/i.test(error.message || '')) {
        ;({ error } = await supabase.from('opportunities').update({ state: 'deleted' }).in('id', ids))
      }
      if (error) throw error
      setSelectedIds(new Set())
      setFlash(`Moved ${ids.length} to Trash. Restore from Deleted items if needed.`)
      setTimeout(() => setFlash(''), 4000)
      load()
    } catch (e) {
      setErr(e.message || 'Delete failed')
    }
    setCopyBusy(false)
  }

  const boardCols = OPP_STAGES.filter(s => s !== 'won' && s !== 'lost')

  return (
    <div style={{ padding: 28 }}>
      <PageHead
        eyebrow="Pipeline"
        title="Opportunities"
        subtitle="Board and list of deals. Value uses latest quote total when available."
        actions={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className={`btn ${view === 'board' ? 'primary' : ''}`} onClick={() => setView('board')}>Board</button>
            <button type="button" className={`btn ${view === 'list' ? 'primary' : ''}`} onClick={() => setView('list')}>List</button>
            <button
              type="button"
              className="btn"
              disabled={copyBusy}
              onClick={copyWonForExcel}
              title="Select rows in List, then copy for Excel"
            >
              {copyBusy ? 'Copying…' : `Copy selected won (${selectedIds.size})`}
            </button>
            <button
              type="button"
              className="btn"
              disabled={copyBusy || selectedIds.size === 0}
              onClick={markSelectedCopied}
              title="Manual mark after you have pasted the copy into your books"
            >
              Mark as copied
            </button>
            <button
              type="button"
              className="btn"
              disabled={copyBusy || selectedIds.size === 0}
              onClick={softDeleteSelected}
              title="Move selected opportunities to Trash"
              style={{ color: '#b91c1c', borderColor: '#fecaca' }}
            >
              Delete selected ({selectedIds.size})
            </button>
            <button type="button" className="btn primary" onClick={() => { setForm(emptyOppForm()); setCreateContacts([]); setShowCreate(true) }}>+ New opportunity</button>
          </div>
        }
      />
      {flash && <div className="notice" style={{ marginBottom: 12 }}>{flash}</div>}
      {err && <div className="notice" style={{ marginBottom: 12, background: '#fef2f2', color: '#991b1b' }}>{err}</div>}

      {view === 'list' && (
        <div style={{ marginBottom: 10 }}>
          <input className="input" style={{ maxWidth: 320 }} placeholder="Search opportunity or requirement…" value={q} onChange={e => { setQ(e.target.value); setPage(1) }} />
        </div>
      )}
      {view === 'list' && (
        <FilterTabs
          value={stageFilter}
          onChange={v => { setStageFilter(v); setPage(1); setSelectedIds(new Set()) }}
          options={[
            { value: 'open', label: 'Open' },
            { value: 'closed', label: 'Closed' },
            { value: 'all', label: 'All' },
            ...OPP_STAGES.map(s => ({ value: s, label: oppStageLabel(s) })),
          ]}
        />
      )}

      {loading ? <div className="loading">Loading…</div> : view === 'board' ? (
        <div className="stagebar" style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 8 }}>
          {boardCols.map(st => {
            const list = items.filter(i => i.stage === st)
            const colVal = list.reduce((s, r) => s + (displayValue(r) || 0), 0)
            const meta = OPP_STAGE_META[st]
            const boardColor = meta?.board || '#64748b'
            return (
              <div className="stage" key={st} style={{ minWidth: 180, flex: '0 0 180px', borderTop: '3px solid ' + boardColor }}>
                <h4 style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.4, color: boardColor }}>{oppStageLabel(st)} ({list.length})</h4>
                <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>{formatInr(colVal)}</div>
                {list.map(r => (
                  <div key={r.id} className="opp-card" onClick={() => { setOpenQuotes(true); setSelected(r) }} style={{ cursor: 'pointer', padding: 10, marginBottom: 8, background: '#fff', border: !poNoForOpp(r) ? '1px solid #e2e8f0' : (/^mail$/i.test(poNoForOpp(r)) ? '2px solid #f59e0b' : '2px solid #059669'), borderRadius: 8, boxShadow: !poNoForOpp(r) ? 'none' : (/^mail$/i.test(poNoForOpp(r)) ? '0 0 0 2px rgba(245,158,11,0.35)' : '0 0 0 1px rgba(5,150,105,0.15)') }}>
                    <div style={{ fontWeight: 600, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={r.name || ''}>{(r.name || '—').length > 28 ? (r.name || '').slice(0, 26) + '…' : (r.name || '—')}</div>
                    {r.metadata?.deal_type === 'rental' ? <div style={{ marginTop: 4 }}><span style={{ fontSize: 10, fontWeight: 700, color: '#b45309', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 999, padding: '1px 6px' }}>Rental · {({ monthly: 'Monthly', quarterly: 'Quarterly', half_year: 'Half year' }[r.metadata?.rental_cycle] || '')}</span></div> : null}{r.metadata?.deal_type === 'transport' ? <div style={{ marginTop: 4 }}><span style={{ fontSize: 10, fontWeight: 700, color: '#0f766e', background: '#ccfbf1', border: '1px solid #5eead4', borderRadius: 999, padding: '1px 6px' }}>Transport</span></div> : null}
                    <div style={{ fontSize: 12, color: '#64748b' }}>{r.companies?.name || '—'}</div>
                    <div style={{ fontSize: 12, color: '#065f46' }}>{formatInr(displayValue(r))}</div>
                    {poNoForOpp(r) ? <div style={{ fontSize: 10, fontWeight: 700, color: /^mail$/i.test(poNoForOpp(r)) ? '#b45309' : '#047857', marginTop: 4 }}>PO {poNoForOpp(r)}</div> : null}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      ) : (
        <DataTable
          selectable
          selectedIds={selectedIds}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAll}
          columns={[
            { key: 'name', label: 'Opportunity', bold: true },
            { key: 'company', label: 'Company', render: r => r.companies?.name ? (
              <button type="button" style={{ background: 'none', border: 0, color: '#2563eb', cursor: 'pointer', padding: 0 }}
                onClick={e => { e.stopPropagation(); go('company', r.company_id) }}>{r.companies.name}</button>
            ) : '—' },
            { key: 'stage', label: 'Stage', render: r => <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}><Badge tone={stageTone(r.stage)}>{oppStageLabel(r.stage)}</Badge>{r.metadata?.deal_type === 'rental' ? <span style={{ fontSize: 10, fontWeight: 700, color: '#b45309', background: '#fef3c7', border: '1px solid #f59e0b', borderRadius: 999, padding: '1px 6px' }}>Rental · {({ monthly: 'Monthly', quarterly: 'Quarterly', half_year: 'Half year' }[r.metadata?.rental_cycle] || '')}</span> : null}{r.metadata?.deal_type === 'transport' ? <span style={{ fontSize: 10, fontWeight: 700, color: '#0f766e', background: '#ccfbf1', border: '1px solid #5eead4', borderRadius: 999, padding: '1px 6px' }}>Transport</span> : null}{poNoForOpp(r) ? <span style={{ fontSize: 10, fontWeight: 700, color: /^mail$/i.test(poNoForOpp(r)) ? '#b45309' : '#047857', border: /^mail$/i.test(poNoForOpp(r)) ? '1px solid #f59e0b' : '1px solid #059669', background: /^mail$/i.test(poNoForOpp(r)) ? '#fef3c7' : 'transparent', borderRadius: 999, padding: '1px 6px' }}>{/^mail$/i.test(poNoForOpp(r)) ? 'MAIL' : 'PO'}</span> : null}</span> },
            { key: 'copied', label: 'Copied', render: r => r.metadata?.books_copied ? <Badge tone="green">Copied</Badge> : '—' },
            { key: 'value', label: 'Value', render: r => formatInr(displayValue(r)) },
            { key: 'close', label: 'Expected close', render: r => r.expected_close_date ? new Date(r.expected_close_date).toLocaleDateString() : '—' },
          ]}
          rows={items}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={onSort}
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          onPage={setPage}
          onRowClick={r => { setOpenQuotes(true); setSelected(r) }}
          empty="No opportunities"
        />
      )}

      {showCreate && (
        <Modal title="New opportunity" onClose={() => setShowCreate(false)} width={720}>
          <form onSubmit={handleCreate}>
            <Field label="Company *">
              <CompanySearchSelect
                value={form.company_id}
                onChange={id => setForm(f => ({ ...f, company_id: id, primary_contact_id: '' }))}
                required
              />
            </Field>
            <OpportunityCreateFields form={form} setForm={setForm} contacts={createContacts} />
            <Actions saving={saving} onCancel={() => setShowCreate(false)} label="Create opportunity" />
          </form>
        </Modal>
      )}

      {selected && (
        <Modal title={selected.name || 'Opportunity'} onClose={() => { setSelected(null); setOpenQuotes(false) }} width={1040}>
          <OpportunityDetail
            opportunity={selected}
            onClose={() => { setSelected(null); setOpenQuotes(false); load() }}
            onSaved={() => load()}
            onCopied={(created) => { setSelected({ ...selected, ...created, companies: selected.companies }); setOpenQuotes(true); load() }}
            goCompany={(cid) => { setSelected(null); setOpenQuotes(false); go('company', cid) }}
            initialShowQuote={openQuotes}
          />
        </Modal>
      )}
    </div>
  )
}
