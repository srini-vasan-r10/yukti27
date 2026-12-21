import { chromium } from 'playwright'
const BASE = 'http://127.0.0.1:5199'
const OUT = '/tmp/vid'
const cursorScript = (size) => `(() => {
  const c = document.createElement('div');
  c.id = 'shot-cursor';
  c.style.cssText = 'position:fixed;left:0;top:0;width:${size}px;height:${size}px;margin:-${size / 2}px 0 0 -${size / 2}px;border-radius:50%;border:2.5px solid #f5d77f;background:rgba(245,215,127,.18);box-shadow:0 0 0 2px rgba(0,0,0,.6),0 0 22px rgba(245,215,127,.55);pointer-events:none;z-index:2147483647';
  document.body.appendChild(c);
  const put = (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; };
  window.addEventListener('mousemove', put, true);
})()`
const badge = (text) => `(() => {
  const t = document.createElement('div');
  t.textContent = ${JSON.stringify(text)};
  t.style.cssText = 'position:fixed;left:26px;bottom:22px;z-index:2147483646;font:600 15px/1 ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase;color:#f5d77f;background:rgba(10,4,22,.86);border:1px solid rgba(245,215,127,.5);border-radius:10px;padding:12px 16px;pointer-events:none';
  document.body.appendChild(t);
})()`
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb'] })
{
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } } })
  const page = await ctx.newPage()
  await page.goto(BASE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(1800)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(1100)
  await page.evaluate(cursorScript(26))
  await page.evaluate(badge('DESKTOP 1920 · hover'))
  const box = await page.evaluate(() => {
    const el = document.querySelector('#hackathon .glitch.hk-title') || document.querySelector('#hackathon .glitch')
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, cls: String(el.className) }
  })
  console.log('desktop target', JSON.stringify(box))
  await page.mouse.move(1760, 1010)
  await page.waitForTimeout(500)
  if (box) await page.mouse.move(box.x, box.y, { steps: 45 })
  await page.waitForTimeout(800)
  console.log('after hover class', await page.evaluate(() => { const el = document.querySelector('#hackathon .glitch.hk-title'); return el ? String(el.className) : 'gone' }))
  await page.waitForTimeout(6500)
  if (box) await page.mouse.move(box.x + 300, box.y + 190, { steps: 30 })
  await page.waitForTimeout(1700)
  const v = page.video()
  await ctx.close()
  await v.saveAs(OUT + '/desktop2.webm')
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    recordVideo: { dir: OUT, size: { width: 780, height: 1688 } },
  })
  const page = await ctx.newPage()
  await page.goto(BASE + '/events/management', { waitUntil: 'load' })
  await page.waitForTimeout(2000)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'start' }) })
  await page.evaluate(badge('PHONE 390 · no tap'))
  await page.waitForTimeout(12000)
  const v = page.video()
  await ctx.close()
  await v.saveAs(OUT + '/phone2.webm')
}
await browser.close()
console.log('done')
