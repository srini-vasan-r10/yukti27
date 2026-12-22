import { chromium } from 'playwright'
import fs from 'node:fs'

const URL = 'http://127.0.0.1:5202/yk27-stage-4b91f7a2'
fs.mkdirSync('shots', { recursive: true })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []

for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name}: ${m.text()}`) })
  page.on('pageerror', (e) => errors.push(`${name}: ${String(e).split('\n')[0]}`))

  await page.goto(URL, { waitUntil: 'load', timeout: 45000 })
  await page.waitForTimeout(950)
  const closedClass = await page.getAttribute('.ss-shell', 'class')
  await page.screenshot({ path: `shots/stage-${name}-closed.png` })

  await page.waitForTimeout(2200) // first curtain is open by now
  const openClass = await page.getAttribute('.ss-shell', 'class')
  const firstAlt = await page.$$eval('.ss-logo.on', (els) => els.map((e) => e.getAttribute('alt')))
  await page.screenshot({ path: `shots/stage-${name}-open.png` })

  // the loop must move on by itself: wait for the second partner
  await page.waitForFunction(
    () => {
      const on = document.querySelector('.ss-logo.on')
      return on && on.getAttribute('alt') === 'Freshworks'
    },
    { timeout: 20000 },
  ).catch(() => {})
  await page.waitForTimeout(400)
  const secondAlt = await page.$$eval('.ss-logo.on', (els) => els.map((e) => e.getAttribute('alt')))
  await page.screenshot({ path: `shots/stage-${name}-second.png` })

  const robots = await page.getAttribute('meta[name="robots"]', 'content')
  const title = await page.title()
  const nav = await page.$$eval('header.topbar, footer.site-footer, nav', (els) => els.length)
  console.log(`${name}: closed="${closedClass}" open="${openClass}" first=${JSON.stringify(firstAlt)} second=${JSON.stringify(secondAlt)} robots="${robots}" title="${title}" chrome=${nav}`)
  await ctx.close()
}

await browser.close()
console.log('console errors:', errors.length ? errors.slice(0, 5) : 'none')
