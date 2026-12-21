import { chromium } from 'playwright'
const b = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-gpu'] })
const p = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await p.goto('http://127.0.0.1:5199/sponsors', { waitUntil: 'load' })
await p.waitForTimeout(2500)
console.log(JSON.stringify(await p.evaluate(() => {
  const tags = [...document.querySelectorAll('.blueprint-logo-tagline')]
  const tile = document.querySelector('.blueprint-logo-tile')
  const cs = tile ? getComputedStyle(tile) : null
  return { tagCount: tags.length, firstTag: tags[0] ? tags[0].textContent : null, tileH: cs && cs.height, overflow: cs && cs.overflow, names: [...document.querySelectorAll('.blueprint-logo-name')].length }
})))
await b.close()
