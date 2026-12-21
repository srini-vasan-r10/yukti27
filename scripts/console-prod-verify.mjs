import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
for (const url of ['https://www.yuktitsm.com/yk27-admin-6d4f21c9', 'https://admin.yuktitsm.com/', 'https://www.yuktitsm.com/yk27-check-4b8e1d', 'https://www.yuktitsm.com/no-such-page-xyz']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  const t0 = Date.now()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  let saw404 = false, seen = null, at = null
  for (let i = 0; i < 80; i += 1) {
    const t = await page.evaluate(() => document.body.innerText)
    if (t.includes('ERROR 404')) saw404 = true
    if (t.includes('Committee console')) { seen = 'console'; at = Date.now() - t0; break }
    if (t.includes('PAGE NOT FOUND')) { seen = '404'; at = Date.now() - t0; break }
    if (/Gate scan|Check-in desk|volunteer desk/i.test(t)) { seen = 'desk'; at = Date.now() - t0; break }
    await page.waitForTimeout(120)
  }
  console.log(JSON.stringify({ url: url.replace('https://', ''), landed: page.url().replace('https://', ''), seen, at, saw404 }))
  await ctx.close()
}
await browser.close()
