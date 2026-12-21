import { chromium } from 'playwright'
import fs from 'fs'
const log = (m) => fs.appendFileSync('/tmp/reg-progress.log', new Date().toISOString() + ' ' + m + '\n')
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, storageState: '/tmp/reg-state.json' })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/register', { waitUntil: 'load' })
await page.waitForTimeout(4000)
await page.locator('button:has-text("My docket"), a:has-text("My docket")').first().click()
await page.waitForTimeout(3000)
await page.locator('button:has-text("Pay ₹350 and send the proof")').first().click()
await page.waitForTimeout(3500)
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await page.waitForTimeout(800)
const tail = await page.evaluate(() => document.body.innerText.slice(-900))
fs.writeFileSync('/tmp/reg-verify-section.txt', tail)
log('verify section: ' + tail.replace(/\n+/g, ' | ').slice(0, 400))
await page.screenshot({ path: '/downloads/reg-15-verify-section.png' })
const code = await page.evaluate(() => {
  const els = [...document.querySelectorAll('span,div,strong,b,code')]
  return els.map((e) => (e.innerText || '').trim()).filter((t) => /^[A-Z0-9]{6}$/.test(t)).slice(-3)
})
log('six-char candidates: ' + JSON.stringify(code))
await browser.close()
