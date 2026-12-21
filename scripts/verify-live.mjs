import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const errors = []
page.on('pageerror', (e) => errors.push('pageerror: ' + String(e).slice(0, 160)))
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 160)) })
await page.goto('https://www.yuktitsm.com/p/YKT-22B599', { waitUntil: 'load' })
await page.waitForTimeout(3500)
const body = await page.evaluate(() => document.body.innerText)
console.log('live pass renders:', body.includes('Harry'), '| no-pass message:', body.includes('No pass found'))
await page.goto('https://www.yuktitsm.com/', { waitUntil: 'load' })
await page.waitForTimeout(3000)
const badge = await page.evaluate(() => {
  const btn = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Notifications')
  if (!btn) return 'no bell'
  const span = btn.querySelector('span')
  return span ? span.textContent : '(no badge)'
})
console.log('live bell badge signed out:', badge)
console.log('errors:', errors.slice(0, 6))
await page.screenshot({ path: '/downloads/live-pass-page.png' })
await browser.close()
