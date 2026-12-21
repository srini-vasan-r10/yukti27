import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })

const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
await page.goto('https://www.yuktitsm.com/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1200)
console.log('bundle:', await page.evaluate(() => [...document.querySelectorAll('script[src]')].map((s) => s.src.split('/').pop()).join(',')))
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('hackathon')?.scrollIntoView({ block: 'center' }) })
const changes = await page.evaluate(async () => {
  const z = document.querySelector('.hk-inner')
  const out = []
  const t0 = performance.now()
  let on = z.classList.contains('is-glitching')
  const id = setInterval(() => {
    const s = z.classList.contains('is-glitching')
    if (s !== on) { out.push({ t: Math.round(performance.now() - t0), on: s }); on = s }
  }, 20)
  await new Promise((r) => setTimeout(r, 12000))
  clearInterval(id)
  return out
})
const bursts = [], gaps = []
let start = null
for (const c of changes) {
  if (c.on) { if (start !== null) gaps.push(c.t - start); start = c.t }
  else if (start !== null) { bursts.push(c.t - start); start = c.t }
}
console.log('section bursts:', JSON.stringify(bursts), 'gaps:', JSON.stringify(gaps))
console.log('price:', await page.evaluate(() => (document.querySelector('#hackathon .glitch-price__glyphs') || {}).textContent))
for (let i = 0; i < 60; i += 1) {
  const on = await page.evaluate(() => {
    const z = document.querySelector('.hk-inner')
    const n = document.querySelector('#hackathon .hk-note')
    return Boolean(z && z.classList.contains('is-glitching') && n && !n.textContent.startsWith('The twelfth management'))
  })
  if (on) { await page.screenshot({ path: '/downloads/live-continuous-section.png' }); console.log('section shot'); break }
  await page.waitForTimeout(50)
}
await ctx.close()

async function bell({ width, height, mobile, file }) {
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile })
  const p = await c.newPage()
  await p.goto('https://www.yuktitsm.com/', { waitUntil: 'load' })
  await p.waitForTimeout(2200)
  await p.click('button:has(svg path[d^="M18 8A6 6"])')
  await p.waitForTimeout(500)
  await p.evaluate(() => {
    const row = document.querySelector('.notif-glitch-row')
    const list = row && row.closest('div[style*="overflow"]')
    if (list) list.style.maxHeight = '620px'
  })
  const state = () => p.evaluate(() => {
    const t = document.querySelector('.notif-glitch-row strong')
    return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
  })
  let got = false
  for (let i = 0; i < 80 && !got; i += 1) {
    if (await state()) { await p.waitForTimeout(30); continue }
    const before = await state()
    await p.locator('.notif-panel').screenshot({ path: file })
    const after = await state()
    if (!before && !after) got = true
  }
  console.log(width, 'bell shot:', got, JSON.stringify(await p.evaluate(() => {
    const t = document.querySelector('.notif-panel strong')
    const l = document.querySelector('.glitch-link')
    return { title: t ? t.innerText.trim() : null, link: l ? l.innerText.trim() : null }
  })))
  await c.close()
}
await bell({ width: 1440, height: 1000, mobile: false, file: '/downloads/live-bell-desktop.png' })
await bell({ width: 390, height: 844, mobile: true, file: '/downloads/live-bell-phone.png' })
await browser.close()
