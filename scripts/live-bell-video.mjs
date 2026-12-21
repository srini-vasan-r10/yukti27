import { chromium } from 'playwright'
import fs from 'fs'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
async function run({ width, height, mobile, tag }) {
  const dir = `/tmp/vidbell-${tag}`
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, recordVideo: { dir, size: { width, height } } })
  const page = await ctx.newPage()
  const t0 = Date.now()
  await page.goto('https://www.yuktitsm.com/', { waitUntil: 'load' })
  await page.waitForTimeout(2000)
  await page.click('button:has(svg path[d^="M18 8A6 6"])')
  await page.waitForTimeout(400)
  await page.evaluate(() => {
    const row = document.querySelector('.notif-glitch-row')
    const list = row && row.closest('div[style*="overflow"]')
    if (list) list.style.maxHeight = '620px'
  })
  const marks = []
  for (let i = 0; i < 140; i += 1) {
    const s = await page.evaluate(() => {
      const t = document.querySelector('.notif-glitch-row strong')
      return t ? t.innerText.trim().slice(0, 6) : ''
    })
    marks.push({ t: Date.now() - t0, txt: s })
    await page.waitForTimeout(50)
  }
  await ctx.close()
  fs.writeFileSync(`${dir}/marks.json`, JSON.stringify(marks))
  const scr = marks.filter((m) => m.txt.length > 2 && !/^[A-Za-z]/.test(m.txt))
  console.log(tag, 'scrambled', scr.length, 'of', marks.length, 'sample', JSON.stringify(scr.slice(0, 3)))
}
await run({ width: 1440, height: 1000, mobile: false, tag: 'desktop' })
await run({ width: 390, height: 844, mobile: true, tag: 'phone' })
await browser.close()
