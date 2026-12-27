// Drives headless Chrome over CDP: overflow check at a given width, and a real
// mouse click on a track card from a scrolled position to prove the event
// sheet lands on the viewport.
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'

const URL_TO_OPEN = process.argv[2] || 'http://127.0.0.1:5191/'
const WIDTH = Number(process.argv[3] || 390)
const HEIGHT = Number(process.argv[4] || 844)
const OUT = process.argv[5] || '/downloads/v3'

mkdirSync(OUT, { recursive: true })

const port = 9300 + Math.floor(Math.random() * 300)
const profile = `/tmp/cdp-profile-${port}`

const chrome = spawn('google-chrome', [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--hide-scrollbars',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  `--window-size=${WIDTH},${HEIGHT}`,
  'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`)
      const list = await res.json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page
    } catch {}
    await sleep(250)
  }
  throw new Error('no devtools target')
}

const page = await targets()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })

let id = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id)
    pending.delete(msg.id)
    if (msg.error) reject(new Error(JSON.stringify(msg.error)))
    else resolve(msg.result)
  }
}
function send(method, params = {}) {
  const mid = ++id
  return new Promise((resolve, reject) => {
    pending.set(mid, { resolve, reject })
    ws.send(JSON.stringify({ id: mid, method, params }))
  })
}

async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + JSON.stringify(r.exceptionDetails.exception))
  return r.result.value
}

async function shot(path, full) {
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full })
  writeFileSync(path, Buffer.from(r.data, 'base64'))
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 600 })
await send('Page.navigate', { url: URL_TO_OPEN })
await sleep(3500)

const overflow = await evaluate(`(() => {
  const de = document.documentElement;
  const wide = [...document.querySelectorAll('body *')]
    .filter(el => el.getBoundingClientRect().right > window.innerWidth + 1)
    .slice(0, 8)
    .map(el => (el.tagName + '.' + (typeof el.className === 'string' ? el.className : '')).slice(0, 60) + ' right=' + Math.round(el.getBoundingClientRect().right));
  return {
    innerWidth: window.innerWidth,
    scrollWidth: de.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    overflowPx: de.scrollWidth - window.innerWidth,
    offenders: wide,
  };
})()`)

console.log(JSON.stringify({ width: WIDTH, overflow }, null, 1))
await shot(`${OUT}/check-${WIDTH}-top.png`, false)

// Scroll down to the tracks, then click a card the way a thumb would.
await evaluate(`(() => {
  document.documentElement.style.scrollBehavior = 'auto';
  const tracks = document.querySelector('#tracks');
  const y = tracks.getBoundingClientRect().top + window.scrollY + 120;
  window.scrollTo({ top: y, behavior: 'instant' });
  return true;
})()`)
await sleep(900)

const clicked = await evaluate(`(() => {
  const btn = document.querySelector('.hv3-flag');
  if (!btn) return { error: 'no .hv3-flag' };
  const r = btn.getBoundingClientRect();
  return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), scrollY: Math.round(window.scrollY), inViewport: r.top > 0 && r.bottom < window.innerHeight };
})()`)

if (clicked && !clicked.error) {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', {
      type, x: clicked.x, y: clicked.y, button: 'left', clickCount: 1,
    })
  }
  await sleep(700)
}

const sheet = await evaluate(`(() => {
  const el = document.querySelector('.hv3-sheet');
  if (!el) return { open: false };
  const r = el.getBoundingClientRect();
  const title = el.querySelector('.hv3-sheet-title');
  return {
    open: true,
    top: Math.round(r.top),
    left: Math.round(r.left),
    width: Math.round(r.width),
    height: Math.round(r.height),
    inViewport: r.top >= 0 && r.top < window.innerHeight && r.height > 100,
    title: title ? title.textContent : null,
    scrollY: Math.round(window.scrollY),
    ancestorTransform: (() => {
      let n = el.parentElement, out = [];
      while (n && n !== document.documentElement) {
        const cs = getComputedStyle(n);
        if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none') out.push(n.tagName + '.' + n.className + ' ' + cs.transform);
        n = n.parentElement;
      }
      return out;
    })(),
  };
})()`)

console.log(JSON.stringify({ click: clicked, sheet }, null, 1))
await shot(`${OUT}/check-${WIDTH}-sheet.png`, false)

ws.close()
chrome.kill()
