// Fetch a public company page and extract draft fields. No login sites.
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  if (req.method === 'OPTIONS') return res.status(200).end()
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' })

  const url = String(req.body?.url || '').trim()
  if (!url || !/^https?:\/\//i.test(url)) {
    return res.status(400).json({ error: 'A full http(s) URL is required' })
  }

  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 12000)
    const r = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0 HexagonB2B-Research', Accept: 'text/html' },
      redirect: 'follow',
    })
    clearTimeout(t)
    if (!r.ok) return res.status(200).json({ ok: false, error: 'Site returned ' + r.status, url })
    const html = await r.text()
    const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    const title = (html.match(/<title[^>]*>([^<]+)<\/title>/i) || [])[1] || ''
    const desc = (html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) || [])[1]
      || (html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i) || [])[1]
      || ''
    const emails = [...new Set((text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []).map(e => e.toLowerCase()))].slice(0, 8)
    const phones = [...new Set((text.match(/(?:\+91[\s-]?)?[6-9]\d{9}|\b0\d{2,4}[\s-]?\d{6,8}\b/g) || []))].slice(0, 8)
    const gst = (text.match(/\b\d{2}[A-Z]{5}\d{4}[A-Z]\d[A-Z\d]Z[A-Z\d]\b/) || [])[0] || ''
    const cin = (text.match(/\b[UL]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}\b/) || [])[0] || ''

    return res.status(200).json({
      ok: true,
      url,
      title: title.trim(),
      description: desc.trim(),
      emails,
      phones,
      gst,
      cin,
      snippet: text.slice(0, 1500),
    })
  } catch (e) {
    return res.status(200).json({ ok: false, error: e.name === 'AbortError' ? 'Timed out' : (e.message || 'Could not fetch'), url })
  }
}
