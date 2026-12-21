import { chromium } from 'playwright'
const SITE = 'https://www.yuktitsm.com'
const OUT = '/downloads'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const facts = {}
const probe = async (page) => page.evaluate(() => ({
  overlay: Boolean(document.querySelector('.page-glitch')),
  sectionGlitching: Boolean(document.querySelector('#hackathon.is-glitching')),
  title: (document.querySelector('#hackathon .glitch.hk-title .glitch__text') || {}).textContent || null,
}))
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/events/management', { waitUntil: 'load' })
  const t0 = Date.now()
  const samples = []
  for (let i = 0; i < 14; i += 1) {
    await page.waitForTimeout(200)
    samples.push({ ms: Date.now() - t0, ...(await probe(page)) })
  }
  facts.managementLoad = samples.filter((s) => s.overlay || s.sectionGlitching)
  facts.managementSamples = samples.length
  await page.screenshot({ path: OUT + '/live-mgmt-load.png' })
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await page.goto(SITE + '/register', { waitUntil: 'load' })
  await page.waitForTimeout(2500)
  facts.register = await page.evaluate(() => {
    const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,strong,b,span,p')].filter((e) => /^hackathon$/i.test((e.textContent || '').trim()))
    const head = heads[0]
    if (!head) return { found: false }
    const card = head.closest('[class*="card"], li, article, label, div')
    const txt = (card ? card.textContent : '').replace(/\s+/g, ' ').trim()
    return {
      found: true,
      cardClass: card ? String(card.className).slice(0, 80) : null,
      text: txt.slice(0, 320),
      hasRupeeAmount: /₹\s?\d/.test(txt),
      inputs: card ? card.querySelectorAll('input').length : -1,
      comingSoon: /coming soon/i.test(txt),
      notOpen: /not open/i.test(txt),
      buttons: card ? card.querySelectorAll('button').length : -1,
    }
  })
  await page.evaluate(() => {
    const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,strong,b,span,p')].filter((e) => /^hackathon$/i.test((e.textContent || '').trim()))
    if (heads[0]) heads[0].scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(700)
  await page.screenshot({ path: OUT + '/live-register-card.png' })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(facts, null, 1))
