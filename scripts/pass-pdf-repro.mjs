import { chromium } from 'playwright'
import fs from 'fs'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, acceptDownloads: true })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE ERROR:', m.text().slice(0, 200)) })
await page.goto('http://localhost:5199/p/YKT-22B599', { waitUntil: 'load' })
await page.waitForTimeout(6000)
const t = await page.evaluate(() => document.body.innerText)
console.log('PAGE TEXT:', t.slice(0, 600).replace(/\n+/g, ' | '))
const qrInfo = await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => {
  let ink = 0
  try {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    for (let i = 0; i < d.length; i += 4) if (d[i] < 128) ink += 1
  } catch (e) { ink = -1 }
  return { w: c.width, h: c.height, ink }
}))
console.log('CANVASES:', JSON.stringify(qrInfo))
await page.screenshot({ path: '/downloads/pass-new2-onscreen.png' })
const dl = page.locator('button:has-text("Download pass"), a:has-text("Download pass")').first()
if (await dl.count()) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), dl.click()])
  await download.saveAs('/downloads/pass-new2.pdf')
  console.log('DOWNLOADED', fs.statSync('/downloads/pass-new2.pdf').size)
} else { console.log('no download button') }
await browser.close()
