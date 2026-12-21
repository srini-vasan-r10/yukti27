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
await page.fill('input[placeholder="Register number"]', 'QA-01')
await page.fill('input[placeholder="Username"]', 'desk-shot')
await page.fill('input[placeholder="Password"]', 'DeskShot!2027')
await page.click('button[type=submit]')
await page.waitForSelector('text=Scanning for', { timeout: 25000 })
await page.waitForTimeout(1200)

const options = await page.$$eval('select option', (os) => os.map((o) => ({ v: o.value, t: o.textContent })))
const emporia = options.find((o) => /EMPORIA/i.test(o.t))
await page.selectOption('select', emporia.v)
await page.waitForTimeout(700)
await page.screenshot({ path: '/downloads/desk-1-arena.png', fullPage: true })

await page.fill('input[placeholder="Or type the code: YKT-XXXXXX"]', 'YKT-22B599')
await page.keyboard.press('Enter')
await page.waitForSelector('text=Gate entry', { timeout: 25000 })
await page.waitForTimeout(1200)
await page.screenshot({ path: '/downloads/desk-2-ticks.png', fullPage: true })

const stack = await page.$('div:has(> label:has-text("Gate entry"))')
if (stack) await stack.screenshot({ path: '/downloads/desk-3-already.png' })

const foodOn = await page.evaluate(() => {
  const l = [...document.querySelectorAll('label')].find((x) => /Food tokens/.test(x.textContent))
  return l ? l.querySelector('input').checked : null
})
if (foodOn === false) { await page.click('label:has-text("Food tokens")'); await page.waitForTimeout(500) }
const foodRow = await page.$('label:has-text("Food tokens")')
if (foodRow) {
  const b = await foodRow.boundingBox()
  await page.screenshot({ path: '/downloads/desk-4-food.png', clip: { x: 0, y: Math.max(0, b.y - 30), width: 390, height: 330 } })
}

await page.click('button:has-text("SAVE")')
await page.waitForSelector('text=RECORDED', { timeout: 25000 })
await page.waitForTimeout(900)
await page.screenshot({ path: '/downloads/desk-5-done.png', fullPage: true })
console.log('errors:', errs.slice(0, 4))
await browser.close()
