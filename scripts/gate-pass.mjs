import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const URL = 'http://localhost:5199/p/YKT-22B599'

const ctx = await browser.newContext({ viewport: { width: 1280, height: 1200 }, deviceScaleFactor: 2 })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('PAGEERROR', String(e).slice(0, 300)))
await page.goto(URL, { waitUntil: 'load' })
await page.waitForSelector('.pwin-backdrop', { timeout: 25000 })
await page.waitForTimeout(2200)
const shell = await page.$('.pwin-backdrop')
console.log('window box', JSON.stringify(await shell.boundingBox()))
await shell.screenshot({ path: '/downloads/gate-pass-app.png' })
await page.screenshot({ path: '/downloads/gate-pass-page.png', fullPage: true })

// the dock icon, drawn large on its own
await page.evaluate(() => {
  const host = document.createElement('div')
  host.id = 'icon-host'
  host.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;padding:56px;background:#150A22;'
  host.innerHTML = '<span class="papp-icon" style="width:320px;height:320px;border-radius:75px"><span class="papp-sheen"></span><img src="/yukti-mark-160.png" style="width:172px;height:172px;object-fit:contain;position:relative;z-index:1"></span>'
  document.body.appendChild(host)
})
await page.waitForTimeout(500)
await (await page.$('#icon-host')).screenshot({ path: '/downloads/gate-pass-dock-icon.png' })
await page.evaluate(() => document.getElementById('icon-host').remove())

const [dl] = await Promise.all([
  page.waitForEvent('download', { timeout: 90000 }),
  page.click('button:has-text("Download PDF")'),
])
await dl.saveAs('/downloads/gate-pass.pdf')
console.log('pdf', dl.suggestedFilename())

const ctx2 = await browser.newContext({ viewport: { width: 390, height: 1000 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true })
const ph = await ctx2.newPage()
await ph.goto(URL, { waitUntil: 'load' })
await ph.waitForSelector('.gatepass', { state: 'attached', timeout: 25000 })
await ph.addStyleTag({ content: 'header,.site-header,.topbar,footer{display:none !important} body{padding-top:0 !important} .pass-page{padding-top:8px !important} .pass-ticket-view{display:block !important} .pass-mobile-view{display:none !important} .pass-actions{display:none !important}' })
await ph.evaluate(() => window.scrollTo(0, 0))
await ph.waitForTimeout(1800)
const ps = await ph.$('.pwin-backdrop')
console.log('phone box', JSON.stringify(await ps.boundingBox()))
await ps.screenshot({ path: '/downloads/gate-pass-phone.png' })
await browser.close()
