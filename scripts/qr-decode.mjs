import { chromium } from 'playwright'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const page = await browser.newPage()
await page.goto('file:///downloads/mail-pass-page1.png')
const result = await page.evaluate(async () => {
  const supported = 'BarcodeDetector' in window
  if (!supported) return { supported: false }
  const img = document.querySelector('img')
  const detector = new BarcodeDetector({ formats: ['qr_code'] })
  const codes = await detector.detect(img)
  return { supported: true, found: codes.length, values: codes.map((c) => c.rawValue) }
})
console.log(JSON.stringify(result))
await browser.close()
