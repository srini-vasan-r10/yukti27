import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/register', { waitUntil: 'load' })
await page.waitForTimeout(2500)
const buttons = await page.evaluate(() => [...document.querySelectorAll('button, a')].map((b) => (b.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20))
console.log('buttons', JSON.stringify(buttons))
await page.evaluate(() => {
  const b = [...document.querySelectorAll('button, a')].find((x) => /create an account|create account|pick your events|continue/i.test(x.textContent || ''))
  if (b) b.click()
})
await page.waitForTimeout(2500)
const after = await page.evaluate(() => ({
  hasHackathon: /hackathon/i.test(document.body.innerText),
  comingSoon: /coming soon/i.test(document.body.innerText),
  notOpen: /not open/i.test(document.body.innerText),
  text: document.body.innerText.replace(/\n{2,}/g, '\n').slice(0, 900),
}))
console.log('after click', JSON.stringify(after, null, 1))
await page.screenshot({ path: '/downloads/live-register-flow.png' })
await browser.close()
