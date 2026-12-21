import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('http://localhost:5199/', { waitUntil: 'load' })
await page.waitForTimeout(1800)
await page.click('button:has(svg path[d^="M18 8A6 6"])')
await page.waitForTimeout(500)
// a taller panel for the capture only, so the announcement and the hackathon row are in one frame
await page.evaluate(() => {
  const list = document.querySelector('.notif-glitch-row').closest('div[style*="overflow"]')
  if (list) list.style.maxHeight = '620px'
})
await page.waitForTimeout(200)
for (let i = 0; i < 150; i += 1) {
  const clean = await page.evaluate(() => {
    const t = document.querySelector('.notif-glitch-row strong')
    return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
  })
  if (!clean) { await page.locator('.notif-panel').screenshot({ path: '/downloads/bell-top-desktop.png' }); console.log('top shot'); break }
  await page.waitForTimeout(40)
}
await browser.close()
