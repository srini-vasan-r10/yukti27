import { chromium } from 'playwright'
const SITE = 'https://www.yuktitsm.com'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const shoot = async (tag, vp, extra) => {
  const ctx = await browser.newContext({ viewport: vp, ...extra })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(1200)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(800)
  const hit = await page.waitForFunction(() => {
    const n = document.querySelector('#hackathon .hk-note')
    return Boolean(document.querySelector('.glitch-zone.is-glitching')) && n && !/^The twelfth management/.test(n.textContent)
  }, { timeout: 16000 }).catch(() => null)
  const state = await page.evaluate(() => ({
    caught: Boolean(document.querySelector('.glitch-zone.is-glitching')),
    note: (document.querySelector('#hackathon .hk-note') || {}).textContent.slice(0, 30),
    dt: (document.querySelector('#hackathon .hk-row dt') || {}).textContent.slice(0, 12),
    price: (document.querySelector('#hackathon .glitch-price__glyphs') || {}).textContent,
    scrollY: Math.round(window.scrollY),
  }))
  await page.screenshot({ path: `/downloads/live-zone-${tag}.png` })
  console.log(tag, JSON.stringify(state))
  await ctx.close()
}
await shoot('desktop', { width: 1440, height: 900 }, {})
await shoot('phone', { width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true })
await browser.close()
