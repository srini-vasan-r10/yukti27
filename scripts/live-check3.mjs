import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/register', { waitUntil: 'load' })
await page.waitForTimeout(3000)
const out = await page.evaluate(() => {
  const body = document.body.innerText.replace(/\n{2,}/g, '\n')
  const cards = [...document.querySelectorAll('[class*="card"], li, article, label')]
  const hack = cards.filter((c) => /hackathon/i.test(c.textContent || ''))
  const smallest = hack.sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)[0]
  return {
    bodyHasComingSoon: /coming soon/i.test(body),
    bodyHasNotOpen: /not open/i.test(body),
    hackCards: hack.length,
    hackText: smallest ? smallest.textContent.replace(/\s+/g, ' ').trim().slice(0, 300) : null,
    hackHasFee: smallest ? /₹\s?\d/.test(smallest.textContent) : null,
    hackInputs: smallest ? smallest.querySelectorAll('input').length : null,
    snippet: body.slice(0, 600),
  }
})
console.log(JSON.stringify(out, null, 1))
const el = await page.$('[class*="card"]')
await browser.close()
