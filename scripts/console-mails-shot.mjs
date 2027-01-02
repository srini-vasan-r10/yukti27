// Local proof for the console's Sent mails tab: serve the built site, sign in
// as the super admin, open the tab, and photograph it. Runs entirely on this
// machine against the live Supabase project.
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'

const BASE = process.argv[2] || 'http://127.0.0.1:8899'
const PATH = process.argv[3] || '/yk27-admin-6d4f21c9'
const OUT = process.argv[4] || '/downloads/console-sent-mails.png'
const WIDTH = Number(process.argv[5] || 1440)
const HEIGHT = Number(process.argv[6] || 1000)
const USER = readFileSync('/home/sandbox/.vault/yukti-console-srinivasan-r-super-admin-8d6f4c/username', 'utf8').trim()
const PASS = readFileSync('/home/sandbox/.vault/yukti-console-srinivasan-r-super-admin-8d6f4c/password', 'utf8').trim()

const port = 9400 + Math.floor(Math.random() * 90)
const chrome = spawn('google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-mails-${port}`,
  `--window-size=${WIDTH},${HEIGHT}`, 'about:blank',
], { stdio: 'ignore' })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page
    } catch {}
    await sleep(250)
  }
  throw new Error('no chrome target')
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
    if (m.error) reject(new Error(JSON.stringify(m.error)))
    else resolve(m.result)
  }
}
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const mid = ++id
    pending.set(mid, { resolve, reject })
    ws.send(JSON.stringify({ id: mid, method, params }))
  })

const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400))
  return r.result.value
}

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false })

const log = []
const step = (msg) => { log.push(msg); console.log(msg) }

await send('Page.navigate', { url: `${BASE}${PATH}` })
await sleep(4000)
step('opened ' + (await evaluate('location.href')))

// Sign in: React inputs need the native setter and a real input event.
const filled = await evaluate(`(() => {
  const inputs = [...document.querySelectorAll('input')]
  const email = inputs.find(i => (i.type === 'email') || /email|mail/i.test(i.name + i.placeholder + (i.autocomplete||'')))
  const pass = inputs.find(i => i.type === 'password')
  if (!email || !pass) return { ok: false, inputs: inputs.map(i => i.type + ':' + (i.placeholder||i.name)) }
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  setter.call(email, ${JSON.stringify(USER)})
  email.dispatchEvent(new Event('input', { bubbles: true }))
  setter.call(pass, ${JSON.stringify(PASS)})
  pass.dispatchEvent(new Event('input', { bubbles: true }))
  return { ok: true }
})()`)
step('filled: ' + JSON.stringify(filled))
await sleep(500)

const clicked = await evaluate(`(() => {
  const btn = [...document.querySelectorAll('button')].find(b => /sign in|log in|signin/i.test(b.textContent || ''))
  if (!btn) return false
  btn.click()
  return true
})()`)
step('clicked sign in: ' + clicked)
await sleep(6000)
const afterLogin = await evaluate('document.body.innerText.slice(0, 400)')
step('after login: ' + afterLogin.replace(/\\s+/g, ' ').slice(0, 220))

// Open the tab: the console's section picker is a custom select.
const opened = await evaluate(`(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms))
  const byText = (t) => [...document.querySelectorAll('button, [role=option], li, a, div')]
    .filter(el => (el.textContent || '').trim() === t && el.offsetParent !== null)
  const triggers = [...document.querySelectorAll('button, [role=combobox], [aria-haspopup]')]
  for (const t of triggers) { if (/registrations|section|tab/i.test((t.textContent||'') + (t.getAttribute('aria-label')||''))) { t.click(); await sleep(600); break } }
  const opt = byText('Sent mails')[0]
  if (opt) { opt.click(); return 'clicked option' }
  return 'no option'
})()`)
step('tab: ' + opened)
await sleep(5000)

const state = await evaluate(`(() => {
  const t = document.body.innerText
  return { hasHeading: t.includes('Sent mails'), rows: document.querySelectorAll('button').length, sample: t.slice(0, 500) }
})()`)
step('state: ' + JSON.stringify(state).slice(0, 400))

const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
writeFileSync(OUT, Buffer.from(shot.data, 'base64'))
step('screenshot: ' + OUT)

// A second look at the list, further down the page, for the row treatment.
const shot2 = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
writeFileSync(OUT.replace('.png', '-viewport.png'), Buffer.from(shot2.data, 'base64'))

ws.close()
chrome.kill()
process.exit(0)
