import { chromium } from 'playwright'
import fs from 'node:fs'
const PAYLOAD = JSON.parse(fs.readFileSync('scripts/payload.json', 'utf8'))
const browser = await chromium.launch({ channel: 'chrome' })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1100 }, deviceScaleFactor: 3 })
const page = await ctx.newPage()
await page.route('**/rest/v1/rpc/pass_by_code**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PAYLOAD) }))
await page.goto('http://127.0.0.1:5201/p/YKT-22B599', { waitUntil: 'load', timeout: 45000 })
await page.waitForTimeout(3000)
const strip = page.locator('[data-barcode="pass"]').first()
const box = await strip.boundingBox()
console.log('strip box', JSON.stringify(box))
const png = await page.screenshot({ clip: { x: Math.floor(box.x) - 4, y: Math.floor(box.y) - 4, width: Math.ceil(box.width) + 8, height: Math.ceil(box.height) + 8 } })
fs.writeFileSync('shots/barcode-strip.png', png)
const d = await ctx.newPage()
await d.setContent('<html><body></body></html>')
await d.addScriptTag({ url: 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js' })
const decoded = await d.evaluate(async (b64) => {
  const img = new Image()
  img.src = 'data:image/png;base64,' + b64
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  c.getContext('2d').drawImage(img, 0, 0)
  const reader = new ZXing.BrowserMultiFormatReader()
  const methods = Object.getOwnPropertyNames(Object.getPrototypeOf(reader)).filter((m) => m.startsWith('decode'))
  try {
    const res = await reader.decodeFromImageUrl('data:image/png;base64,' + b64)
    return { ok: true, text: res.getText(), format: String(res.getBarcodeFormat()), methods }
  } catch (e) {
    return { ok: false, error: String(e && e.message), methods }
  }
}, png.toString('base64'))
console.log('DECODE', JSON.stringify(decoded))
await ctx.close()
await browser.close()
