import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox','--disable-gpu'] })
const p = await (await b.newContext({ viewport:{width:1920,height:1080} })).newPage()
await p.goto('http://127.0.0.1:5199/events/management', { waitUntil:'load' })
await p.waitForTimeout(2200)
const out = await p.evaluate(() => {
  const s = document.getElementById('hackathon'); if (!s) return 'no section'
  return [...s.querySelectorAll('[class*="glitch"]')].map(e => {
    const r = e.getBoundingClientRect()
    return { cls: String(e.className), tag: e.tagName, txt: (e.textContent||'').slice(0,26), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
  })
})
console.log(JSON.stringify(out))
await b.close()
