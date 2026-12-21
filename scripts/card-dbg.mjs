import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
await page.goto('http://127.0.0.1:5199/sponsors', { waitUntil: 'load' })
await page.waitForTimeout(5000)
console.log(JSON.stringify(await page.evaluate(() => {
  const el = document.querySelector('.blueprint-sponsor-card')
  const cs = getComputedStyle(el)
  const parent = el.parentElement
  const pr = parent.getBoundingClientRect()
  return { transform: cs.transform, animation: cs.animationName + ' ' + cs.animationFillMode + ' ' + cs.animationDuration, boxSizing: cs.boxSizing, width: cs.width, maxWidth: cs.maxWidth, parent: { cls: String(parent.className), w: Math.round(pr.width), pad: getComputedStyle(parent).padding }, offsetW: el.offsetWidth, rectW: Math.round(el.getBoundingClientRect().width) }
}), null, 1))
await browser.close()
