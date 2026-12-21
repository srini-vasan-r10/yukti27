import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
async function run({ width, height, mobile, tag, file }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  await page.goto('https://www.yuktitsm.com/', { waitUntil: 'load' })
  await page.waitForTimeout(2500)
  console.log(tag, 'bundle:', await page.evaluate(() => [...document.querySelectorAll('script[src]')].map((s) => s.src.split('/').pop()).join(',')))
  await page.click('button:has(svg path[d^="M18 8A6 6"])')
  await page.waitForTimeout(600)
  console.log(tag, 'row present:', await page.evaluate(() => Boolean(document.querySelector('.notif-glitch-row'))))
  if (tag === 'desktop') {
    await page.evaluate(() => {
      const list = document.querySelector('.notif-glitch-row').closest('div[style*="overflow"]')
      if (list) list.style.maxHeight = '620px'
    })
    const spans = await page.evaluate(async () => {
      const row = document.querySelector('.notif-glitch-row')
      const title = row.querySelector('strong')
      const changes = []
      const t0 = performance.now()
      const clean = () => title.innerText.trim().startsWith('Hackathon registrations are open')
      let state = clean()
      const id = setInterval(() => {
        const c = clean()
        if (c !== state) { changes.push({ t: Math.round(performance.now() - t0), clean: c }); state = c }
      }, 20)
      await new Promise((r) => setTimeout(r, 9000))
      clearInterval(id)
      return changes
    })
    const cleanSpans = []
    for (let i = 1; i < spans.length; i += 1) if (spans[i].clean) cleanSpans.push(spans[i].t - spans[i - 1].t)
    console.log('live clean windows (ms):', JSON.stringify(cleanSpans))
  }
  for (let i = 0; i < 150; i += 1) {
    const clean = await page.evaluate(() => {
      const t = document.querySelector('.notif-glitch-row strong')
      return Boolean(t && t.innerText.trim().startsWith('Hackathon registrations are open'))
    })
    if (!clean) { await page.locator('.notif-panel').screenshot({ path: file }); console.log(tag, 'shot'); break }
    await page.waitForTimeout(40)
  }
  console.log(tag, 'announcement:', await page.evaluate(() => {
    const a = document.querySelector('.glitch-link')
    const t = document.querySelector('.notif-panel strong')
    return { title: t ? t.innerText.trim() : null, link: a ? a.innerText.trim() : null }
  }))
  await ctx.close()
}
await run({ width: 1440, height: 1000, mobile: false, tag: 'desktop', file: '/downloads/live-bell-desktop.png' })
await run({ width: 390, height: 844, mobile: true, tag: 'phone', file: '/downloads/live-bell-phone.png' })
await browser.close()
