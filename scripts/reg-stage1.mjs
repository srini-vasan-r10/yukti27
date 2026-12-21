import { chromium } from 'playwright'
import fs from 'fs'
const log = (m) => { fs.appendFileSync('/tmp/reg-progress.log', new Date().toISOString() + ' ' + m + '\n') }
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
log('opening register')
await page.goto('https://www.yuktitsm.com/register', { waitUntil: 'load' })
await page.waitForTimeout(2000)
await page.fill('input[type=email]', 'shrivaz10@gmail.com')
await page.screenshot({ path: '/downloads/reg-01-entry.png' })
await page.click('button:has-text("Email me a sign-in code")')
log('code requested')
await page.waitForTimeout(3000)
await page.screenshot({ path: '/downloads/reg-02-code-sent.png' })
let code = null
for (let i = 0; i < 75; i += 1) {
  if (fs.existsSync('/tmp/otp.txt')) {
    const raw = fs.readFileSync('/tmp/otp.txt', 'utf8').trim()
    if (/^\d{6,8}$/.test(raw)) { code = raw; break }
  }
  await page.waitForTimeout(2000)
}
log('code found: ' + (code ? 'yes' : 'no'))
if (!code) { await browser.close(); process.exit(1) }
const inputs = await page.evaluate(() => [...document.querySelectorAll('input')].map((e) => ({ type: e.type, ph: e.placeholder, im: e.inputMode, name: e.name })))
log('inputs: ' + JSON.stringify(inputs))
const codeInput = page.locator('input[inputmode="numeric"], input[placeholder*="code" i], input[name*="code" i]').first()
await codeInput.fill(code)
await page.screenshot({ path: '/downloads/reg-03-code-entered.png' })
const submit = page.locator('button:has-text("Sign in"), button:has-text("Verify"), button:has-text("Continue")').first()
await submit.click()
await page.waitForTimeout(5000)
log('after submit url: ' + page.url())
const text = await page.evaluate(() => document.body.innerText)
fs.writeFileSync('/tmp/reg-after-signin.txt', text)
await page.screenshot({ path: '/downloads/reg-04-signed-in.png', fullPage: false })
await ctx.storageState({ path: '/tmp/reg-state.json' })
log('done stage1')
await browser.close()
