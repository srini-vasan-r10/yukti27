import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
const page = await ctx.newPage()
const errs = []
page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)))
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })

await page.goto('http://localhost:5199/yk27-check-4b8e1d', { waitUntil: 'load' })
await page.waitForSelector('input[placeholder="Username"]', { timeout: 25000 })
await page.fill('input[placeholder="Your name"]', 'Desk Shot')
await page.fill('input[placeholder="Register number"]', 'QA-02')
await page.fill('input[placeholder="Username"]', 'desk-shot2')
await page.fill('input[placeholder="Password"]', 'DeskShot!2027')
await page.click('button[type=submit]')
await page.waitForSelector('text=Scanning for', { timeout: 30000 })
await page.waitForTimeout(1000)
const opts = await page.$$eval('select option', (os) => os.map((o) => ({ v: o.value, t: o.textContent })))
const emporia = opts.find((o) => /EMPORIA/i.test(o.t))
await page.selectOption('select', emporia.v)
await page.waitForTimeout(500)

const scan = async () => {
  await page.fill('input[placeholder="Or type the code: YKT-XXXXXX"]', 'YKT-22B599')
  await page.keyboard.press('Enter')
  await page.waitForSelector('text=Team arenas', { timeout: 30000 })
  await page.waitForTimeout(1200)
}

await scan()
await page.screenshot({ path: '/downloads/desk-t1-empty.png', fullPage: true })

const rows = await page.$$('input[type=checkbox]')
if (rows[0]) await rows[0].check()
if (rows[1]) await rows[1].check()
await page.click('button:has-text("EMPORIA")')
await page.waitForTimeout(400)
await page.screenshot({ path: '/downloads/desk-t2-part.png', fullPage: true })

await page.click('button:has-text("SAVE")')
await page.waitForSelector('text=RECORDED', { timeout: 30000 })
await page.waitForTimeout(900)
await page.screenshot({ path: '/downloads/desk-t4-done.png', fullPage: true })

await page.click('button:has-text("Scan the next pass")')
await page.waitForTimeout(800)
await scan()
await page.screenshot({ path: '/downloads/desk-t3-recorded.png', fullPage: true })
console.log('errors:', errs.slice(0, 3))
await browser.close()
