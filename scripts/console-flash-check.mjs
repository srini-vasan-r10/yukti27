import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
for (const base of ['http://localhost:5199', 'https://www.yuktitsm.com']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(base + '/yk27-admin-6d4f21c9', { waitUntil: 'domcontentloaded' })
  const samples = []
  let last = 0
  for (const ms of [400, 1200, 3000]) {
    await page.waitForTimeout(ms - last)
    last = ms
    const text = await page.evaluate(() => document.body.innerText)
    samples.push({ at: ms, text: text.slice(0, 70).replace(/\n+/g, ' | ') })
  }
  console.log(base, JSON.stringify(samples))
  await ctx.close()
}
await browser.close()
