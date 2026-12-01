import { formatQuotePrintHtml } from './quotationPrintHtml'
import { customerQuoteNo } from './quotationMath'
import { getQuoteLogoUrl } from './brandLogo'

/**
 * Professional A4 quotation PDF.
 * - Main body is captured once.
 * - Page breaks are calculated from actual row / block positions so no line item is ever cut mid-row.
 * - Payment + partners go on a clean last page.
 */
export async function downloadQuotePdf(quote, opts = {}) {
  const merged = {
    ...opts,
    logoDataUrl:
      opts.logoDataUrl && String(opts.logoDataUrl).startsWith('data:')
        ? opts.logoDataUrl
        : (getQuoteLogoUrl() || opts.logoDataUrl),
  }
  const html = formatQuotePrintHtml(quote, merged)
  if (!html) return { error: { message: 'Nothing to export' } }
  const qno = customerQuoteNo(quote) || 'quotation'
  const safeName = String(qno).replace(/[^\w.\-]+/g, '_') + '.pdf'

  try {
    const host = document.createElement('div')
    host.id = 'hexagon-quote-pdf-host'
    host.setAttribute('aria-hidden', 'true')
    host.style.cssText =
      'position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1;pointer-events:none;opacity:0;'
    document.body.appendChild(host)

    const iframe = document.createElement('iframe')
    iframe.style.cssText = 'width:794px;min-height:1123px;border:0;background:#fff;'
    host.appendChild(iframe)
    const doc = iframe.contentDocument || iframe.contentWindow.document
    doc.open()
    doc.write(html)
    doc.close()

    await new Promise((resolve) => {
      const imgs = Array.from(doc.images || [])
      if (!imgs.length) { setTimeout(resolve, 250); return }
      let left = imgs.length
      const done = () => { left -= 1; if (left <= 0) setTimeout(resolve, 200) }
      imgs.forEach((img) => { if (img.complete) done(); else { img.onload = done; img.onerror = done } })
      setTimeout(resolve, 3500)
    })

    if (!window.__hexagonPdfLibs) {
      const [hcMod, jpMod] = await Promise.all([
        import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm'),
        import('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/+esm'),
      ])
      window.__hexagonPdfLibs = {
        html2canvas: hcMod.default || hcMod,
        jsPDF: jpMod.jsPDF || jpMod.default?.jsPDF || jpMod.default,
      }
    }
    const { html2canvas, jsPDF } = window.__hexagonPdfLibs
    if (!html2canvas || !jsPDF) throw new Error('PDF libraries failed to load')

    const captureOpts = {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 794,
      imageTimeout: 5000,
    }

    const keep = doc.querySelector('.keep-block')
    const footerNote = doc.querySelector('.doc-footer-note')

    // Pass 1: main body only
    if (keep) keep.style.display = 'none'
    if (footerNote) footerNote.style.display = 'none'
    const canvasMain = await html2canvas(doc.body, captureOpts)

    // Collect safe break points from the live DOM (CSS pixels)
    const body = doc.body
    const cssHeight = Math.max(body.scrollHeight, body.offsetHeight)
    const scaleY = canvasMain.height / cssHeight

    function cssTop(el) {
      return el.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop
    }

    // Prefer breaking after these blocks, never inside a row
    const breakAfter = []
    doc.querySelectorAll('tr.item-row, .totals, .foot, .tc-block').forEach((el) => {
      const top = cssTop(el)
      const bottom = top + el.offsetHeight
      breakAfter.push(Math.round(bottom * scaleY))
    })
    const table = doc.querySelector('table.items')
    if (table) {
      const thead = table.querySelector('thead')
      if (thead) breakAfter.push(Math.round((cssTop(thead) + thead.offsetHeight) * scaleY))
    }
    breakAfter.sort((a, b) => a - b)
    const safeCuts = [...new Set(breakAfter)].filter((y) => y > 40 && y < canvasMain.height - 20)

    // Pass 2: payment + partners
    let canvasPay = null
    if (keep) {
      const docEl = doc.querySelector('.doc')
      Array.from(docEl ? docEl.children : []).forEach((el) => {
        if (el !== keep) el.style.display = 'none'
      })
      keep.style.display = ''
      keep.style.marginTop = '12px'
      if (footerNote) footerNote.style.display = ''
      canvasPay = await html2canvas(doc.body, captureOpts)
    }

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 10
    const usableH = pageH - margin * 2

    function addCanvasSmart(canvas, { startNewPage } = { startNewPage: false }) {
      if (!canvas || canvas.width < 2) return
      const imgW = pageW - margin * 2
      const imgH = (canvas.height * imgW) / canvas.width
      const pxPerMm = canvas.height / imgH
      const pagePx = Math.floor(usableH * pxPerMm) - 8

      if (startNewPage) pdf.addPage()

      if (imgH <= usableH + 1) {
        const imgData = canvas.toDataURL('image/jpeg', 0.95)
        pdf.addImage(imgData, 'JPEG', margin, margin, imgW, imgH, undefined, 'FAST')
        return
      }

      const pages = []
      let start = 0
      while (start < canvas.height - 4) {
        let end = Math.min(start + pagePx, canvas.height)
        if (end < canvas.height - 4) {
          let cut = end
          for (let i = safeCuts.length - 1; i >= 0; i--) {
            const c = safeCuts[i]
            if (c > start + 80 && c <= end) {
              cut = c
              break
            }
          }
          end = cut
        }
        pages.push({ start, end })
        start = end
      }

      pages.forEach((p, idx) => {
        if (idx > 0) pdf.addPage()
        const sliceH = p.end - p.start
        const sliceCanvas = document.createElement('canvas')
        sliceCanvas.width = canvas.width
        sliceCanvas.height = sliceH
        const ctx = sliceCanvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height)
        ctx.drawImage(canvas, 0, p.start, canvas.width, sliceH, 0, 0, canvas.width, sliceH)
        const imgData = sliceCanvas.toDataURL('image/jpeg', 0.95)
        const sliceMm = (sliceH / canvas.height) * imgH
        pdf.addImage(imgData, 'JPEG', margin, margin, imgW, sliceMm, undefined, 'FAST')
      })
    }

    addCanvasSmart(canvasMain, { startNewPage: false })
    if (canvasPay) addCanvasSmart(canvasPay, { startNewPage: true })

    pdf.save(safeName)
    try { host.remove() } catch (_) {}
    return { error: null }
  } catch (e) {
    try {
      const host = document.getElementById('hexagon-quote-pdf-host')
      if (host) host.remove()
    } catch (_) {}
    return { error: { message: e?.message || 'PDF export failed' } }
  }
}

export function openQuotePrintWindow(quote, opts = {}) {
  return downloadQuotePdf(quote, opts)
}
