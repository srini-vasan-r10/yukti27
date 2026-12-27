// Checks the assistant's edge tab against the footer at a given width: does the
// tab sit over any footer text, and does the page still have zero horizontal
// overflow.
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const URL_TO_OPEN = process.argv[2] || 'http://127.0.0.1:5191/'
const WIDTH = Number(process.argv[3] || 390)
const HEIGHT = Number(process.argv[4] || 844)
const OUT = process.argv[5] || '/downloads/v3'

const port = 9600 + Math.floor(Math.random() * 300)
const chrome = spawn('google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-f-${port}`,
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
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails))
  return r.result.value
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 600 })
await send('Page.navigate', { url: URL_TO_OPEN })
await sleep(3500)

const result = await evaluate(`(async () => {
  document.documentElement.style.scrollBehavior = 'auto';
  const out = { width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth };
  const tab = document.querySelector('.yassist-handle');
  out.tab = tab ? (() => { const r = tab.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) }; })() : null;

  window.scrollTo({ top: document.body.scrollHeight, behavior: 'instant' });
  await new Promise(r => setTimeout(r, 500));

  const footer = document.querySelector('.site-footer');
  out.footer = footer ? (() => { const r = footer.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; })() : null;

  const t = document.querySelector('.yassist-handle');
  const tr = t.getBoundingClientRect();
  const hits = [];
  if (footer) {
    for (const el of footer.querySelectorAll('*')) {
      if (!el.childElementCount && el.textContent.trim()) {
        const r = el.getBoundingClientRect();
        if (r.width && r.height && r.left < tr.right && r.right > tr.left && r.top < tr.bottom && r.bottom > tr.top) {
          hits.push(el.textContent.trim().slice(0, 40) + ' [' + Math.round(r.left) + '-' + Math.round(r.right) + ']');
        }
      }
    }
  }
  out.tabCoversFooterText = hits.slice(0, 6);
  out.tabInViewportAtBottom = tr.top >= 0 && tr.bottom <= window.innerHeight;
  return out;
})()`)

console.log(JSON.stringify(result, null, 1))
const shot = await send('Page.captureScreenshot', { format: 'png' })
writeFileSync(`${OUT}/footer-${WIDTH}.png`, Buffer.from(shot.data, 'base64'))
ws.close()
chrome.kill()
