import { chromium } from 'playwright'
const SITE = 'http://127.0.0.1:5199'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const out = {}
for (const [tag, vp, extra] of [['desk', { width: 1440, height: 900 }, {}], ['ph', { width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext({ viewport: vp, ...extra })
  const page = await ctx.newPage()
  await page.goto(SITE + '/sponsors', { waitUntil: 'load' })
  await page.waitForTimeout(2500)
  const m = await page.evaluate(() => {
    const t = document.querySelector('.blueprint-logo-track')
    const tiles = document.querySelectorAll('.blueprint-logo-tile')
    const imgs = [...document.querySelectorAll('.blueprint-logo-tile img')]
    return {
      tiles: tiles.length,
      broken: imgs.filter((i) => !i.complete || i.naturalWidth === 0).length,
      trackW: Math.round(t.getBoundingClientRect().width),
      anim: getComputedStyle(t).animationName + ' ' + getComputedStyle(t).animationDuration,
      marquee: (() => { const r = document.querySelector('.blueprint-logo-marquee').getBoundingClientRect(); return { left: Math.round(r.left), w: Math.round(r.width) } })(),
      canvas: Boolean(document.querySelector('.hero-canvas')) && getComputedStyle(document.querySelector('.hero-canvas')).display !== 'none',
    }
  })
  const p1 = await page.evaluate(() => document.querySelector('.blueprint-logo-track').getBoundingClientRect().left)
  await page.waitForTimeout(1200)
  const p2 = await page.evaluate(() => document.querySelector('.blueprint-logo-track').getBoundingClientRect().left)
  out[tag] = { ...m, moved: Math.round(p1 - p2) }
  await page.screenshot({ path: `/downloads/sponsors-marquee-${tag}.png`, fullPage: true })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(out, null, 1))
