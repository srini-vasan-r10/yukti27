import { chromium } from 'playwright'
const SITE = 'https://www.yuktitsm.com'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
})
const page = await ctx.newPage()
await page.goto(SITE + '/events/management', { waitUntil: 'load' })
await page.evaluate(() => { const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'start' }) })
await page.waitForFunction(() => {
  const n = document.querySelector('#hackathon .hk-note')
  return Boolean(document.querySelector('.glitch-zone.is-glitching')) && n && !/^The twelfth management/.test(n.textContent)
}, { timeout: 16000 }).catch(() => null)
await page.screenshot({ path: '/downloads/live-zone-phone.png' })
console.log(JSON.stringify(await page.evaluate(() => ({ note: (document.querySelector('#hackathon .hk-note') || {}).textContent.slice(0, 40), zone: Boolean(document.querySelector('.glitch-zone.is-glitching')) }))))
await browser.close()
