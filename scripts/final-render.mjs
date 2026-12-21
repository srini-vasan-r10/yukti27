import { chromium } from 'playwright'
import fs from 'node:fs'
const PAYLOAD = JSON.parse(fs.readFileSync('scripts/payload.json','utf8'))
const browser = await chromium.launch({ channel: 'chrome' })
for (const [name, width, height] of [['desktop', 1440, 1100], ['phone', 390, 900]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, acceptDownloads: true })
  const page = await ctx.newPage()
  await page.route('**/rpc/pass_by_code**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PAYLOAD) }))
  await page.goto('http://127.0.0.1:5201/p/YKT-22B599', { waitUntil: 'load', timeout: 45000 })
  await page.waitForTimeout(3500)
  const t = await page.innerText('body')
  console.log(name, 'has UTR:', /UTR 423198765432/.test(t), '| text:', t.slice(0, 150).replace(/\n+/g, ' | '))
  await page.screenshot({ path: `shots/appwin-${name}.png`, fullPage: true })
  if (name === 'desktop') {
    try {
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 30000 }),
        page.getByRole('button', { name: /download pdf/i }).first().click(),
      ])
      await dl.saveAs('shots/pass.pdf')
      console.log('pdf saved', fs.statSync('shots/pass.pdf').size, 'bytes')
    } catch (e) { console.log('pdf failed', String(e).split('\n')[0]) }
  }
  await ctx.close()
}
await browser.close()
