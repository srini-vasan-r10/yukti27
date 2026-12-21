import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
await page.goto('http://localhost:5199/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1000)
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('hackathon')?.scrollIntoView({ block: 'center' }) })
await page.waitForTimeout(500)
const zone = await page.evaluate(async () => {
  const z = document.querySelector('.hk-inner')
  const changes = []
  const t0 = performance.now()
  let on = z.classList.contains('is-glitching')
  const id = setInterval(() => {
    const s = z.classList.contains('is-glitching')
    if (s !== on) { changes.push({ t: Math.round(performance.now() - t0), on: s }); on = s }
  }, 20)
  await new Promise((r) => setTimeout(r, 14000))
  clearInterval(id)
  return changes
})
let bursts = [], gaps = []
for (let i = 1; i < zone.length; i += 1) {
  const d = zone[i].t - zone[i - 1].t
  if (zone[i].on) gaps.push(d); else bursts.push(d)
}
console.log('section bursts:', JSON.stringify(bursts), 'gaps:', JSON.stringify(gaps))
console.log('price:', await page.evaluate(() => (document.querySelector('#hackathon .glitch-price__glyphs') || {}).textContent))
await browser.close()
