import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('http://localhost:5199/', { waitUntil: 'load' })
await page.waitForTimeout(1800)
await page.click('button:has(svg path[d^="M18 8A6 6"])')
await page.waitForTimeout(1200)
// timeline: sample the hackathon row's text every 100ms for 6s
const tl = []
for (let i = 0; i < 60; i += 1) {
  const state = await page.evaluate(() => {
    const row = document.querySelector('.notif-glitch-row')
    if (!row) return { missing: true }
    const txt = row.innerText.replace(/\s+/g, ' ').trim()
    const clean = txt.includes('Hackathon registrations are open')
    return { clean, glitching: row.classList.contains('is-glitching'), head: txt.slice(0, 34) }
  })
  tl.push(state)
  await page.waitForTimeout(100)
}
let run = tl.map((s) => (s.clean ? 'C' : 'G')).join('')
console.log('timeline:', run)
console.log('clean run lengths:', (run.match(/C+/g) || []).map((r) => r.length * 100))
console.log('glitch run lengths:', (run.match(/G+/g) || []).map((r) => r.length * 100))
console.log('announcement row:', JSON.stringify(await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.notif-panel > div > div')]
  const a = document.querySelector('.glitch-link')
  return { linkScrambling: a ? a.innerText.trim() : null, rows: rows.length }
})))
await browser.close()
