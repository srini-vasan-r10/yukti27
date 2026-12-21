import { chromium } from 'playwright'
const SITE = 'https://www.yuktitsm.com'
const OUT = '/downloads'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const facts = {}
const probe = async (page) => page.evaluate(() => ({
  overlay: Boolean(document.querySelector('.page-glitch')),
  sectionGlitching: Boolean(document.querySelector('#hackathon.is-glitching')),
  glitchMentions: document.querySelectorAll('.glitch').length,
  title: (document.querySelector('#hackathon .glitch.hk-title .glitch__text') || {}).textContent || null,
}))
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(850)
  facts.managementBurst = await probe(page)
  await page.screenshot({ path: OUT + '/live-mgmt-burst.png' })
  await page.waitForTimeout(1200)
  facts.managementClean = await probe(page)
  await page.evaluate(() => { const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(8200)
  facts.managementSectionBurst = await probe(page)
  await page.screenshot({ path: OUT + '/live-mgmt-section.png' })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.waitForTimeout(400)
  await page.click('button[aria-label="Notifications"]')
  await page.waitForTimeout(900)
  facts.bell = await page.evaluate(() => {
    const panel = document.querySelector('.notif-panel')
    if (!panel) return { open: false }
    return { open: true, text: (panel.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 800) }
  })
  await page.screenshot({ path: OUT + '/live-bell.png' })
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/sponsors', { waitUntil: 'load' })
  await page.waitForTimeout(900)
  facts.sponsorsBurst = await probe(page)
  await page.waitForTimeout(10000)
  facts.sponsorsLater = await probe(page)
  await page.screenshot({ path: OUT + '/live-sponsors.png' })
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/register', { waitUntil: 'load' })
  await page.waitForTimeout(2500)
  facts.register = await page.evaluate(() => {
    const all = [...document.querySelectorAll('*')]
    const card = all.find((el) => /hackathon/i.test(el.textContent || '') && el.className && /card/i.test(String(el.className)))
    const scope = card || document.body
    return {
      cardText: (scope.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 500),
      hasRupeeFee: /₹\s?\d/.test(scope.textContent || ''),
      checkboxes: scope.querySelectorAll('input[type="checkbox"]').length,
      comingSoon: /coming soon/i.test(scope.textContent || ''),
      closed: /not open/i.test(scope.textContent || ''),
    }
  })
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('*')]
    const card = all.find((el) => /hackathon/i.test(el.textContent || '') && el.className && /card/i.test(String(el.className)))
    if (card) card.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(600)
  await page.screenshot({ path: OUT + '/live-register.png' })
  await ctx.close()
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(950)
  facts.phoneBurst = await probe(page)
  await page.screenshot({ path: OUT + '/live-phone-burst.png' })
  await page.goto(SITE + '/register', { waitUntil: 'load' })
  await page.waitForTimeout(2600)
  await page.evaluate(() => {
    const all = [...document.querySelectorAll('*')]
    const card = all.find((el) => /hackathon/i.test(el.textContent || '') && el.className && /card/i.test(String(el.className)))
    if (card) card.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(700)
  await page.screenshot({ path: OUT + '/live-phone-register.png' })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(facts, null, 1))
