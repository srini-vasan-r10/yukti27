import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1200)
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
await page.waitForTimeout(800)
for (let i = 0; i < 60; i += 1) {
  const ok = await page.evaluate(() => {
    const n = document.querySelector('#hackathon .hk-note')
    return Boolean(document.querySelector('.glitch-zone.is-glitching')) && n && !/^The twelfth management/.test(n.textContent)
  })
  if (ok) { await page.screenshot({ path: '/downloads/live-zone-phone.png' }); console.log('shot at attempt', i); break }
  await page.waitForTimeout(70)
}
console.log(JSON.stringify(await page.evaluate(() => ({ note: (document.querySelector('#hackathon .hk-note') || {}).textContent.slice(0, 24) }))))
await browser.close()
