import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
async function run({ width, height, mobile, tag }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  await page.goto('http://localhost:5199/', { waitUntil: 'load' })
  await page.waitForTimeout(1800)
  await page.click('button:has(svg path[d^="M18 8A6 6"])')
  await page.waitForTimeout(500)
  const shot = async (wantClean, path) => {
    for (let i = 0; i < 120; i += 1) {
      const clean = await page.evaluate(() => {
        const t = document.querySelector('.notif-glitch-row strong')
        return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
      })
      if (clean === wantClean) {
        await page.locator('.notif-panel').screenshot({ path })
        return true
      }
      await page.waitForTimeout(40)
    }
    return false
  }
  const g = await shot(false, `/downloads/bell-glitch-${tag}.png`)
  const c = await shot(true, `/downloads/bell-clean-${tag}.png`)
  console.log(tag, 'glitch', g, 'clean', c)
  await ctx.close()
}
await run({ width: 1440, height: 900, mobile: false, tag: 'desktop' })
await run({ width: 390, height: 844, mobile: true, tag: 'phone' })
await browser.close()
