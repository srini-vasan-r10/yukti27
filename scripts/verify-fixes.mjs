import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
await page.goto('http://localhost:5199/p/YKT-22B599', { waitUntil: 'load' })
await page.waitForSelector('.gatepass', { timeout: 20000 })
await page.waitForTimeout(1500)
console.log('pass name rendered:', await page.evaluate(() => document.body.innerText.includes('Harry')))
console.log('empty state shown:', await page.evaluate(() => document.body.innerText.includes('No pass found')))
await page.goto('http://localhost:5199/', { waitUntil: 'load' })
await page.waitForTimeout(2500)
const badge = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Notifications')
  if (!btn) return 'no bell'
  const span = btn.querySelector('span')
  return span ? span.textContent : '(no badge)'
})
console.log('bell badge on a fresh visitor:', badge)
console.log('errors:', errors.slice(0, 5))
await browser.close()
