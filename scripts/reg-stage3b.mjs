import { chromium } from 'playwright'
import fs from 'fs'
const log = (m) => fs.appendFileSync('/tmp/reg-progress.log', new Date().toISOString() + ' ' + m + '\n')
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, storageState: '/tmp/reg-state.json' })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/register', { waitUntil: 'load' })
await page.waitForTimeout(3500)
if ((await page.locator('button:has-text("Proceed to delegate details")').count()) === 0) {
  await page.locator('text=THE APEX MANAGER').first().click()
  await page.waitForTimeout(900)
}
await page.locator('button:has-text("Proceed to delegate details")').first().click()
await page.waitForTimeout(1500)
const selects = await page.evaluate(() => [...document.querySelectorAll('select')].map((s) => [...s.options].map((o) => o.value + '=' + o.text)))
log('selects: ' + JSON.stringify(selects))
if (selects.length >= 2) {
  await page.locator('select').nth(0).selectOption({ label: 'Engineering' })
  await page.waitForTimeout(400)
  const second = await page.evaluate(() => [...document.querySelectorAll('select')].map((s) => [...s.options].map((o) => o.text)))
  const yearLabel = (second[1] || []).find((t) => /PG/i.test(t)) || (second[1] || [])[0]
  await page.locator('select').nth(1).selectOption({ label: yearLabel })
  await page.waitForTimeout(400)
  log('picked year ' + yearLabel)
}
await page.screenshot({ path: '/downloads/reg-07-details-filled.png' })
await page.locator('button:has-text("Next: payment")').first().click()
await page.waitForTimeout(5000)
const t = await page.evaluate(() => document.body.innerText)
fs.writeFileSync('/tmp/reg-step3.txt', t)
log('stage3 url ' + page.url() + ' len ' + t.length)
await page.screenshot({ path: '/downloads/reg-08-payment.png' })
await ctx.storageState({ path: '/tmp/reg-state.json' })
await browser.close()
