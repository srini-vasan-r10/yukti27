// Does the delegate results page pick up a venue written by the entry desk?
// Dev only.   node scripts/results-read-check.mjs <route> <needle>
import { spawn } from 'node:child_process'
import { readFileSync, createReadStream, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'

const ROUTE = process.argv[2]
const NEEDLE = process.argv[3]
const sess = JSON.parse(readFileSync('/tmp/sess.json', 'utf8'))
const session = {
  access_token: sess.access_token,
  refresh_token: sess.refresh_token,
  expires_at: Date.now() + 3000 * 1000,
  email: sess.user?.email || '',
  fullName: '',
  phone: '',
  college: '',
}

const HTTP = 8124
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.woff2': 'font/woff2' }
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0])
  let file = join('dist', path)
  try { if (!statSync(file).isFile()) throw new Error('dir') } catch { file = join('dist', 'index.html') }
  res.writeHead(200, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(HTTP, r))

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const port = 9900 + Math.floor(Math.random() * 90)
const chrome = spawn('google-chrome', ['--headless=new', '--disable-gpu', '--no-sandbox', `--remote-debugging-port=${port}`, `--user-data-dir=/tmp/cdp-read-${port}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' })
let page
for (let i = 0; i < 60 && !page; i++) {
  try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page') } catch {}
  if (!page) await sleep(250)
}
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let id = 0
const pending = new Map()
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data)
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result) }
}
const send = (method, params = {}) => new Promise((resolve, reject) => { const mid = ++id; pending.set(mid, { resolve, reject }); ws.send(JSON.stringify({ id: mid, method, params })) })
await send('Page.enable')
await send('Runtime.enable')
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}/` })
await sleep(1200)
await send('Runtime.evaluate', { expression: `localStorage.setItem('yukti_console_session', ${JSON.stringify(JSON.stringify(session))}); true`, returnByValue: true })
await send('Page.navigate', { url: `http://127.0.0.1:${HTTP}${ROUTE}` })
await sleep(7000)
const res = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ text: document.body.innerText.slice(0, 4000), found: document.body.innerText.includes(${JSON.stringify(NEEDLE)}), title: document.title })`,
  returnByValue: true,
})
const out = JSON.parse(res.result.value)
console.log(JSON.stringify({ route: ROUTE, needle: NEEDLE, found: out.found, title: out.title, sample: out.text.slice(0, 500) }, null, 2))
ws.close(); chrome.kill(); server.close()
