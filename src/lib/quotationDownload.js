import { formatQuotePrintHtml } from './quotationPrintHtml'
import { customerQuoteNo } from './quotationMath'
import { getQuoteLogoUrl } from './brandLogo'

/**
 * A4 PDF export.
 * Payment + partners are forced onto a clean page start so they never
 * appear twice (partial on one page, full on the next).
 * Partners image is not stretched (contain, auto width).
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
    iframe.style.cssText = 'width:794px;height:1123px;border:0;'
    host.appendChild(iframe)
    const doc = iframe.contentDocument || iframe.contentWindow.document
    doc.open()
    doc.write(html)
    doc.close()

    await new Promise((resolve) => {
      const imgs = Array.from(doc.images || [])
      if (!imgs.length) {
        setTimeout(resolve, 220)
        return
      }
      let left = imgs.length
      const done = () => {
        left -= 1
        if (left <= 0) setTimeout(resolve, 180)
      }
      imgs.forEach((img) => {
        if (img.complete) done()
        else {
          img.onload = done
          img.onerror = done
        }
      })
      setTimeout(resolve, 3200)
    })

    // Content width 794px → A4 height in CSS px (full page, before PDF margins)
    const PAGE_H = Math.round(794 * (297 / 210)) // ≈ 1123

    function forceBlockToPageStart(el) {
      if (!el) return
      const top = el.getBoundingClientRect().top - doc.body.getBoundingClientRect().top + doc.body.scrollTop
      const posOnPage = ((top % PAGE_H) + PAGE_H) % PAGE_H
      // Already near top of a page — leave it
      if (posOnPage < 16) return
      const pad = PAGE_H - posOnPage
      const spacer = doc.createElement('div')
      spacer.setAttribute('data-pdf-spacer', '1')
      spacer.style.cssText = 'height:' + pad + 'px;width:100%;margin:0;padding:0;border:0;overflow:hidden;'
      el.parentNode.insertBefore(spacer, el)
    }

    // Payment + partners must never straddle — always start on a fresh page
    const keep = doc.querySelector('.keep-block') || doc.querySelector('.pay-block')
    forceBlockToPageStart(keep)

    // Keep totals and signature whole when near the bottom
    ;['.totals', '.foot'].forEach((sel) => {
      const el = doc.querySelector(sel)
      if (!el) return
      const top = el.getBoundingClientRect().top - doc.body.getBoundingClientRect().top + doc.body.scrollTop
      const posOnPage = ((top % PAGE_H) + PAGE_H) % PAGE_H
      const spaceLeft = PAGE_H - posOnPage
      if (el.offsetHeight + 20 > spaceLeft && posOnPage > 20) {
        forceBlockToPageStart(el)
      }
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

    const canvas = await html2canvas(doc.body, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 794,
      imageTimeout: 5000,
      onclone: (clonedDoc) => {
        try {
          const b = clonedDoc.body
          if (b) {
            b.style.webkitFontSmoothing = 'antialiased'
            b.style.textRendering = 'geometricPrecision'
          }
        } catch (_) {}
      },
    })

    const imgData = canvas.toDataURL('image/jpeg', 0.92)
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
    const pageW = pdf.internal.pageSize.getWidth()
    const pageH = pdf.internal.pageSize.getHeight()
    const margin = 8
    const imgW = pageW - margin * 2
    const imgH = (canvas.height * imgW) / canvas.width
    let heightLeft = imgH
    let position = margin
    pdf.addImage(imgData, 'JPEG', margin, position, imgW, imgH, undefined, 'FAST')
    heightLeft -= pageH - margin * 2
    while (heightLeft > 1) {
      position = margin - (imgH - heightLeft)
      pdf.addPage()
      pdf.addImage(imgData, 'JPEG', margin, position, imgW, imgH, undefined, 'FAST')
      heightLeft -= pageH - margin * 2
    }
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
