import { chromium } from 'playwright'
const SITE = 'https://www.yuktitsm.com'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const facts = {}
const watch = async (page, ms) => {
  const seen = { overlay: 0, sectionGlitching: 0, box: 0, scramble: 0, samples: 0 }
  const end = Date.now() + ms
  while (Date.now() < end) {
    const s = await page.evaluate(() => ({
      overlay: Boolean(document.querySelector('.page-glitch')),
      section: Boolean(document.querySelector('#hackathon.is-glitching')),
      box: Boolean(document.querySelector('#hackathon .glitch--box, #hackathon .glitch--scramble')),
      scramble: Boolean(document.querySelector('#hackathon .glitch--scramble')),
    }))
    seen.samples += 1
    if (s.overlay) seen.overlay += 1
    if (s.section) seen.sectionGlitching += 1
    if (s.box) seen.box += 1
    if (s.scramble) seen.scramble += 1
    await page.waitForTimeout(120)
  }
  return seen
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(700)
  facts.desktopWatch = await watch(page, 2600)
  await page.evaluate(() => { const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
  const hit = await page.waitForFunction(() => Boolean(document.querySelector('#hackathon .glitch--scramble')), { timeout: 14000 }).catch(() => null)
  facts.desktopBurstCaught = Boolean(hit)
  await page.screenshot({ path: '/downloads/live-box-desktop.png' })
  facts.desktopText = await page.evaluate(() => (document.querySelector('#hackathon .glitch.hk-title .glitch__text') || {}).textContent || null)
  await ctx.close()
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(500)
  await page.evaluate(() => { const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'start' }) })
  facts.phoneWatch = await watch(page, 2000)
  const hit = await page.waitForFunction(() => Boolean(document.querySelector('#hackathon .glitch--scramble')), { timeout: 14000 }).catch(() => null)
  facts.phoneBurstCaught = Boolean(hit)
  await page.screenshot({ path: '/downloads/live-box-phone.png' })
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/sponsors', { waitUntil: 'load' })
  facts.sponsors = await watch(page, 2200)
  await page.screenshot({ path: '/downloads/live-box-sponsors.png' })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(facts, null, 1))
