import {
  quoteGroups, lineCustomerTotal, customerQuoteNo, DEFAULT_TAX_PCT, lineGstPct, quoteTaxSummary,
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
    return String(s ?? '').replace(/&/g, '&').replace(/</g, '<').replace(/>/g, '>').replace(/"/g, '"')
  }
  function renderMultiline(s) {
    if (!s) return ''
    return esc(s).replace(/[\r\n]+/g, '<br/>')
  }
  let sl = 0
  let bodyRows = ''
  function rowClass() { return (sl % 2 === 1) ? 'item-row item-a' : 'item-row item-b' }
  for (const g of groups.filter(x => !x.isOptional)) {
    sl += 1
    const rate = g.unitCustomer != null ? g.unitCustomer : (g.qty ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
    const name = (g.base.product_name || 'Product').trim()
    const brand = (g.base.brand || '').trim()
    const spec = (g.base.specification || '').trim()
    const extras = (g.upgrades || []).map(u => (u.product_name || '').trim()).filter(Boolean)
    bodyRows += '<tr class="' + rowClass() + '"><td class="col-sl">' + sl + '</td><td class="col-desc"><div class="pname">' + esc(name) + '</div>'
    if (brand) bodyRows += '<div class="pbrand">' + esc(brand) + '</div>'
    if (spec) bodyRows += '<div class="pspec">' + renderMultiline(spec) + '</div>'
    if (extras.length) bodyRows += '<div class="pinc">Incl: ' + esc(extras.join(', ')) + '</div>'
    bodyRows += '</td><td class="col-qty">' + (g.qty || 1) + '</td><td class="col-rate">' + Number(rate).toLocaleString('en-IN') + '</td><td class="col-gst">' + lineGstPct(g.base) + '%</td><td class="col-amt">' + Number(g.customerTotal || 0).toLocaleString('en-IN') + '</td></tr>'
  }
  const optionalGroups = groups.filter(x => x.isOptional)
  if (optionalGroups.length) {
    bodyRows += '<tr class="sec"><td colspan="5">Optional items</td></tr>'
    for (const g of optionalGroups) {
      sl += 1
      const rate = g.unitCustomer != null ? g.unitCustomer : (g.qty ? Math.round((g.customerTotal / g.qty) * 100) / 100 : 0)
      const name = (g.base.product_name || 'Product').trim()
      bodyRows += '<tr class="' + rowClass() + '"><td class="col-sl">' + sl + '</td><td class="col-desc"><div class="pname">' + esc(name) + ' <span class="opt">(optional)</span></div></td><td class="col-qty">' + (g.qty || 1) + '</td><td class="col-rate">' + Number(rate).toLocaleString('en-IN') + '</td><td class="col-gst">' + lineGstPct(g.base) + '%</td><td class="col-amt">' + Number(g.customerTotal || 0).toLocaleString('en-IN') + '</td></tr>'
    }
  }
  for (const c of items.filter(it => it.line_type === 'charge')) {
    sl += 1
    const amt = lineCustomerTotal(c)
    bodyRows += '<tr class="' + rowClass() + '"><td class="col-sl">' + sl + '</td><td class="col-desc"><div class="pname">' + esc(c.product_name || c.charge_kind || 'Charge') + '</div></td><td class="col-qty">' + (Number(c.quantity) || 1) + '</td><td class="col-rate">' + Number(c.customer_price || 0).toLocaleString('en-IN') + '</td><td class="col-gst">' + lineGstPct(c) + '%</td><td class="col-amt">' + Number(amt).toLocaleString('en-IN') + '</td></tr>'
  }
  let total = 0
  for (const g of groups) total += Number(g.customerTotal) || 0
  for (const c of items.filter(it => it.line_type === 'charge')) total += lineCustomerTotal(c)
  total = Math.round(total * 100) / 100
  const tax = quoteTaxSummary(items)
  const tcHtml = '<div class="tc-block"><h3>Terms & Conditions</h3><ol class="tc-list"><li><strong>Validity:</strong> This quotation is valid for the period stated above, unless withdrawn earlier by written notice.</li><li><strong>Prices:</strong> Prices are in INR and exclusive of applicable taxes unless stated otherwise.</li><li><strong>PO & Acceptance:</strong> A firm PO quoting the HEXAGON B2B SOLUTIONS quotation reference is required.</li><li><strong>Delivery:</strong> Delivery timelines are indicative and subject to OEM/vendor stock and logistics.</li><li><strong>Payment:</strong> As per payment terms stated in this quotation.</li><li><strong>Warranty:</strong> Manufacturer/OEM warranty applies unless a separate Hexagon warranty is stated in writing.</li><li><strong>Jurisdiction:</strong> All disputes are subject to Mysuru, Karnataka jurisdiction.</li></ol></div>'
  const payHtml = '<div class="pay-block"><h3>Payment Information</h3><div class="pay-grid"><div><span class="k">Account Name</span><span class="v">HEXAGON B2B SOLUTIONS</span></div><div><span class="k">Bank</span><span class="v">Canara Bank</span></div><div><span class="k">A/C No.</span><span class="v">125006947288</span></div><div><span class="k">IFSC</span><span class="v">CNRB0000566</span></div><div><span class="k">SWIFT</span><span class="v">CNRBINBBJLM</span></div><div><span class="k">Bank Address</span><span class="v">No. 6, Ganga Temple Road, Jayalakshmipuram, Mysuru – 570012</span></div></div><div class="pay-note">Remittance Advice: Please email payment details to <strong>info@hexagonb2b.com</strong>.</div></div>'
  const partnersHtml = partners ? '<div class="partners"><div class="partners-label">Trusted Technology Partners — Enquire with us for these Services</div><img src="' + partners + '" alt="Trusted Technology Partners"/></div>' : ''
  const css = 'body{font-family:\'Aptos Display\',Aptos,\'Segoe UI\',Calibri,Arial,sans-serif;color:#0f172a;margin:0;padding:16px 24px 22px;font-size:12px;line-height:1.4;background:#fff;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}.doc{max-width:740px;margin:0 auto}.top{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:14px;border-bottom:2px solid #0f172a;padding-bottom:12px}.logo-wrap img,.logo{max-width:400px;max-height:118px;width:auto;height:auto;object-fit:contain;object-position:left center;display:block}.doc-title{text-align:right}.doc-title .label{font-size:9px;letter-spacing:.14em;text-transform:uppercase;color:#64748b;font-weight:700}.doc-title h1{margin:2px 0 0;font-size:22px;font-weight:700;letter-spacing:.04em;color:#0f172a}.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px;margin-bottom:12px}.box{border:1px solid #e2e8f0;border-radius:6px;padding:9px 11px;background:#f8fafc}.box h3{margin:0 0 4px;font-size:9px;letter-spacing:.1em;text-transform:uppercase;color:#64748b;font-weight:700}.box .v{font-size:13px;font-weight:600}.terms{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:12px}.term{border:1px solid #e2e8f0;border-radius:6px;padding:7px 9px;background:#fff}.term label{display:block;font-size:8px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#64748b}.term .tv{font-size:12.5px;font-weight:700}.term.term-loc{background:#f0f9ff;border-color:#bae6fd}table.items{width:100%;border-collapse:separate;border-spacing:0;table-layout:fixed}table.items th{background:#0f172a;color:#f8fafc;text-align:left;padding:8px 8px;font-size:9.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase}table.items th.col-qty,table.items th.col-rate,table.items th.col-gst,table.items th.col-amt{text-align:right}table.items td{padding:10px 8px;vertical-align:top;font-size:12.5px}tr.item-row{page-break-inside:avoid;break-inside:avoid}tr.item-a{background:#ffffff}tr.item-a td{border-bottom:1px solid #cbd5e1}tr.item-b{background:#f1f5f9}tr.item-b td{border-bottom:1px solid #cbd5e1}.col-sl{width:40px;text-align:center}.col-desc{text-align:left}.col-qty{width:48px;text-align:right}.col-rate{width:100px;text-align:right}.col-gst{width:52px;text-align:right}.col-amt{width:110px;text-align:right;font-weight:600}.pname{font-weight:600}.pbrand{font-size:11px;color:#334155;font-weight:500}.pspec{font-size:10.5px;color:#475569;white-space:pre-wrap;line-height:1.45;margin-top:2px;word-break:break-word}.totals{margin-top:12px;margin-left:auto;width:280px;page-break-inside:avoid}.totals div{display:flex;justify-content:space-between;padding:3px 0}.totals .grand{font-weight:700;font-size:13.5px;border-top:2px solid #0f172a;margin-top:6px;padding-top:8px}.totals .tax-sum{margin-top:10px;padding-top:8px;border-top:1px dashed #cbd5e1;font-size:11px;color:#475569}.totals .tax-sum-h{font-size:9px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#64748b;margin-bottom:2px}.foot{display:flex;justify-content:space-between;margin-top:20px;gap:20px;page-break-inside:avoid}.sig{text-align:right}.muted{color:#64748b;font-size:10.5px}.tc-block{margin-top:28px;page-break-inside:avoid}.tc-block h3,.pay-block h3{margin:0 0 8px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;border-bottom:1px solid #0f172a;padding-bottom:4px}.tc-list{margin:0;padding-left:16px;font-size:9px;line-height:1.35}.pay-block{margin-top:16px;border:1px solid #cbd5e1;border-radius:8px;padding:14px 16px;background:#f8fafc;page-break-inside:avoid}.pay-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 18px;font-size:11px}.pay-grid .k{color:#64748b;display:block;font-size:8.5px;text-transform:uppercase;font-weight:700}.pay-grid .v{font-weight:600}.partners{margin-top:18px;text-align:center;page-break-inside:avoid}.partners-label{font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#334155;margin-bottom:12px}.partners img{display:block;margin:10px auto 0;max-width:680px;width:100%;height:auto;max-height:140px;object-fit:contain;object-position:center}'
  return '<!DOCTYPE html><html><head><meta charset="utf-8"/><title>' + esc(qno) + '</title><style>' + css + '</style></head><body><div class="doc">' +
    '<div class="top"><div class="logo-wrap">' + (logo ? '<img class="logo" src="' + logo + '" alt="Hexagon"/>' : '<div style="font-weight:800;font-size:18px">HEXAGON B2B</div>') + '</div>' +
    '<div class="doc-title"><div class="label">Commercial document</div><h1>QUOTATION</h1><div class="muted">Dated ' + esc(dated) + '</div></div></div>' +
    '<div class="meta"><div class="box"><h3>Prepared for</h3><div class="v">' + esc(companyName) + '</div>' + (companyCity ? '<div style="margin-top:2px;color:#475569;font-size:11px">' + esc(companyCity) + '</div>' : '') + (attentionTo ? '<div style="margin-top:6px"><strong>Kind Attention to:</strong> ' + esc(attentionTo) + '</div>' : '') + (oppName ? '<div style="margin-top:3px;color:#64748b;font-size:11px">Ref: ' + esc(oppName) + '</div>' : '') + '</div><div class="box"><h3>Quotation details</h3><div><strong>Quote No.:</strong> ' + esc(qno) + '</div><div style="margin-top:3px"><strong>Status:</strong> ' + esc((quote.status || 'draft').toUpperCase()) + '</div></div></div>' +
    '<div class="terms"><div class="term"><label>Validity</label><div class="tv">' + esc(validityDisp) + '</div></div><div class="term"><label>Delivery TAT</label><div class="tv">' + esc(quote.delivery_tat || '—') + '</div></div><div class="term"><label>Payment terms</label><div class="tv">' + esc(quote.payment_terms || '—') + '</div></div><div class="term term-loc"><label>Delivery location</label><div class="tv">' + esc(deliveryLocation || '—') + '</div></div>' + (quote.transport_terms && quote.transport_terms !== 'Free delivery' ? '<div class="term"><label>Transportation</label><div class="tv">' + esc(quote.transport_terms) + '</div></div>' : '') + '</div>' +
    '<table class="items"><thead><tr><th class="col-sl">SL</th><th class="col-desc">Description</th><th class="col-qty">Qty</th><th class="col-rate">Unit rate (₹)</th><th class="col-gst">GST %</th><th class="col-amt">Amount (ex-tax)</th></tr></thead><tbody>' + bodyRows + '</tbody></table>' +
    '<div class="totals"><div><span>Subtotal (ex-tax)</span><span>₹ ' + tax.subtotal.toLocaleString('en-IN') + '</span></div>' +
    '<div><span>Total tax</span><span>₹ ' + tax.tax.toLocaleString('en-IN') + '</span></div>' +
    '<div class="grand"><span>Total quotation value</span><span>₹ ' + tax.grand.toLocaleString('en-IN') + '</span></div>' +
    '<div class="tax-sum"><div class="tax-sum-h">Tax summary</div>' +
    tax.rates.map(r => '<div><span>GST @ ' + r.pct + '%</span><span>₹ ' + Math.round(r.tax).toLocaleString('en-IN') + '</span></div>').join('') +
    '</div></div>' +
    (quote.revision_reason ? '<div style="margin-top:12px"><strong>Revision</strong><div class="muted">' + esc(quote.revision_reason) + '</div></div>' : '') +
    '<div class="foot"><div><div>For ' + esc(companyName) + '</div><div class="muted" style="margin-top:28px">Authorised signatory</div></div><div class="sig"><div>For ' + esc(signatory.company) + '</div><div style="font-weight:700;margin-top:6px">' + esc(signatory.name) + '</div><div>' + esc(signatory.title) + '</div><div>M: ' + esc(signatory.phone) + '</div><div>' + esc(signatory.email) + '</div></div></div>' +
    tcHtml + '<div class="keep-block" style="page-break-inside:avoid;break-inside:avoid">' + payHtml + partnersHtml + '</div>' +
    '<div class="muted" style="margin-top:12px;text-align:center">This is a computer-generated quotation from Hexagon B2B Solutions.</div></div></body></html>'
}
