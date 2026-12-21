import { chromium } from 'playwright'
import fs from 'fs'
const log = (m) => fs.appendFileSync('/tmp/email-test.log', new Date().toISOString() + ' ' + m + '\n')
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, storageState: '/tmp/reg-state.json' })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') log('CONSOLE ERROR: ' + m.text().slice(0, 160)) })
await page.goto('http://localhost:5199/p/YKT-MAIL01', { waitUntil: 'load' })
await page.waitForTimeout(5000)
log('page: ' + (await page.evaluate(() => document.body.innerText)).slice(0, 200).replace(/\n+/g, ' | '))
const btn = page.locator('button:has-text("Email me the pass"), button:has-text("Email me")').first()
if (!(await btn.count())) { log('no email button'); await browser.close(); process.exit(1) }
await btn.click()
let result = ''
for (let i = 0; i < 60; i += 1) {
  await page.waitForTimeout(1500)
  const t = await page.evaluate(() => document.body.innerText)
  if (/sent|mailed|check your inbox|delivered/i.test(t) && !/Email me the pass/.test(t.split('Email me the pass')[0].slice(-40))) { result = t; break }
  if (/could not|failed|error/i.test(t)) { result = t; break }
}
fs.writeFileSync('/tmp/email-test-result.txt', await page.evaluate(() => document.body.innerText))
log('after click: ' + (await page.evaluate(() => document.body.innerText)).slice(0, 300).replace(/\n+/g, ' | '))
await page.screenshot({ path: '/downloads/email-pass-result.png' })
await browser.close()
