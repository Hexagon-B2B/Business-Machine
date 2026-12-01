import { formatQuotePrintHtml } from './quotationPrintHtml'
import { customerQuoteNo } from './quotationMath'
import { getQuoteLogoUrl } from './brandLogo'

/**
 * A4 PDF export. Avoids mid-block cuts (payment / partners) by inserting
 * spacers so keep-blocks start on the next page when they would straddle.
 * Scale 2 + JPEG 0.92 = sharp text without huge files.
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
        if (left <= 0) setTimeout(resolve, 150)
      }
      imgs.forEach((img) => {
        if (img.complete) done()
        else {
          img.onload = done
          img.onerror = done
        }
      })
      setTimeout(resolve, 3000)
    })

    // A4 portrait at 794px content width ≈ 1123px tall (210×297 mm)
    const PAGE_H = 1123
    const SAFE = 24

    function pushIfWouldSplit(el) {
      if (!el) return
      const top = el.offsetTop
      const h = el.offsetHeight
      const posOnPage = top % PAGE_H
      const spaceLeft = PAGE_H - posOnPage
      if (h + SAFE > spaceLeft && posOnPage > SAFE) {
        const spacer = doc.createElement('div')
        spacer.setAttribute('data-pdf-spacer', '1')
        spacer.style.cssText = `height:${Math.max(0, spaceLeft)}px;width:100%;margin:0;padding:0;border:0;`
        el.parentNode.insertBefore(spacer, el)
      }
    }

    const keep =
      doc.querySelector('.keep-block') ||
      doc.querySelector('.pay-block')
    const totals = doc.querySelector('.totals')
    const foot = doc.querySelector('.foot')
    const tc = doc.querySelector('.tc-block')
    pushIfWouldSplit(totals)
    pushIfWouldSplit(foot)
    pushIfWouldSplit(tc)
    pushIfWouldSplit(keep)
    Array.from(doc.querySelectorAll('tr.item-row')).forEach(pushIfWouldSplit)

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
    const margin = 10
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
    try {
      host.remove()
    } catch (_) {}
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
