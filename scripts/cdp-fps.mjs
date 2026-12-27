// Measures scroll frame timing at a given width, with the cosmos backdrop on
// and off, so the cost of the asset is a number and not a guess.
import { spawn } from 'node:child_process'

const URL_TO_OPEN = process.argv[2] || 'http://127.0.0.1:5191/'
const WIDTH = Number(process.argv[3] || 390)
const HEIGHT = Number(process.argv[4] || 844)
const DPR = Number(process.argv[5] || 2)

const port = 9500 + Math.floor(Math.random() * 300)
const chrome = spawn('google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-fps-${port}`,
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
let id = 0
const pending = new Map()
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg)
    pending.delete(msg.id)
  }
})
await new Promise((r) => ws.addEventListener('open', r))
const send = (method, params = {}) =>
  new Promise((resolve) => {
    const n = ++id
    pending.set(n, resolve)
    ws.send(JSON.stringify({ id: n, method, params }))
  })

const evaluate = async (expression) => {
  const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  return res.result && res.result.result ? res.result.result.value : undefined
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', {
  width: WIDTH, height: HEIGHT, deviceScaleFactor: DPR, mobile: WIDTH < 700,
})
await send('Page.navigate', { url: URL_TO_OPEN })
await sleep(3500)

const measure = async (label) => {
  const stats = await evaluate(`(async () => {
    const frames = []
    let last = performance.now()
    let y = 0
    for (let i = 0; i < 150; i++) {
      await new Promise((r) => requestAnimationFrame(r))
      const now = performance.now()
      frames.push(now - last)
      last = now
      y += 12
      window.scrollTo(0, y)
    }
    const sorted = [...frames].sort((a, b) => a - b)
    const mean = frames.reduce((a, b) => a + b, 0) / frames.length
    return {
      frames: frames.length,
      mean: +mean.toFixed(2),
      median: +sorted[Math.floor(sorted.length / 2)].toFixed(2),
      p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
      over20ms: frames.filter((f) => f > 20).length,
      worst: +Math.max(...frames).toFixed(2),
    }
  })()`)
  console.log(label, JSON.stringify(stats))
  return stats
}

const withBackdrop = await measure('backdrop ON ')

await evaluate(`(() => { const s = document.createElement('style'); s.textContent = '.cosmos{display:none!important}'; document.head.appendChild(s); return 1 })()`)
await sleep(1200)
await evaluate('window.scrollTo(0,0)')
await sleep(800)
const without = await measure('backdrop OFF')

console.log('delta mean ms', (withBackdrop.mean - without.mean).toFixed(2), 'delta p95', (withBackdrop.p95 - without.p95).toFixed(2))

const overflow = await evaluate(`(() => {
  const d = document.documentElement
  const wide = [...document.querySelectorAll('body *')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.right > window.innerWidth + 1 && r.width > 0 })
    .slice(0, 5)
    .map((el) => el.className || el.tagName)
  return JSON.stringify({ scrollWidth: d.scrollWidth, innerWidth: window.innerWidth, over: d.scrollWidth - window.innerWidth, wide })
})()`)
console.log('overflow', overflow)

const info = await evaluate(`(() => {
  const img = document.querySelector('.cosmos img')
  return JSON.stringify({
    present: !!img,
    complete: img ? img.complete : null,
    naturalWidth: img ? img.naturalWidth : null,
    rect: img ? img.getBoundingClientRect().toJSON() : null,
    zIndex: img ? getComputedStyle(img.parentElement).zIndex : null,
    pointerEvents: img ? getComputedStyle(img.parentElement).pointerEvents : null,
    currentSrc: img ? img.currentSrc : null,
  })
})()`)
console.log('img', info)

ws.close()
chrome.kill()
