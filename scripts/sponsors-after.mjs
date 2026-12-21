import { chromium } from 'playwright'
const SITE = 'http://127.0.0.1:5199'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
for (const [tag, vp, extra] of [['desk', { width: 1440, height: 900 }, {}], ['ph', { width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext({ viewport: vp, ...extra })
  const page = await ctx.newPage()
  await page.goto(SITE + '/sponsors', { waitUntil: 'load' })
  await page.waitForTimeout(6000)
  const m = await page.evaluate(() => {
    const q = (s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) } }
    return { card: q('.blueprint-sponsor-card'), dots: q('.blueprint-dots-rack'), note: q('.blueprint-footer-note'), title: q('.blueprint-title'), chip: q('.back-breadcrumb-btn'), canvas: q('.hero-canvas') }
  })
  console.log(tag, JSON.stringify(m))
  await page.screenshot({ path: `/downloads/sponsors-after-${tag}.png`, fullPage: true })
  await ctx.close()
}
await browser.close()
