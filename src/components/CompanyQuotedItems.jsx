import { useState, useEffect, useMemo } from 'react'
import { loadCompanyQuotedItems } from '../lib/quotations'
import { oppStageLabel, oppStageTone } from '../constants'
import { Badge } from '../ui'

/**
 * Company-level history of product lines quoted (non-superseded), with TP / rate for analysis.
 */
export default function CompanyQuotedItems({ companyId, opportunities = [], onOpenOpportunity }) {
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [sortKey, setSortKey] = useState('quote_date')
  const [sortDir, setSortDir] = useState('desc')

  async function load() {
    if (!companyId) return
    setLoading(true)
    setError('')
    const { rows: r, error: err } = await loadCompanyQuotedItems(companyId)
    setLoading(false)
    if (err) setError(err.message || 'Could not load quoted items')
    setRows(r || [])
  }

  useEffect(() => { load() }, [companyId])

  function toggleSort(key) {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else {
      setSortKey(key)
      setSortDir(key === 'quote_date' || key === 'transfer_price' || key === 'customer_price' ? 'desc' : 'asc')
    }
  }

  const sorted = useMemo(() => {
    const list = [...rows]
    list.sort((a, b) => {
      let av = a?.[sortKey]
      let bv = b?.[sortKey]
      if (sortKey === 'stage') {
        av = a.opportunity_stage || a.stage || ''
        bv = b.opportunity_stage || b.stage || ''
      }
      if (av == null && bv == null) return 0
      if (av == null) return 1
      if (bv == null) return -1
      if (typeof av === 'number' && typeof bv === 'number') return sortDir === 'asc' ? av - bv : bv - av
      const as = String(av).toLowerCase()
      const bs = String(bv).toLowerCase()
      if (as < bs) return sortDir === 'asc' ? -1 : 1
      if (as > bs) return sortDir === 'asc' ? 1 : -1
      return 0
    })
    return list
  }, [rows, sortKey, sortDir])

  function mark(key) {
    if (sortKey !== key) return ''
    return sortDir === 'asc' ? ' ↑' : ' ↓'
  }

  const headers = [
    { key: null, label: 'SL No', align: 'left' },
    { key: 'quote_date', label: 'Date of quote', align: 'left' },
    { key: 'product_name', label: 'Product description', align: 'left' },
    { key: 'brand', label: 'Brand', align: 'left' },
    { key: 'transfer_price', label: 'Transfer price / unit', align: 'right' },
    { key: 'customer_price', label: 'Customer price / unit', align: 'right' },
    { key: 'stage', label: 'Opportunity stage', align: 'left' },
  ]

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>Quoted items history</div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
            Products quoted across all deals for this company (excludes superseded quotes). Click a header to sort.
          </div>
        </div>
        <button type="button" className="btn" style={{ fontSize: 12 }} disabled={loading} onClick={load}>
          {loading ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {error && <div className="notice" style={{ margin: 12, background: '#fef2f2', color: '#991b1b' }}>{error}</div>}
      {loading && !rows.length ? (
        <div className="loading" style={{ padding: 24 }}>Loading quoted items…</div>
      ) : (
        <div className="table-wrap" style={{ maxHeight: 'min(70vh, 560px)', margin: 0 }}>
          <table className="table quoted-items-table" style={{ minWidth: 720, tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '6%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '28%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '19%' }} />
            </colgroup>
            <thead>
              <tr>
                {headers.map(h => (
                  <th
                    key={h.label}
                    style={{ textAlign: h.align, cursor: h.key ? 'pointer' : 'default', position: 'sticky', top: 0, background: '#f8fafc', zIndex: 1 }}
                    onClick={h.key ? () => toggleSort(h.key) : undefined}
                  >
                    {h.label}{h.key ? mark(h.key) : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((r, i) => {
                const d = r.quote_date ? String(r.quote_date).slice(0, 10) : '—'
                const stage = r.opportunity_stage || r.stage
                return (
                  <tr key={r.id || i}>
                    <td style={{ verticalAlign: 'top' }}>{i + 1}</td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12, verticalAlign: 'top' }}>{d}</td>
                    <td style={{ whiteSpace: 'normal', wordBreak: 'break-word', verticalAlign: 'top', lineHeight: 1.35 }}>
                      <div style={{ fontWeight: 600 }}>{r.product_name || '—'}</div>
                      {r.specification ? (
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 3, whiteSpace: 'normal' }}>{r.specification}</div>
                      ) : null}
                    </td>
                    <td style={{ whiteSpace: 'normal', wordBreak: 'break-word', verticalAlign: 'top', fontSize: 12 }}>{r.brand || '—'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', verticalAlign: 'top', fontVariantNumeric: 'tabular-nums' }}>
                      {r.transfer_price != null ? Number(r.transfer_price).toLocaleString('en-IN') : '—'}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600, verticalAlign: 'top', fontVariantNumeric: 'tabular-nums' }}>
                      {r.customer_price != null ? Number(r.customer_price).toLocaleString('en-IN') : '—'}
                    </td>
                    <td style={{ fontSize: 12, whiteSpace: 'normal', verticalAlign: 'top' }}>
                      <div
                        style={{ color: '#2563eb', cursor: onOpenOpportunity ? 'pointer' : 'default', fontWeight: 600 }}
                        onClick={() => {
                          if (!onOpenOpportunity) return
                          const opp = opportunities.find(o => o.id === r.opportunity_id)
                          if (opp) onOpenOpportunity(opp)
                        }}
                      >
                        {r.opportunity_name || '—'}
                      </div>
                      <div style={{ marginTop: 4 }}>
                        <Badge tone={oppStageTone(stage)}>{oppStageLabel(stage)}</Badge>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {!sorted.length && !loading && (
                <tr>
                  <td colSpan={7} style={{ padding: 20, color: '#64748b', whiteSpace: 'normal' }}>
                    No quoted product lines yet for this company.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
