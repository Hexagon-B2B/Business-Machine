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
  const [tried, setTried] = useState(false)
  const missValidity = !(form.validity_date || '').trim()
  const missTat = !(form.delivery_tat || '').trim()
  const missPay = !(form.payment_terms || '').trim()
  const missLoc = !(form.delivery_location || '').trim()
  const transportMode = form.transport_mode || (form.transport_terms === 'Chargeable' ? 'chargeable' : (form.transport_terms === 'Free delivery' || form.transport_mode === 'free' ? 'free' : ''))
  const missTransport = transportMode !== 'free' && transportMode !== 'chargeable'
  const missReason = mode === 'revise' && !(form.revision_reason || '').trim()
  const quoteDate = String((baseQuote && baseQuote.created_at) || new Date().toISOString()).slice(0, 10)
  const missValidityAfter = !missValidity && form.validity_date <= quoteDate
  const namedProducts = products.filter(p => (p.product_name || '').trim())
  const badMarkup = namedProducts.filter(p => !(Number(p.margin_pct) > 0))
  const missMarkup = badMarkup.length > 0
  const problems = []
  if (missValidity) problems.push('Validity')
  if (missValidityAfter) problems.push('Validity must be after the quotation date (' + quoteDate + ')')
  if (missTat) problems.push('Delivery TAT')
  if (missPay) problems.push('Payment terms')
  if (missLoc) problems.push('Delivery location')
  if (missTransport) problems.push('Transportation (Free or Chargeable)')
  if (missMarkup) problems.push('% Markup (after min) must be greater than 0 on: ' + badMarkup.map(p => p.product_name).join(', '))
  if (missReason) problems.push('Revision reason')
  const red = (bad) => (tried && bad ? { border: '2px solid #dc2626', background: '#fef2f2', borderRadius: 8 } : undefined)
  function trySave(opts) {
    setTried(true)
    if (problems.length) return
    if (onSave) onSave(opts)
  }
  const customerTotal = useMemo(() => quoteCustomerTotal(items), [items])
  const transferTotal = useMemo(() => quoteTransferTotal(items), [items])
  const marginPct = useMemo(() => quoteMargin(items), [items])
  const gross = customerTotal - transferTotal

  function setTransportMode(modeVal) {
    setForm(f => {
      let nextItems = [...(f.items || [])]
      const hasTransport = nextItems.some(it => it.line_type === 'charge' && (it.charge_kind === 'transport' || /transport|freight/i.test(it.product_name || '')))
      if (modeVal === 'chargeable' && !hasTransport) {
        nextItems = [...nextItems, {
          id: 'tmp_' + Math.random().toString(36).slice(2, 9),
          line_type: 'charge', parent_id: null, product_name: 'Freight charges', specification: '', brand: '',
          model_part_no: '', vendor: '', quantity: 1, transfer_price: '', customer_price: '',
          margin_pct: '', min_margin_pct: '', billing: 'on_bill', charge_kind: 'transport', notes: '', optionality: 'mandatory',
        }]
      }
      if (modeVal === 'free' || modeVal === '') {
        nextItems = nextItems.filter(it => !(it.line_type === 'charge' && (it.charge_kind === 'transport' || /transport|freight/i.test(it.product_name || ''))))
      }
      return {
        ...f,
        transport_mode: modeVal,
        transport_terms: modeVal === 'chargeable' ? 'Chargeable' : '',
        items: nextItems,
      }
    })
  }

  return (
    <div className="card" style={{ padding: 14, marginBottom: 12, border: '1px solid #cbd5e1' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
        <div style={{ fontWeight: 700 }}>
          {mode === 'revise'
            ? `Revise ${baseQuote?.quotation_no || ''} → next version`
            : mode === 'edit-draft'
              ? 'Continue draft (same quote number)'
              : 'New quotation (saves as draft — one number per opportunity)'}
        </div>
        {mode !== 'revise' && (
          <button type="button" className="btn primary" disabled={saving} onClick={() => trySave({ asDraft: true })}>
            {saving ? 'Saving…' : (mode === 'edit-draft' ? 'Save draft' : 'Save as draft')}
          </button>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
        <div>
          <MiniLabel>Validity date *</MiniLabel>
          <input className="input" type="date" value={form.validity_date || ''} onChange={e => setForm({ ...form, validity_date: e.target.value })} style={red(missValidity || missValidityAfter)} />
        </div>
        <div>
          <MiniLabel>Delivery TAT *</MiniLabel>
          <input className="input" value={form.delivery_tat || ''} onChange={e => setForm({ ...form, delivery_tat: e.target.value })} placeholder="e.g. 2–3 weeks" style={red(missTat)} />
        </div>
        <div>
          <MiniLabel>Payment terms *</MiniLabel>
          <input className="input" value={form.payment_terms || ''} onChange={e => setForm({ ...form, payment_terms: e.target.value })} style={red(missPay)} />
        </div>
        <div>
          <MiniLabel>Delivery location *</MiniLabel>
          <input className="input" value={form.delivery_location || ''} onChange={e => setForm({ ...form, delivery_location: e.target.value })} style={red(missLoc)} />
        </div>
        <div>
          <MiniLabel>Transportation *</MiniLabel>
          <select className="input" value={transportMode} onChange={e => setTransportMode(e.target.value)} style={red(missTransport)}>
            <option value="">—</option>
            <option value="free">Free</option>
            <option value="chargeable">Chargeable</option>
          </select>
        </div>
      </div>

      {tried && problems.length > 0 && (
        <div style={{ margin: '0 0 12px', padding: '10px 12px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#991b1b', fontSize: 13 }}>
          <strong>Cannot save. Missing or invalid:</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            {problems.map(p => <li key={p}>{p}</li>)}
          </ul>
        </div>
      )}

      {mode === 'revise' && (
        <div style={{ marginBottom: 12 }}>
          <MiniLabel>Revision reason * (required to save next version)</MiniLabel>
          <input className="input" value={form.revision_reason || ''} onChange={e => setForm({ ...form, revision_reason: e.target.value })} placeholder="What changed" style={red(missReason)} />
        </div>
      )}

      <div style={{ marginBottom: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={addProduct}>+ Product</button>
        <button type="button" className="btn" onClick={() => addCharge('freight')}>+ Charge</button>
      </div>

      {products.map((prod, pi) => {
        const upgrades = items.filter(it => it.line_type === 'upgrade' && String(it.parent_id) === String(prod.id))
        const g = groupRollup(prod, items)
        const tones = ['#eff6ff', '#f0fdf4', '#fff7ed', '#faf5ff', '#f0fdfa', '#fef2f2']
        const borders = ['#3b82f6', '#16a34a', '#ea580c', '#9333ea', '#0d9488', '#dc2626']
        return (
          <div key={prod.id} style={{ border: '1px solid ' + borders[pi % borders.length], borderLeft: '5px solid ' + borders[pi % borders.length], borderRadius: 8, padding: 10, marginBottom: 10, background: tones[pi % tones.length] }}>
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
            <div style={{ marginBottom: 8 }}>
              <MiniLabel>Description / specification</MiniLabel>
              <textarea className="input" rows={2} value={prod.specification || ''} placeholder="Full product details"
                onChange={e => setItem(prod.id, 'specification', e.target.value)}
                onInput={e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 280) + 'px' }}
                style={{ resize: 'vertical', minHeight: 56, overflow: 'hidden' }} />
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
                <MiniLabel>% Markup (after min) *</MiniLabel>
                <input className="input" type="number" value={prod.margin_pct ?? ''} onChange={e => applyGroupMargin(prod.id, e.target.value)} style={red(tried && (prod.product_name || '').trim() && !(Number(prod.margin_pct) > 0))} />
              </div>
              <div>
                <MiniLabel>Customer rate</MiniLabel>
                <input className="input" type="number" value={prod.customer_price ?? ''} onChange={e => setGroupCustomer(prod.id, e.target.value)} />
              </div>
              <div>
                <MiniLabel>GST %</MiniLabel>
                <input className="input" type="number" placeholder="18" value={prod.gst_pct ?? ''} onChange={e => setItem(prod.id, 'gst_pct', e.target.value)} />
              </div>
            </div>
            <div style={{ marginTop: 6, fontSize: 12, color: '#334155' }}>
              Package transfer ₹{(g.transferTotal || 0).toLocaleString('en-IN')}
              {' '}= (base ₹{Number(prod.transfer_price || 0).toLocaleString('en-IN')}
              {upgrades.length ? ' + ' + upgrades.map(u => '₹' + Number(u.transfer_price || 0).toLocaleString('en-IN')).join(' + ') : ''})
              × {Number(prod.quantity) || 1}
              {' '}· Customer ₹{(g.customerTotal || 0).toLocaleString('en-IN')}
            </div>
            <div style={{ marginTop: 8, display: 'flex', gap: 8 }}>
              <button type="button" className="btn" style={{ fontSize: 12 }} onClick={() => addUpgrade(prod.id)}>+ Upgrade / sub-item</button>
              <button type="button" className="btn" style={{ fontSize: 12, color: '#b91c1c' }} onClick={() => removeItem(prod.id)}>Remove</button>
            </div>
            {upgrades.map(up => (
              <div key={up.id} style={{ marginTop: 8, marginLeft: 12, padding: 8, background: '#fff', border: '1px dashed #cbd5e1', borderRadius: 6 }}>
                <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>Qty follows base · {Number(prod.quantity) || 1} (same config for every unit)</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr', gap: 8, marginBottom: 6 }}>
                  <div>
                    <MiniLabel>Upgrade / sub-item name</MiniLabel>
                    <input className="input" placeholder="Name" value={up.product_name || ''} onChange={e => setItem(up.id, 'product_name', e.target.value)} />
                  </div>
                  <div>
                    <MiniLabel>Vendor</MiniLabel>
                    <VendorSelect value={up.vendor || ''} onChange={v => setItem(up.id, 'vendor', v)} />
                  </div>
                  <div>
                    <MiniLabel>Description</MiniLabel>
                    <textarea className="input" rows={1} placeholder="Description" value={up.specification || ''} onChange={e => setItem(up.id, 'specification', e.target.value)} onInput={e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px' }} style={{ resize: 'vertical', minHeight: 36, overflow: 'hidden' }} />
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr auto', gap: 8, alignItems: 'end' }}>
                  <div>
                    <MiniLabel>Transfer price</MiniLabel>
                    <input className="input" type="number" placeholder="TP" value={up.transfer_price ?? ''} onChange={e => setItem(up.id, 'transfer_price', e.target.value)} />
                  </div>
                  <div>
                    <MiniLabel>Std markup %</MiniLabel>
                    <input className="input" type="number" placeholder="%" value={up.margin_pct ?? ''} onChange={e => setItem(up.id, 'margin_pct', e.target.value)} />
                  </div>
                  <div>
                    <MiniLabel>Sell</MiniLabel>
                    <input className="input" type="number" placeholder="Sell" value={up.customer_price ?? ''} onChange={e => setUpgradeSell(up.id, e.target.value)} />
                  </div>
                  <button type="button" className="btn" style={{ fontSize: 11, color: '#b91c1c' }} onClick={() => removeItem(up.id)}>×</button>
                </div>
              </div>
            ))}
          </div>
        )
      })}

      {items.filter(it => it.line_type === 'charge').map(ch => (
        ch.charge_kind === 'transport' ? (
          <div key={ch.id} style={{ border: '1px solid #fdba74', borderRadius: 8, padding: 10, marginBottom: 8, background: '#fff7ed' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr 1fr 1fr auto', gap: 8 }}>
              <input className="input" placeholder="Freight charges" value={ch.product_name || ''} onChange={e => setItem(ch.id, 'product_name', e.target.value)} />
              <input className="input" type="number" placeholder="Transfer price" value={ch.transfer_price ?? ''} onChange={e => {
                const tp = Number(e.target.value) || 0
                const m = ch.margin_pct === '' || ch.margin_pct == null ? null : Number(ch.margin_pct)
                const sell = m == null || Number.isNaN(m) || tp <= 0 ? ch.customer_price : Math.round(tp * (1 + m / 100) * 100) / 100
                setForm(f => ({ ...f, items: f.items.map(it => it.id === ch.id ? { ...it, transfer_price: e.target.value, customer_price: sell } : it) }))
              }} />
              <input className="input" type="number" placeholder="Markup %" value={ch.margin_pct ?? ''} onChange={e => {
                const tp = Number(ch.transfer_price) || 0
                const raw = e.target.value
                const m = raw === '' ? null : Number(raw)
                const sell = m == null || Number.isNaN(m) || tp <= 0 ? ch.customer_price : Math.round(tp * (1 + m / 100) * 100) / 100
                setForm(f => ({ ...f, items: f.items.map(it => it.id === ch.id ? { ...it, margin_pct: raw, customer_price: sell } : it) }))
              }} />
              <input className="input" type="number" placeholder="Customer price" value={ch.customer_price ?? ''} onChange={e => setItem(ch.id, 'customer_price', e.target.value)} />
              <button type="button" className="btn" style={{ color: '#b91c1c' }} onClick={() => removeItem(ch.id)}>×</button>
            </div>
          </div>
        ) : (
          <div key={ch.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 10, marginBottom: 8, display: 'grid', gridTemplateColumns: '2fr 1fr auto', gap: 8 }}>
            <input className="input" placeholder="Charge name" value={ch.product_name || ''} onChange={e => setItem(ch.id, 'product_name', e.target.value)} />
            <input className="input" type="number" placeholder="Amount" value={ch.customer_price ?? ''} onChange={e => setItem(ch.id, 'customer_price', e.target.value)} />
            <input className="input" type="number" placeholder="GST % (18)" value={ch.gst_pct ?? ''} onChange={e => setItem(ch.id, 'gst_pct', e.target.value)} />
            <button type="button" className="btn" style={{ color: '#b91c1c' }} onClick={() => removeItem(ch.id)}>×</button>
          </div>
        )
      ))}

      <div style={{
        position: 'fixed', bottom: 12, left: 12, right: 12, zIndex: 120, fontSize: 13, padding: '12px 16px',
        background: '#fffbeb', borderRadius: 12, border: '2px solid #f59e0b',
        boxShadow: '0 8px 28px rgba(15,23,42,0.22)', maxWidth: 920, margin: '0 auto',
        display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center',
      }}>
        <div>
          <strong style={{ color: '#92400e' }}>Quotation summary</strong>
          <span style={{ color: '#a16207' }}> · updates as you type</span>
        </div>
        <div style={{ fontWeight: 800, color: '#0f172a' }}>
          Transfer ₹{Math.round(transferTotal).toLocaleString('en-IN')}
          <span style={{ margin: '0 10px', color: '#fcd34d' }}>|</span>
          Customer ₹{Math.round(customerTotal).toLocaleString('en-IN')}
          <span style={{ margin: '0 10px', color: '#fcd34d' }}>|</span>
          Margin ₹{Math.round(gross).toLocaleString('en-IN')} ({Number.isFinite(marginPct) ? marginPct.toFixed(1) : '—'}%)
        </div>
      </div>
      <div style={{ height: 96 }} />

      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        {mode === 'revise' ? (
          <>
            <button type="button" className="btn" disabled={saving} onClick={() => trySave({ asDraft: true })}>
              {saving ? 'Saving…' : 'Save as draft'}
            </button>
            <button type="button" className="btn primary" disabled={saving} onClick={() => trySave({ asDraft: false })}>
              {saving ? 'Saving…' : 'Save as next version'}
            </button>
          </>
        ) : (
          <button type="button" className="btn primary" disabled={saving} onClick={() => trySave({ asDraft: true })}>
            {saving ? 'Saving…' : (mode === 'edit-draft' ? 'Save draft' : 'Save as draft')}
          </button>
        )}
      </div>
    </div>
  )
}
