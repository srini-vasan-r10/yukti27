import { chromium } from 'playwright'
import fs from 'fs'
const log = (m) => fs.appendFileSync('/tmp/email2.log', new Date().toISOString() + ' ' + m + '\n')
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await ctx.newPage()
await page.goto('http://localhost:5199/register', { waitUntil: 'load' })
await page.waitForTimeout(3500)
await page.fill('input[type=email]', 'shrivaz10@gmail.com')
await page.click('button:has-text("Email me a sign-in code")')
log('code requested')
let code = null
for (let i = 0; i < 70; i += 1) {
  if (fs.existsSync('/tmp/otp2.txt')) { const raw = fs.readFileSync('/tmp/otp2.txt', 'utf8').trim(); if (/^\d{6,8}$/.test(raw)) { code = raw; break } }
  await page.waitForTimeout(2000)
}
log('code: ' + (code ? 'yes' : 'no'))
if (!code) { await browser.close(); process.exit(1) }
await page.locator('input[inputmode="numeric"]').first().fill(code)
await page.locator('button:has-text("Sign in"), button:has-text("Verify")').first().click()
await page.waitForTimeout(6000)
log('signed in: ' + (await page.evaluate(() => document.body.innerText)).slice(0, 120).replace(/\n+/g, ' | '))
await page.goto('http://localhost:5199/p/YKT-MAIL01', { waitUntil: 'load' })
await page.waitForTimeout(5000)
await page.locator('button:has-text("Email me the pass")').first().click()
log('clicked email')
for (let i = 0; i < 40; i += 1) {
  await page.waitForTimeout(1500)
  const t = await page.evaluate(() => document.body.innerText)
  if (/sent|check your inbox|mailed|delivered/i.test(t)) { log('RESULT: ' + t.slice(-400).replace(/\n+/g, ' | ')); break }
  if (/could not|failed|error|no pdf/i.test(t)) { log('ERROR: ' + t.slice(-400).replace(/\n+/g, ' | ')); break }
}
await page.screenshot({ path: '/downloads/email-pass-result.png' })
await ctx.storageState({ path: '/tmp/reg-state.json' })
await browser.close()
