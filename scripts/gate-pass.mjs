import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const URL = 'http://localhost:5199/p/YKT-22B599'

// the whole desktop, exactly 1440x810
const ctx = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 300)))
await page.goto(URL, { waitUntil: 'load' })
await page.addStyleTag({ content: 'header,.site-header,.topbar,footer{display:none !important} body{padding-top:0 !important} .pass-page{padding-top:0 !important; min-height:0 !important}' })
await page.evaluate(() => window.scrollTo(0, 0))
await page.waitForSelector('.pdesk', { timeout: 25000 })
await page.waitForTimeout(2200)
const desk = await page.$('.pdesk')
console.log('desk box', JSON.stringify(await desk.boundingBox()))
await desk.screenshot({ path: '/downloads/gate-pass-screen.png' })
const win = await page.$('.pwin')
await win.screenshot({ path: '/downloads/gate-pass-window.png' })

const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 90000 }),
  page.click('button:has-text("Download PDF")'),
])
await dl.saveAs('/downloads/gate-pass.pdf')
console.log('pdf', dl.suggestedFilename())
await browser.close()
