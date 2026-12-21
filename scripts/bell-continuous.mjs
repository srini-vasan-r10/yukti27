import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const base = process.argv[2] || 'http://localhost:5199/'
const prefix = process.argv[3] || 'preview'
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto(base, { waitUntil: 'load' })
await page.waitForTimeout(2000)
await page.click('button:has(svg path[d^="M18 8A6 6"])')
await page.waitForTimeout(500)
await page.evaluate(() => {
  const row = document.querySelector('.notif-glitch-row')
  const list = row && row.closest('div[style*="overflow"]')
  if (list) list.style.maxHeight = '620px'
})
const changes = await page.evaluate(async () => {
  const row = document.querySelector('.notif-glitch-row')
  const out = []
  const t0 = performance.now()
  let on = row.classList.contains('is-glitching')
  const id = setInterval(() => {
    const s = row.classList.contains('is-glitching')
    if (s !== on) { out.push({ t: Math.round(performance.now() - t0), on: s }); on = s }
  }, 20)
  await new Promise((r) => setTimeout(r, 13000))
  clearInterval(id)
  return out
})
const bursts = [], gaps = []
let start = null
for (const c of changes) {
  if (c.on) { if (start !== null) gaps.push(c.t - start); start = c.t }
  else if (start !== null) { bursts.push(c.t - start); start = c.t }
}
console.log(prefix, 'row bursts:', JSON.stringify(bursts), 'gaps:', JSON.stringify(gaps))
const state = () => page.evaluate(() => {
  const t = document.querySelector('.notif-glitch-row strong')
  return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
})
let got = false
for (let i = 0; i < 60 && !got; i += 1) {
  if (await state()) { await page.waitForTimeout(30); continue }
  const before = await state()
  await page.locator('.notif-panel').screenshot({ path: `/downloads/${prefix}-bell-desktop.png` })
  const after = await state()
  if (!before && !after) got = true
}
console.log(prefix, 'captured:', got)
console.log(prefix, 'announcement:', JSON.stringify(await page.evaluate(() => {
  const t = document.querySelector('.notif-panel strong')
  const l = document.querySelector('.glitch-link')
  return { title: t ? t.innerText.trim() : null, link: l ? l.innerText.trim() : null }
})))
await ctx.close()
await browser.close()
