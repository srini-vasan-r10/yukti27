import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
const t0 = Date.now()
await page.goto('http://localhost:5199/yk27-admin-6d4f21c9', { waitUntil: 'domcontentloaded' })
let saw404 = false, consoleAt = null
for (let i = 0; i < 60; i += 1) {
  const t = await page.evaluate(() => document.body.innerText)
  if (t.includes('ERROR 404')) saw404 = true
  if (t.includes('Committee console')) { consoleAt = Date.now() - t0; break }
  await page.waitForTimeout(100)
}
console.log(JSON.stringify({ saw404, consoleAt }))
await page.screenshot({ path: '/downloads/console-fixed.png' })
await browser.close()
