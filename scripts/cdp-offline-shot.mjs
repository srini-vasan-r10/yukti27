// Loads a page, waits for the service worker to take control, cuts the
// network, then reloads and screenshots what the browser still has.
//   node scripts/cdp-offline-shot.mjs <url> <width> <height> <out> [secondUrl]
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const URL_ONLINE = process.argv[2]
const WIDTH = Number(process.argv[3] || 1440)
const HEIGHT = Number(process.argv[4] || 900)
const OUT = process.argv[5]
const URL_OFFLINE = process.argv[6] || URL_ONLINE

const port = 9900 + Math.floor(Math.random() * 90)
const chrome = spawn('google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-off-${port}`,
  `--window-size=${WIDTH},${HEIGHT}`, 'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function target() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page
    } catch {}
    await sleep(250)
  }
  throw new Error('no target')
}

const page = await target()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let id = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)
  }
}
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const mid = ++id
  pending.set(mid, { resolve, reject })
  ws.send(JSON.stringify({ id: mid, method, params }))
})

await send('Page.enable')
await send('Network.enable')
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 600 })
await send('Page.navigate', { url: URL_ONLINE })
await sleep(9000)

const sw = await send('Runtime.evaluate', {
  expression: `navigator.serviceWorker.getRegistrations().then((r) => r.length)`,
  awaitPromise: true,
  returnByValue: true,
})
console.log('service workers registered:', sw.result.value)

// Cut the network completely.
await send('Network.emulateNetworkConditions', {
  offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
})

if (URL_OFFLINE !== URL_ONLINE) {
  await send('Page.navigate', { url: URL_OFFLINE })
} else {
  await send('Page.reload', { ignoreCache: false })
}
await sleep(5000)

const probe = await send('Runtime.evaluate', {
  expression: `JSON.stringify({
    online: navigator.onLine,
    title: document.title,
    hasPass: !!document.querySelector('.pass-page-wrapper'),
    note: (document.querySelector('.pass-screen-bar') || {}).innerText || '',
    bodyChars: document.body.innerText.length,
  })`,
  returnByValue: true,
})
console.log('probe:', probe.result.value)

const shot = await send('Page.captureScreenshot', {
  format: 'png',
  captureBeyondViewport: true,
  clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
})
writeFileSync(OUT, Buffer.from(shot.data, 'base64'))
console.log(JSON.stringify({ out: OUT, width: WIDTH, height: HEIGHT }))
ws.close()
chrome.kill()
