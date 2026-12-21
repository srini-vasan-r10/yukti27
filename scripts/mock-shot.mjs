import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage({ viewport: { width: 390, height: 1000 }, deviceScaleFactor: 3 })
await page.goto('file:///tmp/desk-mock.html')
await page.waitForTimeout(600)
const body = await page.$('body')
await body.screenshot({ path: '/downloads/desk-table-sample.png' })
console.log('ok')
await browser.close()
