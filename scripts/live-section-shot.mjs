import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1500)
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('hackathon')?.scrollIntoView({ block: 'center' }) })
await page.waitForTimeout(400)
const state = () => page.evaluate(() => {
  const z = document.querySelector('.hk-inner')
  const p = document.querySelector('#hackathon .hk-lede, #hackathon p')
  return {
    on: Boolean(z && z.classList.contains('is-glitching')),
    lede: p ? p.textContent.slice(0, 20) : null,
    scrambled: Boolean(p && !/^[A-Za-z]/.test(p.textContent.trim().slice(0, 3))),
  }
})
console.log('probe:', JSON.stringify(await state()))
let got = false
for (let i = 0; i < 40 && !got; i += 1) {
  const before = await state()
  if (!before.on || !before.scrambled) { await page.waitForTimeout(40); continue }
  const box = await page.evaluate(() => {
    const s = document.getElementById('hackathon').getBoundingClientRect()
    return { x: Math.max(0, s.x), y: Math.max(0, s.y), width: Math.min(s.width, window.innerWidth), height: Math.min(s.height, window.innerHeight - Math.max(0, s.y)) }
  })
  await page.screenshot({ path: '/downloads/live-continuous-section.png', clip: box })
  const after = await state()
  console.log('attempt', i, 'before', JSON.stringify(before), 'after', JSON.stringify(after))
  if (after.on && after.scrambled) got = true
}
console.log('got:', got)
await browser.close()
