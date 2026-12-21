import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1200)
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
const seen = { glitch: false, scrambled: false, price: null }
for (let i = 0; i < 40; i += 1) {
  const s = await page.evaluate(() => {
    const zone = document.querySelector('#hackathon')
    const note = document.querySelector('#hackathon .hk-note')
    const price = document.querySelector('#hackathon .glitch-price__glyphs')
    return {
      on: Boolean(zone && zone.classList.contains('is-glitching')),
      note: note ? note.textContent.slice(0, 26) : null,
      price: price ? price.textContent.slice(0, 16) : null,
    }
  })
  if (s.on) seen.glitch = true
  if (s.note && !s.note.startsWith('The twelfth management')) seen.scrambled = true
  if (s.price) seen.price = s.price
  if (seen.glitch && seen.scrambled) break
  await page.waitForTimeout(80)
}
console.log(JSON.stringify(seen))
await browser.close()
