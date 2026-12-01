import { useMemo, useState, useEffect } from 'react'
import { groupRollup, quoteGroups, quoteCustomerTotal, quoteTransferTotal, quoteMargin } from '../lib/quotationMath'
import { VendorSelect } from './VendorSelect'

function MiniLabel({ children }) {
  return <div style={{ fontSize: 10, fontWeight: 700, color: '#64748b', marginBottom: 2, textTransform: 'uppercase', letterSpacing: 0.4 }}>{children}</div>
}

export function QuoteEditor({
  form, setForm, mode, baseQuote, saving,
  onSave, onCancel, setItem, applyGroupMargin, setGroupCustomer, setUpgradeSell,
  addProduct, addUpgrade, addCharge, removeItem,
}) {
  const items = form.items || []
  const products = items.filter(it => (it.line_type || 'product') === 'product')
  const customerTotal = useMemo(() => quoteCustomerTotal(items), [items])
  const transferTotal = useMemo(() => quoteTransferTotal(items), [items])
  const marginPct = useMemo(() => quoteMargin(items), [items])
  const gross = customerTotal - transferTotal

  return (
    <div className="card" style={{ padding: 14, marginBottom: 12, border: '1px solid #cbd5e1' }}>
      <div style={{ fontWeight: 700, marginBottom: 10 }}>
        {mode === 'revise'
          ? `Revise ${baseQuote?.quotation_no || ''} → next version`
          : mode === 'edit-draft'
            ? 'Continue draft (same quote number)'
            : 'New quotation (saves as draft — one number per opportunity)'}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
        <div>
          <MiniLabel>Validity date</MiniLabel>
          <input className="input" type="date" value={form.validity_date || ''} onChange={e => setForm({ ...form, validity_date: e.target.value })} />
        </div>
        <div>
          <MiniLabel>Delivery TAT</MiniLabel>
          <input className="input" value={form.delivery_tat || ''} onChange={e => setForm({ ...form, delivery_tat: e.target.value })} placeholder="e.g. 2–3 weeks" />
        </div>
        <div>
          <MiniLabel>Payment terms</MiniLabel>
          <input className="input" value={form.payment_terms || ''} onChange={e => setForm({ ...form, payment_terms: e.target.value })} />
        </div>
        <div>
          <MiniLabel>Delivery location</MiniLabel>
          <input className="input" value={form.delivery_location || ''} onChange={e => setForm({ ...form, delivery_location: e.target.value })} />
        </div>
      </div>

      {mode === 'revise' && (
        <div style={{ marginBottom: 12 }}>
          <MiniLabel>Revision reason * (required to save next version)</MiniLabel>
          <input className="input" value={form.revision_reason || ''} onChange={e => setForm({ ...form, revision_reason: e.target.value })} placeholder="What changed" />
        </div>
      )}

      <div style={{ marginBottom: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={addProduct}>+ Product</button>
        <button type="button" className="btn" onClick={() => addCharge('freight')}>+ Charge</button>
      </div>

      {products.map(prod => {
        const upgrades = items.filter(it => it.line_type === 'upgrade' && String(it.parent_id) === String(prod.id))
        const g = groupRollup(prod, items)
        return (
          <div key={prod.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, marginBottom: 10, background: '#f8fafc' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8, marginBottom: 8 }}>
              <div>
                <MiniLabel>Product name</MiniLabel>
                <input className="input" value={prod.product_name || ''} onChange={e => setItem(prod.id, 'product_name', e.target.value)} />
              </div>
              <div>
                <MiniLabel>Brand</MiniLabel>
                <input className="input" value={prod.brand || ''} onChange={e => setItem(prod.id, 'brand', e.target.value)} />
              </div>
              <div>
                <MiniLabel>Vendor</MiniLabel>
                <VendorSelect value={prod.vendor || ''} onChange={v => setItem(prod.id, 'vendor', v)} />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))', gap: 8 }}>
              <div>
                <MiniLabel>Qty</MiniLabel>
                <input className="input" type="number" value={prod.quantity ?? 1} onChange={e => setItem(prod.id, 'quantity', e.target.value)} />
              </div>
              <div>
                <MiniLabel>Transfer price</MiniLabel>
                <input className="input" type="number" value={prod.transfer_price ?? ''} onChange={e => setItem(prod.id, 'transfer_price', e.target.value)} />
              </div>
              <div>
                <MiniLabel>Min margin %</MiniLabel>
                <input className="input" type="number" value={prod.min_margin_pct ?? ''} onChange={e => setItem(prod.id, 'min_margin_pct', e.target.value)} />
              </div>
              <div>
                <MiniLabel>% Markup (after min)</MiniLabel>
                <input className="input" type="number" value={prod.margin_pct ?? ''} onChange={e => applyGroupMargin(prod.id, e.target.value)} />
              </div>
              <div>
                <MiniLabel>Customer rate</MiniLabel>
                <input className="input" type="number" value={prod.customer_price ?? ''} onChange={e => setGroupCustomer(prod.id, e.target.value)} />
              </div>
            </div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#64748b' }}>
              Package transfer ₹{(g.transferTotal || 0).toLocaleString('en-IN')} · Customer ₹{(g.customerTotal || 0).toLocaleString('en-IN')}
            </div>
            <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
              <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => addUpgrade(prod.id)}>+ Upgrade / sub-item</button>
              <button type="button" className="btn" style={{ fontSize: 12, color: '#b91c1c' }} onClick={() => removeItem(prod.id)}>Remove</button>
            </div>
            {upgrades.map(up => (
              <div key={up.id} style={{ marginTop: 8, marginLeft: 12, padding: 8, background: '#fff', border: '1px dashed #cbd5e1', borderRadius: 6 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr 1fr auto', gap: 8 }}>
                  <input className="input" placeholder="Upgrade name" value={up.product_name || ''} onChange={e => setItem(up.id, 'product_name', e.target.value)} />
                  <input className="input" type="number" placeholder="TP" value={up.transfer_price ?? ''} onChange={e => setItem(up.id, 'transfer_price', e.target.value)} />
                  <input className="input" type="number" placeholder="Std markup %" value={up.margin_pct ?? ''} onChange={e => setItem(up.id, 'margin_pct', e.target.value)} />
                  <input className="input" type="number" placeholder="Sell" value={up.customer_price ?? ''} onChange={e => setUpgradeSell(up.id, e.target.value)} />
                  <button type="button" className="btn" style={{ fontSize: 11, color: '#b91c1c' }} onClick={() => removeItem(up.id)}>×</button>
                </div>
              </div>
            ))}
          </div>
        )
      })}

      {items.filter(it => it.line_type === 'charge').map(ch => (
        <div key={ch.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, marginBottom: 8, display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8 }}>
          <input className="input" placeholder="Charge name" value={ch.product_name || ''} onChange={e => setItem(ch.id, 'product_name', e.target.value)} />
          <input className="input" type="number" placeholder="Amount" value={ch.customer_price ?? ''} onChange={e => setItem(ch.id, 'customer_price', e.target.value)} />
          <button type="button" className="btn" style={{ color: '#b91c1c' }} onClick={() => removeItem(ch.id)}>×</button>
        </div>
      ))}

      <div style={{ marginTop: 12, padding: 12, borderRadius: 8, background: '#fff7ed', border: '1px solid #fdba74' }}>
        <div style={{ fontWeight: 700, marginBottom: 6, color: '#9a3412' }}>Summary (draft OK — fill rates later)</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8, fontSize: 13 }}>
          <div>Transfer <strong>₹{Math.round(transferTotal).toLocaleString('en-IN')}</strong></div>
          <div>Customer <strong>₹{Math.round(customerTotal).toLocaleString('en-IN')}</strong></div>
          <div>Gross margin <strong>₹{Math.round(gross).toLocaleString('en-IN')}</strong> ({Number.isFinite(marginPct) ? marginPct.toFixed(1) : '—'}%)</div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        {mode === 'revise' ? (
          <>
            <button type="button" className="btn" disabled={saving} onClick={() => onSave && onSave({ asDraft: true })}>
              {saving ? 'Saving…' : 'Save as draft'}
            </button>
            <button type="button" className="btn primary" disabled={saving} onClick={() => onSave && onSave({ asDraft: false })}>
              {saving ? 'Saving…' : 'Save as next version'}
            </button>
          </>
        ) : (
          <button type="button" className="btn primary" disabled={saving} onClick={() => onSave && onSave({ asDraft: true })}>
            {saving ? 'Saving…' : (mode === 'edit-draft' ? 'Save draft' : 'Save as draft')}
          </button>
        )}
      </div>
    </div>
  )
}
