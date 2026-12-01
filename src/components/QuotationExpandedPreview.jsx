import { quoteGroups, customerQuoteNo } from '../lib/quotations'

export default function QuotationExpandedPreview({ q }) {
  const items = q.quotation_items || []
  const groups = quoteGroups(items)
  const dated = String(q.sent_at || q.updated_at || q.created_at || '').slice(0, 10)
  return (
    <div style={{ marginTop: 14, border: '1px solid #cbd5e1', borderRadius: 10, background: '#fff', overflow: 'hidden' }}>
      <div style={{ background: 'linear-gradient(180deg, #0f172a 0%, #1e293b 100%)', color: '#f8fafc', padding: '18px 22px' }}>
        <div style={{ fontSize: 11, letterSpacing: '0.14em', fontWeight: 700, opacity: 0.75 }}>COMMERCIAL DOCUMENT</div>
        <div style={{ fontSize: 20, fontWeight: 800 }}>QUOTATION</div>
        <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: '6px 20px', fontSize: 13 }}>
          <span><strong style={{ opacity: 0.7 }}>Quote No.</strong> {customerQuoteNo(q)}</span>
          <span><strong style={{ opacity: 0.7 }}>Version</strong> {q.version || 1}</span>
          <span><strong style={{ opacity: 0.7 }}>Status</strong> {(q.status || 'draft').toUpperCase()}</span>
          {dated && <span><strong style={{ opacity: 0.7 }}>Dated</strong> {dated}</span>}
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
        {[['Validity', q.validity_date || '—'], ['Delivery TAT', q.delivery_tat || '—'], ['Payment terms', q.payment_terms || '—'], ['Delivery location', q.delivery_location || '—']].map(([label, val]) => (
          <div key={label} style={{ padding: '12px 18px', borderRight: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: 10, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#64748b' }}>{label}</div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{val}</div>
          </div>
        ))}
      </div>
      <div style={{ padding: '16px 18px' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
          <thead><tr style={{ background: '#f1f5f9' }}><th style={{ textAlign: 'left', padding: 8 }}>SL</th><th style={{ textAlign: 'left', padding: 8 }}>Description</th><th style={{ textAlign: 'right', padding: 8 }}>Qty</th><th style={{ textAlign: 'right', padding: 8 }}>Unit ₹</th><th style={{ textAlign: 'right', padding: 8 }}>Amount ₹</th></tr></thead>
          <tbody>
            {groups.map((g, i) => (
              <tr key={g.base?.id || i} style={{ background: i % 2 ? '#f8fafc' : '#fff' }}>
                <td style={{ padding: 8 }}>{i + 1}</td>
                <td style={{ padding: 8 }}><div style={{ fontWeight: 600 }}>{g.mergedDescription || g.base?.product_name || '—'}</div></td>
                <td style={{ padding: 8, textAlign: 'right' }}>{g.qty}</td>
                <td style={{ padding: 8, textAlign: 'right' }}>{Number(g.unitCustomer || 0).toLocaleString('en-IN')}</td>
                <td style={{ padding: 8, textAlign: 'right', fontWeight: 700 }}>{Number(g.customerTotal || 0).toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <div style={{ fontWeight: 800 }}>Quoted value ₹ {Number(q.total_value || 0).toLocaleString('en-IN')}</div>
        </div>
      </div>
    </div>
  )
}
