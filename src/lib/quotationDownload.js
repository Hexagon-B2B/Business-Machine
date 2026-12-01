import { formatQuotePrintHtml } from './quotationPrintHtml'
import { customerQuoteNo } from './quotationMath'
import { getQuoteLogoUrl } from './brandLogo'

/**
 * Professional A4 quotation PDF.
 * Pass 1: main body (header → T&C). Pass 2: payment + partners on a clean last page.
 * Avoids blank middle pages and cut/duplicated payment blocks.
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
      if (!imgs.length) {
        setTimeout(resolve, 250)
        return
      }
      let left = imgs.length
      const done = () => {
        left -= 1
        if (left <= 0) setTimeout(resolve, 200)
      }
      imgs.forEach((img) => {
        if (img.complete) done()
        else {
          img.onload = done
          img.onerror = done
        }
      })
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

    // --- Pass 1: main quote (hide payment/partners) ---
    if (keep) keep.style.display = 'none'
    if (footerNote) footerNote.style.display = 'none'
    const canvasMain = await html2canvas(doc.body, captureOpts)

    // --- Pass 2: payment + partners only (clean last page) ---
    let canvasPay = null
    if (keep) {
      const docEl = doc.querySelector('.doc')
      const children = docEl ? Array.from(docEl.children) : []
      children.forEach((el) => {
        if (el !== keep) el.style.display = 'none'
      })
      keep.style.display = ''
      keep.style.marginTop = '8px'
      if (footerNote) {
        footerNote.style.display = ''
      }
      canvasPay = await html2canvas(doc.body, captureOpts)
    }

    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 10

    function addCanvasPages(canvas, { startNewPage } = { startNewPage: false }) {
      if (!canvas || canvas.width < 2) return
      const imgData = canvas.toDataURL('image/jpeg', 0.93)
      const imgW = pageW - margin * 2
      const imgH = (canvas.height * imgW) / canvas.width
      const usableH = pageH - margin * 2

      if (startNewPage) pdf.addPage()

      if (imgH <= usableH + 0.5) {
        pdf.addImage(imgData, 'JPEG', margin, margin, imgW, imgH, undefined, 'FAST')
        return
      }

      let heightLeft = imgH
      let position = margin
      pdf.addImage(imgData, 'JPEG', margin, position, imgW, imgH, undefined, 'FAST')
      heightLeft -= usableH
      while (heightLeft > 1) {
        position = margin - (imgH - heightLeft)
        pdf.addPage()
        pdf.addImage(imgData, 'JPEG', margin, position, imgW, imgH, undefined, 'FAST')
        heightLeft -= usableH
      }
    }

    addCanvasPages(canvasMain, { startNewPage: false })
    if (canvasPay) addCanvasPages(canvasPay, { startNewPage: true })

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
