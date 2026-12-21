import { chromium } from 'playwright'
const SITE = 'https://www.yuktitsm.com'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const facts = {}
const probe = async (page) => page.evaluate(() => {
  const zone = document.querySelector('.glitch-zone.is-glitching')
  const note = document.querySelector('#hackathon .hk-note')
  const eyebrow = document.querySelector('#hackathon .hk-eyebrow')
  const dt = document.querySelector('#hackathon .hk-row dt')
  return {
    zoneGlitching: Boolean(zone),
    noteText: note ? note.textContent.slice(0, 40) : null,
    eyebrowText: eyebrow ? eyebrow.textContent.slice(0, 30) : null,
    dtText: dt ? dt.textContent.slice(0, 14) : null,
    pageGlitch: Boolean(document.querySelector('.page-glitch')),
  }
})
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.evaluate(() => { const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
  const hit = await page.waitForFunction(() => Boolean(document.querySelector('.glitch-zone.is-glitching')), { timeout: 14000 }).catch(() => null)
  facts.desktopCaught = Boolean(hit)
  facts.desktopDuring = await probe(page)
  await page.screenshot({ path: '/downloads/live-zone-desktop.png' })
  await page.waitForTimeout(2600)
  facts.desktopAfter = await probe(page)
  await ctx.close()
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.evaluate(() => { const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'start' }) })
  const hit = await page.waitForFunction(() => Boolean(document.querySelector('.glitch-zone.is-glitching')), { timeout: 14000 }).catch(() => null)
  facts.phoneCaught = Boolean(hit)
  facts.phoneDuring = await probe(page)
  await page.screenshot({ path: '/downloads/live-zone-phone.png' })
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/sponsors', { waitUntil: 'load' })
  await page.waitForTimeout(1200)
  facts.sponsorsEarly = await probe(page)
  await page.waitForTimeout(9500)
  facts.sponsorsLater = await probe(page)
  await page.screenshot({ path: '/downloads/live-zone-sponsors.png' })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(facts, null, 1))
