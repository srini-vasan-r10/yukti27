import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
async function run({ width, height, mobile, tag, file }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  await page.goto('https://www.yuktitsm.com/', { waitUntil: 'load' })
  await page.waitForTimeout(2200)
  await page.click('button:has(svg path[d^="M18 8A6 6"])')
  await page.waitForTimeout(500)
  await page.evaluate(() => {
    const row = document.querySelector('.notif-glitch-row')
    const list = row.closest('div[style*="overflow"]')
    if (list) list.style.maxHeight = '620px'
  })
  const state = () => page.evaluate(() => {
    const t = document.querySelector('.notif-glitch-row strong')
    return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
  })
  let got = false
  for (let attempt = 0; attempt < 40 && !got; attempt += 1) {
    if (await state()) { await page.waitForTimeout(30); continue }
    const before = await state()
    await page.locator('.notif-panel').screenshot({ path: file })
    const after = await state()
    if (!before && !after) { got = true; console.log(tag, 'captured scrambled on attempt', attempt) }
  }
  console.log(tag, 'done', got)
  await ctx.close()
}
await run({ width: 1440, height: 1000, mobile: false, tag: 'desktop', file: '/downloads/live-bell-desktop.png' })
await run({ width: 390, height: 844, mobile: true, tag: 'phone', file: '/downloads/live-bell-phone.png' })
await browser.close()
