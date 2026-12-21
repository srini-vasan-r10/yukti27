import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1500)
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('hackathon')?.scrollIntoView({ block: 'center' }) })
await page.waitForTimeout(400)
const state = () => page.evaluate(() => {
  const n = document.querySelector('#hackathon .hk-note')
  const z = document.querySelector('.hk-inner')
  return { on: Boolean(z && z.classList.contains('is-glitching')), scrambled: Boolean(n && !n.textContent.trim().startsWith('The twelfth management')) }
})
const box = await page.evaluate(() => {
  const s = document.getElementById('hackathon').getBoundingClientRect()
  return { x: Math.max(0, s.x), y: Math.max(0, s.y), width: Math.min(s.width, window.innerWidth - Math.max(0, s.x)), height: Math.min(s.height, window.innerHeight - Math.max(0, s.y)) }
})
let got = false
for (let i = 0; i < 40 && !got; i += 1) {
  const before = await state()
  if (!before.on || !before.scrambled) { await page.waitForTimeout(30); continue }
  await page.screenshot({ path: '/downloads/live-continuous-section.png', clip: box })
  const after = await state()
  if (after.on && after.scrambled) { got = true; console.log('attempt', i, 'ok') }
}
console.log('got:', got)
await browser.close()
