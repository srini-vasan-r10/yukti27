import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('http://localhost:5199/', { waitUntil: 'load' })
await page.waitForTimeout(1800)
await page.click('button:has(svg path[d^="M18 8A6 6"])')
await page.waitForTimeout(400)
const spans = await page.evaluate(async () => {
  const row = document.querySelector('.notif-glitch-row')
  const title = row.querySelector('strong')
  const changes = []
  const t0 = performance.now()
  const clean = () => title.innerText.trim().startsWith('Hackathon registrations are open')
  let state = clean()
  const id = setInterval(() => {
    const c = clean()
    if (c !== state) { changes.push({ t: Math.round(performance.now() - t0), clean: c }); state = c }
  }, 20)
  await new Promise((r) => setTimeout(r, 9000))
  clearInterval(id)
  return changes
})
let cleanSpans = []
for (let i = 1; i < spans.length; i += 1) if (spans[i].clean) cleanSpans.push(spans[i].t - spans[i - 1].t)
console.log('transitions:', JSON.stringify(spans))
console.log('clean windows (ms):', JSON.stringify(cleanSpans))
await browser.close()
