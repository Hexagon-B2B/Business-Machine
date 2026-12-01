import {
  quoteGroups, lineCustomerTotal, customerQuoteNo, DEFAULT_TAX_PCT,
} from './quotationMath'

function formatDisplayDate(iso) {
  if (!iso) return '—'
  const raw = String(iso).slice(0, 10)
  const d = new Date(raw + 'T12:00:00')
  if (Number.isNaN(d.getTime())) return String(iso)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear()
}

export function formatQuotePrintHtml(quote, opts = {}) {
  if (!quote) return ''
  const items = quote.quotation_items || []
  const groups = quoteGroups(items)
  const signatory = opts.signatory || {
    name: 'Praveen Barthur', title: 'Hexagon B2B Solutions', phone: '9035698889',
    email: 'praveen@hexagonb2b.com', company: 'Hexagon B2B Solutions',
    tagline: 'IT Infrastructure | Security | Networking | Managed Services',
  }
  function resolveAssetUrl(u) {
    if (!u) return ''
    const s = String(u)
    if (s.startsWith('data:') || s.startsWith('http://') || s.startsWith('https://') || s.startsWith('blob:')) return s
    try { return new URL(s, typeof window !== 'undefined' ? window.location.origin : 'https://hexagon-b2b-os.vercel.app').href } catch (_) { return s }
  }
  const logo = resolveAssetUrl(opts.logoDataUrl || '')
  const partners = resolveAssetUrl(opts.partnersDataUrl || '')
  const companyName = opts.companyName || 'Customer'
  const companyCity = opts.companyCity || ''
  const attentionTo = opts.attentionTo || ''
  const oppName = opts.opportunityName || ''
  const deliveryLocation = opts.deliveryLocation || quote.delivery_location || quote.delivery_loc || ''
  const qno = customerQuoteNo(quote)
  const dated = formatDisplayDate(quote.sent_at || quote.updated_at || quote.created_at || new Date().toISOString())
  const validityDisp = formatDisplayDate(quote.validity_date)
  function esc(s) {
    return String(s ?? '')
      .replace(/&/g, '&' + 'amp;')
      .replace(/</g, '&' + 'lt;')
      .replace(/>/g, '&' + 'gt;')
      .replace(/"/g, '&' + 'quot;')
  }
  let sl = 0
  let bodyRows = ''
  function rowClass() {
    return (sl % 2 === 1) ? 'item-row item-a' : 'item-row item-b'
  }
  for (const g of groups.filter(x => !x.isOptional)) {
    sl += 1
    const rate = g.unitCustomer != null ? g.unitCustomer : (g.qty ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
    const name = (g.base.product_name || 'Product').trim()
    const spec = [g.base.brand, g.base.specification].filter(Boolean).join(' · ')
    const extras = (g.upgrades || []).map(u => (u.product_name || '').trim()).filter(Boolean)
    bodyRows += '<tr class="' + rowClass() + '"><td class="col-sl">' + sl + '</td><td class="col-desc"><div class="pname">' + esc(name) + '</div>'
    if (spec) bodyRows += '<div class="pspec">' + esc(spec) + '</div>'
    if (extras.length) bodyRows += '<div class="pinc">Incl: ' + esc(extras.join(', ')) + '</div>'
    bodyRows += '</td><td class="col-qty">' + (g.qty || 1) + '</td><td class="col-rate">' + Number(rate).toLocaleString('en-IN') + '</td><td class="col-amt">' + Number(g.customerTotal || 0).toLocaleString('en-IN') + '</td></tr>'
  }
  const optionalGroups = groups.filter(x => x.isOptional)
  if (optionalGroups.length) {
    bodyRows += '<tr class="sec"><td colspan="5">Optional items</td></tr>'
    for (const g of optionalGroups) {
      sl += 1
      const rate = g.unitCustomer != null ? g.unitCustomer : (g.qty ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
      const name = (g.base.product_name || 'Product').trim()
      bodyRows += '<tr class="' + rowClass() + '"><td class="col-sl">' + sl + '</td><td class="col-desc"><div class="pname">' + esc(name) + ' <span class="opt">(optional)</span></div></td><td class="col-qty">' + (g.qty || 1) + '</td><td class="col-rate">' + Number(rate).toLocaleString('en-IN') + '</td><td class="col-amt">' + Number(g.customerTotal || 0).toLocaleString('en-IN') + '</td></tr>'
    }
  }
  for (const c of items.filter(it => it.line_type === 'charge')) {
    sl += 1
    const amt = lineCustomerTotal(c)
    bodyRows += '<tr class="' + rowClass() + '"><td class="col-sl">' + sl + '</td><td class="col-desc"><div class="pname">' + esc(c.product_name || c.charge_kind || 'Charge') + '</div></td><td class="col-qty">' + (Number(c.quantity) || 1) + '</td><td class="col-rate">' + Number(c.customer_price || 0).toLocaleString('en-IN') + '</td><td class="col-amt">' + Number(amt).toLocaleString('en-IN') + '</td></tr>'
  }
  let total = 0
  for (const g of groups) total += Number(g.customerTotal) || 0
  for (const c of items.filter(it => it.line_type === 'charge')) total += lineCustomerTotal(c)
  total = Math.round(total * 100) / 100

  const tcHtml =
    '<div class="tc-block"><h3>Terms &amp; Conditions</h3><ol class="tc-list">' +
    '<li><strong>Validity:</strong> This quotation is valid for the period stated above, unless withdrawn earlier by written notice.</li>' +
    '<li><strong>Prices:</strong> Prices are in INR and exclusive of applicable taxes unless stated otherwise. Taxes will be charged extra as per prevailing rates.</li>' +
    '<li><strong>PO &amp; Acceptance:</strong> A firm PO quoting the HEXAGON B2B SOLUTIONS quotation reference is required for order processing, along with complete Bill To/Ship To, GST/PAN and contact details.</li>' +
    '<li><strong>Delivery:</strong> Delivery timelines are indicative and subject to OEM/vendor stock and logistics. Risk passes on delivery to the carrier or customer location as agreed.</li>' +
    '<li><strong>Payment:</strong> As per payment terms stated in this quotation. Delayed payment may attract interest and/or hold on support/services.</li>' +
    '<li><strong>Warranty:</strong> Manufacturer/OEM warranty applies as offered by the OEM unless a separate Hexagon warranty is expressly stated in writing.</li>' +
    '<li><strong>Compatibility:</strong> Products/solutions are supplied as per the customer’s specified requirement. HEXAGON B2B SOLUTIONS shall not be responsible for incompatibility arising from customer requirements or third-party products.</li>' +
    '<li><strong>Returns:</strong> Returns are subject to OEM policy and prior written approval. Opened software licenses are non-returnable.</li>' +
    '<li><strong>Ownership:</strong> Goods/materials/licenses remain the property of HEXAGON B2B SOLUTIONS until full payment of the applicable invoice.</li>' +
    '<li><strong>Terms:</strong> In case of conflict, the T&amp;C stated in this quotation shall prevail unless otherwise agreed and accepted in writing by HEXAGON B2B SOLUTIONS.</li>' +
    '<li><strong>Force Majeure:</strong> HEXAGON B2B SOLUTIONS shall not be liable for delays/non-performance due to circumstances beyond its reasonable control, including OEM/vendor delays, government restrictions, natural calamities, strikes, war or other force majeure events.</li>' +
    '<li><strong>Jurisdiction:</strong> All disputes are subject to Mysuru, Karnataka jurisdiction.</li>' +
    '</ol></div>'

  const payHtml =
    '<div class="pay-block"><h3>Payment Information</h3><div class="pay-grid">' +
    '<div><span class="k">Account Name</span><span class="v">HEXAGON B2B SOLUTIONS</span></div>' +
    '<div><span class="k">Bank</span><span class="v">Canara Bank</span></div>' +
    '<div><span class="k">A/C No.</span><span class="v">125006947288</span></div>' +
    '<div><span class="k">IFSC</span><span class="v">CNRB0000566</span></div>' +
    '<div><span class="k">SWIFT</span><span class="v">CNRBINBBJLM</span></div>' +
    '<div><span class="k">Bank Address</span><span class="v">No. 6, Ganga Temple Road, Jayalakshmipuram, Mysuru – 570012</span></div>' +
    '</div><div class="pay-note">Remittance Advice: Please email payment/remittance details to <strong>info@hexagonb2b.com</strong>, quoting the relevant invoice number.</div></div>'
  const partnersHtml = partners
    ? '<div class="partners"><div class="partners-label">Trusted Technology Partners — Enquire with us for these Services</div>' +
      '<img src="' + partners + '" alt="Trusted Technology Partners"/></div>'
    : ''
  const css =
    'body{font-family:Inter,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a;margin:0;padding:18px 28px 28px;font-size:12.5px;line-height:1.45;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;background:#fff}' +
    '.doc{max-width:740px;margin:0 auto}' +
    '.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:14px;border-bottom:2px solid #0f172a;padding-bottom:12px}' +
    '.logo-wrap{flex:0 0 auto;max-width:400px;max-height:118px}' +
    '.logo-wrap img,.logo{max-width:400px;max-height:118px;width:auto;height:auto;object-fit:contain;object-position:left center;display:block}' +
    '.doc-title{text-align:right;flex:0 0 auto}' +
    '.doc-title .label{font-size:9px;letter-spacing:.14em;font-weight:700;color:#64748b;text-transform:uppercase}' +
    '.doc-title h1{margin:2px 0 0;font-size:20px;letter-spacing:.04em;font-weight:800}' +
    '.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;margin-bottom:12px}' +
    '.box{border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;background:#f8fafc}' +
    '.box h3{margin:0 0 5px;font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#64748b;font-weight:700}' +
    '.box .v{font-size:13px;font-weight:700;line-height:1.3}' +
    '.terms{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:12px}' +
    '.term{border:1px solid #e2e8f0;border-radius:6px;padding:7px 9px;background:#fff}' +
    '.term label{display:block;font-size:8px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#64748b;margin-bottom:3px}' +
    '.term .tv{font-size:12.5px;font-weight:700;color:#0f172a;word-break:break-word;line-height:1.35}' +
    '.term.term-loc{background:#f0f9ff;border-color:#bae6fd}' +
    '.term.term-loc .tv{font-size:13px;font-weight:800;color:#0c4a6e}' +
    'table.items{width:100%;border-collapse:separate;border-spacing:0;margin-top:2px;table-layout:fixed}' +
    'table.items th{background:#e2e8f0;text-align:left;padding:9px 8px;font-size:10px;font-weight:700;border-bottom:2px solid #94a3b8;color:#1e293b}' +
    'table.items th.col-qty,table.items th.col-rate,table.items th.col-amt{text-align:right}' +
    'table.items td{padding:10px 8px;vertical-align:top;font-size:12.5px}' +
    'tr.item-row{page-break-inside:avoid;break-inside:avoid}' +
    'tr.item-a{background:#ffffff}' +
    'tr.item-a td{border-bottom:1px solid #cbd5e1}' +
    'tr.item-a td.col-sl{border-left:3px solid #94a3b8;color:#334155;font-weight:700}' +
    'tr.item-b{background:#f1f5f9}' +
    'tr.item-b td{border-bottom:1px solid #cbd5e1}' +
    'tr.item-b td.col-sl{border-left:3px solid #64748b;color:#334155;font-weight:700}' +
    '.col-sl{width:40px;text-align:center}' +
    '.col-desc{width:auto;text-align:left}' +
    '.col-qty{width:48px;text-align:right;white-space:nowrap}' +
    '.col-rate{width:100px;text-align:right;white-space:nowrap}' +
    '.col-amt{width:110px;text-align:right;white-space:nowrap;font-weight:600}' +
    '.pname{font-weight:600;color:#0f172a}' +
    '.pspec{font-size:10.5px;color:#475569;margin-top:2px}' +
    '.pinc{font-size:10.5px;color:#64748b;margin-top:3px}' +
    '.sec td{background:#f1f5f9;font-weight:700;font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:#475569}' +
    '.opt{font-size:10px;color:#64748b;font-weight:600}' +
    '.totals{margin-top:12px;margin-left:auto;width:280px;page-break-inside:avoid;break-inside:avoid}' +
    '.totals div{display:flex;justify-content:space-between;padding:3px 0;font-size:12px}' +
    '.totals .grand{font-weight:800;font-size:14px;border-top:2px solid #0f172a;margin-top:6px;padding-top:8px}' +
    '.foot{display:flex;justify-content:space-between;margin-top:20px;gap:20px;page-break-inside:avoid;break-inside:avoid}' +
    '.sig{text-align:right}' +
    '.muted{color:#64748b;font-size:10.5px;margin-top:6px}' +
    '.tc-block{margin-top:28px;padding-top:8px;page-break-inside:avoid;break-inside:avoid}' +
    '.tc-block h3,.pay-block h3{margin:0 0 8px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;border-bottom:1px solid #0f172a;padding-bottom:4px;font-weight:800;page-break-after:avoid}' +
    '.tc-list{margin:0;padding-left:16px;font-size:9px;color:#334155;line-height:1.35}' +
    '.tc-list li{margin-bottom:2.5px}' +
    '.keep-block{page-break-inside:avoid;break-inside:avoid}' +
    '.pay-block{margin-top:18px;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;background:#f8fafc;page-break-inside:avoid;break-inside:avoid;-webkit-print-color-adjust:print-color-adjust:exact}' +
    '.pay-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 18px;font-size:11px}' +
    '.pay-grid .k{color:#64748b;display:block;font-size:8.5px;text-transform:uppercase;letter-spacing:.06em;font-weight:700;margin-bottom:1px}' +
    '.pay-grid .v{font-weight:600}' +
    '.pay-note{margin-top:10px;font-size:10.5px;color:#475569;line-height:1.4}' +
    '.partners{margin-top:18px;text-align:center;page-break-inside:avoid;break-inside:avoid}' +
    '.partners-label{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#475569;margin-bottom:10px}' +
    '.partners img{display:block;margin:8px auto 0;max-width:620px;width:auto;height:auto;max-height:88px;object-fit:contain;object-position:center}'

  return '<!DOCTYPE html><html><head><meta charset="utf-8"/><title>' + esc(qno) + '</title><style>' + css + '</style></head><body><div class="doc">' +
    '<div class="top"><div class="logo-wrap">' + (logo ? '<img class="logo" src="' + logo + '" alt="Hexagon"/>' : '<div style="font-weight:800;font-size:18px">HEXAGON B2B</div>') + '</div>' +
    '<div class="doc-title"><div class="label">Commercial document</div><h1>QUOTATION</h1><div class="muted">Dated ' + esc(dated) + '</div></div></div>' +
    '<div class="meta"><div class="box"><h3>Prepared for</h3><div class="v">' + esc(companyName) + '</div>' +
    (companyCity ? '<div style="margin-top:2px;color:#475569;font-size:11px">' + esc(companyCity) + '</div>' : '') +
    (attentionTo ? '<div style="margin-top:6px;font-size:12.5px"><strong>Kind Attention to:</strong> ' + esc(attentionTo) + '</div>' : '') +
    (oppName ? '<div style="margin-top:3px;color:#64748b;font-size:11px">Ref: ' + esc(oppName) + '</div>' : '') +
    '</div><div class="box"><h3>Quotation details</h3><div><strong>Quote No.:</strong> ' + esc(qno) +
    '</div><div style="margin-top:3px"><strong>Status:</strong> ' + esc((quote.status || 'draft').toUpperCase()) + '</div></div></div>' +
    '<div class="terms">' +
    '<div class="term"><label>Validity</label><div class="tv">' + esc(validityDisp) + '</div></div>' +
    '<div class="term"><label>Delivery TAT</label><div class="tv">' + esc(quote.delivery_tat || '—') + '</div></div>' +
    '<div class="term"><label>Payment terms</label><div class="tv">' + esc(quote.payment_terms || '—') + '</div></div>' +
    '<div class="term term-loc"><label>Delivery location</label><div class="tv">' + esc(deliveryLocation || '—') + '</div></div>' +
    (quote.transport_terms && quote.transport_terms !== 'Free delivery' ? '<div class="term"><label>Transportation</label><div class="tv">' + esc(quote.transport_terms) + '</div></div>' : '') + '</div>' +
    '<table class="items"><thead><tr><th class="col-sl">SL</th><th class="col-desc">Description</th><th class="col-qty">Qty</th><th class="col-rate">Unit rate (₹)</th><th class="col-amt">Amount (₹)</th></tr></thead><tbody>' +
    bodyRows + '</tbody></table>' +
    '<div class="totals"><div><span>Subtotal (ex-tax)</span><span>₹ ' + total.toLocaleString('en-IN') + '</span></div>' +
    '<div class="grand"><span>Quoted value</span><span>₹ ' + total.toLocaleString('en-IN') + '</span></div></div>' +
    (quote.revision_reason ? '<div style="margin-top:12px"><strong>Revision</strong><div class="muted">' + esc(quote.revision_reason) + '</div></div>' : '') +
    '<div class="foot"><div><div>For ' + esc(companyName) + '</div><div class="muted" style="margin-top:28px">Authorised signatory</div></div>' +
    '<div class="sig"><div>For ' + esc(signatory.company) + '</div><div style="font-weight:700;margin-top:6px">' + esc(signatory.name) + '</div>' +
    '<div>' + esc(signatory.title) + '</div><div>M: ' + esc(signatory.phone) + '</div><div>' + esc(signatory.email) + '</div></div></div>' +
    tcHtml + '<div class="keep-block">' + payHtml + partnersHtml + '</div>' +
    '<div class="doc-footer-note muted" style="margin-top:12px;text-align:center">This is a computer-generated quotation from Hexagon B2B Solutions.</div>' +
    '</div></body></html>'
}
