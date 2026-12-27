// Open the entry desk in a real browser with a real session, walk its three
// tabs, and photograph each one. Dev only; nothing here ships.
//
//   node scripts/entry-check.mjs <outdir> <width> <height> [route]
import { spawn } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const OUT = process.argv[2] || '/tmp/entry'
const WIDTH = Number(process.argv[3] || 1440)
const HEIGHT = Number(process.argv[4] || 900)
const ROUTE = process.argv[5] || '/yk27-entry-2f7b93d0'
mkdirSync(OUT, { recursive: true })

const sess = JSON.parse(readFileSync(process.env.SESSION_FILE || '/tmp/sess.json', 'utf8'))
const session = {
  access_token: sess.access_token,
  refresh_token: sess.refresh_token,
  expires_at: Date.now() + 3000 * 1000,
  email: sess.user?.email || '',
  fullName: '',
  phone: '',
  college: '',
}

const HTTP = 8123
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.txt': 'text/plain', '.xml': 'application/xml' }
// A static server with the deploy's SPA fallback: every path that is not a file
// answers with index.html, exactly like the Vercel rewrite this route relies on.
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0])
  let file = join('dist', path)
  try {
    if (!statSync(file).isFile()) throw new Error('dir')
  } catch {
    file = join('dist', 'index.html')
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(HTTP, r))
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const port = 9900 + Math.floor(Math.random() * 90)
const chrome = spawn('google-chrome', [
  '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
  `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-entry-${port}`,
  `--window-size=${WIDTH},${HEIGHT}`, 'about:blank',
], { stdio: 'ignore' })

async function target() {
  for (let i = 0; i < 60; i++) {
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
const problems = []
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id)
    pending.delete(m.id)
    m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)
    return
  }
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
    problems.push({ kind: m.params.type, text: (m.params.args || []).map((a) => a.value ?? a.description).join(' ') })
  }
  if (m.method === 'Runtime.exceptionThrown') {
    problems.push({ kind: 'exception', text: m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text })
  }
}
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const mid = ++id
  pending.set(mid, { resolve, reject })
  ws.send(JSON.stringify({ id: mid, method, params }))
})

await send('Page.enable')
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 600 })
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })

// Put the session in this origin's storage first: the page reads it on mount.
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/` })
await sleep(1500)
if (process.env.NO_SESSION === '1') {
  await send('Runtime.evaluate', { expression: `localStorage.removeItem('yukti_console_session'); true`, returnByValue: true })
} else {
  await send('Runtime.evaluate', {
    expression: `localStorage.setItem('yukti_console_session', ${JSON.stringify(JSON.stringify(session))}); true`,
    returnByValue: true,
  })
}

const shot = async (name) => {
  const m = await send('Page.getLayoutMetrics')
  const h = Math.min(24000, Math.ceil(m.cssContentSize.height))
  const res = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: WIDTH, height: h, scale: 1 },
  })
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(res.data, 'base64'))
  return { file: `${OUT}/${name}.png`, width: WIDTH, height: h }
}

const open = async (name) => {
  await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}${ROUTE}` })
  await sleep(6000)
  return shot(name)
}

const clickTab = async (index, name) => {
  await send('Runtime.evaluate', {
    expression: `document.querySelectorAll('.ee-tab')[${index}]?.click(); true`,
    returnByValue: true,
  })
  await sleep(3000)
  return shot(name)
}

const out = {}
out.results = await open(`${WIDTH}-1-results`)
const title = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ title: document.title, tabs: [...document.querySelectorAll('.ee-tab')].map((b) => b.textContent), who: document.querySelector('.ee-who-mail')?.textContent, cards: document.querySelectorAll('.re-card').length })`,
  returnByValue: true,
})
out.page = JSON.parse(title.result.value)
out.bell = await clickTab(1, `${WIDTH}-2-bell`)
out.details = await clickTab(2, `${WIDTH}-3-details`)

// Optional: change one arena's venue in the form and press its Save, so the
// whole path - React state, the session, the row level policy - is exercised,
// not just the REST call underneath it.
if (process.env.SAVE_TEST === '1') {
  const done = await send('Runtime.evaluate', {
    expression: `(async () => {
      const card = document.querySelector('[data-arena="the-apex-manager"]');
      if (!card) return 'no card';
      const venue = card.querySelectorAll('input')[2];
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(venue, 'Auditorium 2');
      venue.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 300));
      const btn = [...card.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save');
      if (!btn) return 'no save button: ' + [...card.querySelectorAll('button')].map((b) => b.textContent).join(',');
      btn.click();
      await new Promise((r) => setTimeout(r, 3500));
      return [...card.querySelectorAll('div')].map((d) => d.textContent).filter((t) => t.length < 40).slice(0, 4).join(' | ');
    })()`,
    awaitPromise: true,
    returnByValue: true,
  })
  out.saveTest = done.result?.value ?? null
  if (done.exceptionDetails) out.saveError = done.exceptionDetails.exception?.description || done.exceptionDetails.text
  out.afterSave = await shot(`${WIDTH}-4-details-after-save`)
}

out.problems = problems

console.log(JSON.stringify(out, null, 2))
ws.close()
chrome.kill()
server.close()
