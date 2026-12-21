import { chromium } from 'playwright'
import fs from 'fs'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: '/tmp/vidsec', size: { width: 1440, height: 900 } } })
const page = await ctx.newPage()
const t0 = Date.now()
await page.goto('https://www.yuktitsm.com/events/management', { waitUntil: 'load' })
await page.waitForTimeout(1200)
await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('hackathon')?.scrollIntoView({ block: 'center' }) })
const marks = []
for (let i = 0; i < 200; i += 1) {
  const s = await page.evaluate(() => {
    const n = document.querySelector('#hackathon .hk-note')
    return { on: document.querySelector('.hk-inner')?.classList.contains('is-glitching') || false, txt: n ? n.textContent.slice(0, 6) : '' }
  })
  marks.push({ t: Date.now() - t0, on: s.on, txt: s.txt })
  await page.waitForTimeout(60)
}
await ctx.close()
await browser.close()
const video = fs.readdirSync('/tmp/vidsec').filter((f) => f.endsWith('.webm')).map((f) => '/tmp/vidsec/' + f).pop()
console.log('video:', video)
fs.writeFileSync('/tmp/vidsec/marks.json', JSON.stringify(marks))
const scrambled = marks.filter((m) => m.txt.length > 2 && !/^[A-Za-z]/.test(m.txt))
console.log('scrambled samples:', scrambled.length, 'of', marks.length)
console.log('first few:', JSON.stringify(scrambled.slice(0, 4)))
