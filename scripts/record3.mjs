import { chromium } from 'playwright'
const BASE = 'http://127.0.0.1:5199'
const OUT = '/tmp/vid'
const badge = (text, small) => `(() => {
  const t = document.createElement('div');
  t.textContent = ${JSON.stringify(text)};
  t.style.cssText = 'position:fixed;left:${small ? 12 : 26}px;bottom:${small ? 12 : 22}px;z-index:2147483646;font:600 ${small ? 11 : 15}px/1 ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase;color:#f5d77f;background:rgba(10,4,22,.86);border:1px solid rgba(245,215,127,.5);border-radius:${small ? 8 : 10}px;padding:${small ? '9px 12px' : '12px 16px'};pointer-events:none';
  document.body.appendChild(t);
})()`
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--force-color-profile=srgb'] })
{
  const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: OUT, size: { width: 1920, height: 1080 } } })
  const page = await ctx.newPage()
  await page.goto(BASE + '/events/management', { waitUntil: 'load' })
  await page.evaluate(badge('DESKTOP 1920 · on load', false))
  await page.waitForTimeout(4200)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'center' }) })
  await page.waitForTimeout(10500)
  const v = page.video()
  await ctx.close()
  await v.saveAs(OUT + '/d3.webm')
}
{
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    recordVideo: { dir: OUT, size: { width: 390, height: 844 } },
  })
  const page = await ctx.newPage()
  await page.goto(BASE + '/events/management', { waitUntil: 'load' })
  await page.evaluate(badge('PHONE 390 · on load', true))
  await page.waitForTimeout(4200)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; const s = document.getElementById('hackathon'); if (s) s.scrollIntoView({ block: 'start' }) })
  await page.waitForTimeout(10500)
  const v = page.video()
  await ctx.close()
  await v.saveAs(OUT + '/p3.webm')
}
await browser.close()
console.log('done')
