import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/', { waitUntil: 'load' })
await page.waitForTimeout(2000)
console.log('visibility:', await page.evaluate(() => document.visibilityState))
await page.click('button:has(svg path[d^="M18 8A6 6"])')
await page.waitForTimeout(500)
const out = await page.evaluate(async () => {
  const row = document.querySelector('.notif-glitch-row')
  const cls = []
  const txt = []
  const t0 = performance.now()
  let state = row.classList.contains('is-glitching')
  const id = setInterval(() => {
    const s = row.classList.contains('is-glitching')
    if (s !== state) { cls.push({ t: Math.round(performance.now() - t0), on: s }); state = s }
  }, 20)
  await new Promise((r) => setTimeout(r, 11000))
  clearInterval(id)
  return cls
})
console.log('class transitions:', JSON.stringify(out))
const on = [], off = []
for (let i = 1; i < out.length; i += 1) (out[i].on ? on : off).push(out[i].t - out[i - 1].t)
console.log('burst lengths:', JSON.stringify(on))
console.log('gaps:', JSON.stringify(off))
await browser.close()
