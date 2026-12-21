import { chromium } from 'playwright'
const SITE = process.env.SITE || 'https://www.yuktitsm.com'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const sel = ['.blueprint-top-bar','.back-breadcrumb-btn','.blueprint-container','.blueprint-header-row','.blueprint-header-left','.blueprint-title','.blueprint-gratitude-text','.blueprint-gratitude-divider','.blueprint-header-right','.blueprint-yukti26-crest-frame','.blueprint-stage-section','.blueprint-sponsor-card','.blueprint-dots-rack','.blueprint-footer-note','.subpage-wrapper']
for (const [tag, vp, extra] of [['desk', { width: 1440, height: 900 }, {}], ['ph', { width: 390, height: 844 }, { deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext({ viewport: vp, ...extra })
  const page = await ctx.newPage()
  await page.goto(SITE + '/sponsors', { waitUntil: 'load' })
  await page.waitForTimeout(2500)
  const out = await page.evaluate((sels) => {
    const rows = sels.map((s) => {
      const el = document.querySelector(s)
      if (!el) return { sel: s, missing: true }
      const r = el.getBoundingClientRect()
      const cs = getComputedStyle(el)
      return { sel: s, left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), top: Math.round(r.top + window.scrollY), maxW: cs.maxWidth, pad: cs.padding, margin: cs.margin, justify: cs.justifyContent }
    })
    const header = document.querySelector('header, .site-header, nav')
    const hr = header ? header.getBoundingClientRect() : null
    const overlapping = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) return false
      if (r.top > 120 || r.bottom < 0) return false
      const cs = getComputedStyle(el)
      if (cs.position === 'fixed' || cs.position === 'sticky') return false
      return r.top < 60 && r.height > 40 && !el.closest('header') && !['HTML','BODY'].includes(el.tagName)
    }).slice(0, 12).map((el) => {
      const r = el.getBoundingClientRect()
      return { tag: el.tagName, cls: String(el.className).slice(0, 60), top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) }
    })
    return { rows, overlapping, scrollH: document.body.scrollHeight, viewport: window.innerWidth }
  }, sel)
  console.log('== ' + tag)
  for (const r of out.rows) console.log(JSON.stringify(r))
  console.log('overlapping top elements:', JSON.stringify(out.overlapping))
  await page.screenshot({ path: `/downloads/sponsors-after-${tag}.png`, fullPage: true })
  await ctx.close()
}
await browser.close()
