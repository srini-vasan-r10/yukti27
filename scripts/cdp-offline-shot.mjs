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

// Seed the copy a delegate would already have on the device: this run has no
// real pass code to visit, and the point of the capture is the offline path.
if (process.env.SEED_PASS === '1') {
  await send('Runtime.evaluate', {
    expression: `localStorage.setItem('yukti_offline_pass', JSON.stringify({ savedAt: new Date(Date.now() - 90 * 60 * 1000).toISOString(), data: {
      code: 'YKT-A1B2C3', reg_id: 'YKT-A1B2C3', name: 'Priya Raman', college: 'Thiagarajar College of Engineering',
      team_name: 'Team Frame', email: 'priya@example.com', phone: '+91 90000 00000',
      arenas: [{ title: 'FINTORUM' }, { title: 'FRAME X' }], verified: true, amount: 1200, status: 'Payment Verified & Confirmed'
    } }))`,
    returnByValue: true,
  })
}

const sw = await send('Runtime.evaluate', {
  expression: `navigator.serviceWorker.getRegistrations().then((r) => r.length)`,
  awaitPromise: true,
  returnByValue: true,
})
console.log('service workers registered:', sw.result.value)

// Two ways to show the no-signal state. Network emulation is the honest one,
// but headless Chrome still reaches a loopback server, so for a local capture
// DISPATCH_OFFLINE=1 flips the page's own connection flag instead and the
// service worker's cache is printed as separate evidence.
if (process.env.DISPATCH_OFFLINE === '1') {
  const keys = await send('Runtime.evaluate', {
    expression: `caches.open('yukti-static-v1').then((c) => c.keys()).then((k) => k.map((r) => new URL(r.url).pathname).join(', '))`,
    awaitPromise: true,
    returnByValue: true,
  })
  console.log('cached by the service worker:', keys.result.value)
} else {
  await send('Network.emulateNetworkConditions', {
    offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
  })
}

if (URL_OFFLINE !== URL_ONLINE) {
  await send('Page.navigate', { url: URL_OFFLINE })
} else {
  await send('Page.reload', { ignoreCache: false })
}
await sleep(5000)

if (process.env.DISPATCH_OFFLINE === '1') {
  await send('Runtime.evaluate', {
    expression: `(() => {
      Object.defineProperty(navigator, 'onLine', { get: () => false, configurable: true })
      window.dispatchEvent(new Event('offline'))
      return true
    })()`,
    returnByValue: true,
  })
  await sleep(1500)
}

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
