import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('http://localhost:5199/', { waitUntil: 'load' })
await page.waitForTimeout(1800)
await page.click('button:has(svg path[d^="M18 8A6 6"])')
await page.waitForTimeout(600)

const spans = await page.evaluate(async () => {
  const row = document.querySelector('.notif-glitch-row')
  const title = row.querySelector('strong')
  const changes = []
  const t0 = performance.now()
  const mo = new MutationObserver(() => {
    const clean = title.innerText.trim().startsWith('Hackathon registrations are open')
    const last = changes[changes.length - 1]
    if (!last || last.clean !== clean) changes.push({ t: Math.round(performance.now() - t0), clean })
  })
  mo.observe(row, { subtree: true, childList: true, characterData: true })
  await new Promise((r) => setTimeout(r, 8000))
  mo.disconnect()
  return changes
})
let cleanSpans = []
for (let i = 1; i < spans.length; i += 1) if (spans[i].clean) cleanSpans.push(spans[i].t - spans[i - 1].t)
console.log('transitions:', JSON.stringify(spans))
console.log('clean windows (ms):', JSON.stringify(cleanSpans))

// capture the row mid-glitch, then again during its clean second
async function shotWhen(wantClean, path) {
  for (let i = 0; i < 80; i += 1) {
    const clean = await page.evaluate(() => {
      const t = document.querySelector('.notif-glitch-row strong')
      return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
    })
    if (clean === wantClean) { await page.screenshot({ path }); return true }
    await page.waitForTimeout(60)
  }
  return false
}
console.log('glitch shot:', await shotWhen(false, '/downloads/bell-glitch-desktop.png'))
console.log('clean shot:', await shotWhen(true, '/downloads/bell-clean-desktop.png'))
console.log(JSON.stringify(await page.evaluate(() => {
  const row = document.querySelector('.notif-glitch-row')
  return { rowText: row.innerText.replace(/\s+/g, ' ').slice(0, 60), rows: document.querySelectorAll('.notif-panel [role="link"], .notif-panel > div > div').length }
})))
await browser.close()
