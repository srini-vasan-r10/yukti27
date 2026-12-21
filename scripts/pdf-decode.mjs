import { chromium } from 'playwright'
import fs from 'node:fs'
const files = fs.readdirSync('/tmp').filter(f => f.startsWith('passpage') && f.endsWith('.png'))
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext()
const page = await ctx.newPage()
await page.setContent('<html><body></body></html>')
await page.addScriptTag({ url: 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js' })
for (const f of files) {
  const b64 = fs.readFileSync('/tmp/' + f).toString('base64')
  const out = await page.evaluate(async (b) => {
    const reader = new ZXing.BrowserMultiFormatReader()
    try {
      const r = await reader.decodeFromImageUrl('data:image/png;base64,' + b)
      return { ok: true, text: r.getText(), format: String(r.getBarcodeFormat()) }
    } catch (e) { return { ok: false, error: String(e && e.message).slice(0, 120) } }
  }, b64)
  console.log(f, JSON.stringify(out))
}
await browser.close()
