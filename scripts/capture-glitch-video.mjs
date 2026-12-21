import { chromium } from 'playwright'

const BASE = 'http://127.0.0.1:5199'
const OUT = '/tmp/vid'

const CURSOR = `
  const c = document.createElement('div');
  c.id = 'shot-cursor';
  c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;border:2px solid #fff;background:rgba(255,255,255,.22);box-shadow:0 0 0 2px rgba(0,0,0,.55),0 0 18px rgba(255,255,255,.35);pointer-events:none;z-index:2147483647;transition:transform .08s ease';
  document.body.appendChild(c);
  window.addEventListener('mousemove', (e) => {
    c.style.transform = 'translate(' + e.clientX + 'px,' + e.clientY + 'px)';
  }, true);
`

const label = (text) => `
  const t = document.createElement('div');
  t.textContent = ${'`'}${'${'}0${'}'}${'`'};
`

async function desktop(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } },
  })
  const page = await ctx.newPage()
  await page.goto(BASE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(1800)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto' })
  await page.evaluate(() => {
    const s = document.getElementById('hackathon')
    if (s) s.scrollIntoView({ block: 'center' })
  })
  await page.waitForTimeout(900)
  await page.evaluate(CURSOR)
  await page.evaluate(() => {
    const t = document.createElement('div')
    t.textContent = 'DESKTOP 1920x1080 · hover'
    t.style.cssText = 'position:fixed;left:28px;bottom:24px;z-index:2147483646;font:600 15px/1 "JetBrains Mono",ui-monospace,monospace;letter-spacing:.18em;text-transform:uppercase;color:#f5d77f;background:rgba(10,4,22,.82);border:1px solid rgba(245,215,127,.45);border-radius:10px;padding:12px 16px;pointer-events:none'
    document.body.appendChild(t)
  })

  const info = await page.evaluate(() => {
    const sec = document.getElementById('hackathon')
    if (!sec) return { found: false }
    const all = [...sec.querySelectorAll('*')]
    const hits = all.filter((e) => /hackathon/i.test(e.textContent || '') && e.children.length <= 2)
    const pick = hits.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0]
    const price = [...sec.querySelectorAll('*')].find((e) => /₹|50,000/.test(e.textContent || '') && e.children.length === 0)
    const r = pick ? pick.getBoundingClientRect() : null
    const pr = price ? price.getBoundingClientRect() : null
    return { found: true, rect: r && { x: r.x, y: r.y, w: r.width, h: r.height }, cls: pick && pick.className, price: pr && { x: pr.x, y: pr.y, w: pr.width, h: pr.height } }
  })
  console.log('DESKTOP target', JSON.stringify(info))

  // pointer travels in from the lower right
  await page.mouse.move(1700, 980)
  await page.waitForTimeout(400)
  const tx = info.rect ? info.rect.x + info.rect.w / 2 : 960
  const ty = info.rect ? info.rect.y + info.rect.h / 2 : 500
  await page.mouse.move(tx, ty, { steps: 40 })
  await page.waitForTimeout(7000)
  await page.mouse.move(tx + 420, ty + 220, { steps: 30 })
  await page.waitForTimeout(1600)
  const video = page.video()
  await ctx.close()
  await video.saveAs(OUT + '/desktop.webm')
  return info
}

async function phone(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    recordVideo: { dir: OUT, size: { width: 780, height: 1688 } },
  })
  const page = await ctx.newPage()
  await page.goto(BASE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(2000)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto' })
  const info = await page.evaluate(() => {
    const s = document.getElementById('hackathon')
    if (!s) return { found: false }
    s.scrollIntoView({ block: 'start' })
    const t = document.createElement('div')
    t.textContent = 'PHONE 390 · no tap'
    t.style.cssText = 'position:fixed;left:12px;bottom:14px;z-index:2147483646;font:600 11px/1 "JetBrains Mono",ui-monospace,monospace;letter-spacing:.14em;text-transform:uppercase;color:#f5d77f;background:rgba(10,4,22,.82);border:1px solid rgba(245,215,127,.45);border-radius:8px;padding:9px 12px;pointer-events:none'
    document.body.appendChild(t)
    return { found: true, scrollY: window.scrollY }
  })
  console.log('PHONE', JSON.stringify(info))
  await page.waitForTimeout(11000)
  const video = page.video()
  await ctx.close()
  await video.saveAs(OUT + '/phone.webm')
}

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb'] })
try {
  await desktop(browser)
  await phone(browser)
} finally {
  await browser.close()
}
console.log('done')
