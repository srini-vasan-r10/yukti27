// Full-page screenshot at a given viewport width, without the 100vh hero
// stretching to the capture height.
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const URL_TO_OPEN = process.argv[2]
const WIDTH = Number(process.argv[3] || 1440)
const HEIGHT = Number(process.argv[4] || 900)
const OUT = process.argv[5]

const port = 9900 + Math.floor(Math.random() * 90)
const GPU = process.env.SHOT_GPU === '1'
const chrome = spawn('google-chrome', [
  '--headless=new', ...(GPU ? ['--enable-unsafe-swiftshader', '--use-gl=swiftshader'] : ['--disable-gpu']), '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-shot-${port}`,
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
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 600 })
// The hackathon strip scrambles its own text on a timer; reduced motion is its
// settled state, so the capture shows the real words instead of glyphs.
await send('Emulation.setEmulatedMedia', {
  features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
})
await send('Page.navigate', { url: URL_TO_OPEN })
await sleep(9000)

const metrics = await send('Page.getLayoutMetrics')
const full = Math.min(20000, Math.ceil(metrics.cssContentSize.height))
const h = process.env.SHOT_VIEWPORT === '1' ? HEIGHT : full
// A beyond-viewport clip re-lays the page out and restarts CSS animations
// mid-capture, which leaves the flip countdown blank. Freeze the animated
// pieces first so the capture shows the settled state.
await send('Runtime.evaluate', {
  expression: `(() => {
    const st = document.createElement('style');
    st.textContent = '.cd-tile *, .cd-digit, .cd-band *{animation:none!important;transition:none!important}';
    document.head.appendChild(st);
    document.querySelectorAll('[class*="glitch"]').forEach((el) => { el.style.animation = 'none'; });
    ${process.env.SHOT_HIDE_WEBGL === '1' ? "const wc = document.getElementById('webgl-container'); if (wc) wc.style.display = 'none';" : ''}
    const hack = document.querySelector('.home-hack-title');
    if (hack) hack.textContent = 'HACKATHON';
    return true;
  })()`,
  returnByValue: true,
})
await sleep(1200)
const shot = await send('Page.captureScreenshot', {
  format: 'png',
  captureBeyondViewport: true,
  clip: { x: 0, y: 0, width: WIDTH, height: h, scale: 1 },
})
writeFileSync(OUT, Buffer.from(shot.data, 'base64'))
const probe = await send('Runtime.evaluate', {
  expression: `(() => {
    const hero = document.querySelector('.hero');
    const r = hero ? hero.getBoundingClientRect() : null;
    const cd = document.querySelector('.hero-countdown .cd-clock');
    const cr = cd ? cd.getBoundingClientRect() : null;
    return JSON.stringify({
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      pageHeight: Math.round(document.documentElement.scrollHeight),
      heroHeight: r ? Math.round(r.height) : null,
      heroBottom: r ? Math.round(r.bottom + window.scrollY) : null,
      clockRowHeight: cr ? Math.round(cr.height) : null,
      clockRowWidth: cr ? Math.round(cr.width) : null,
      viewport: window.innerHeight,
    });
  })()`,
  returnByValue: true,
})
console.log(JSON.stringify({ out: OUT, width: WIDTH, height: h, page: full, probe: JSON.parse(probe.result.value) }))
ws.close()
chrome.kill()
