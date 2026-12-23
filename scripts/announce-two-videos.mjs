import { chromium } from 'playwright'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const types = { '.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4' }
const server = http.createServer((req,res)=>{ const u=new URL(req.url,'http://x'); let f=path.join('dist',decodeURIComponent(u.pathname)); if(!fs.existsSync(f)||fs.statSync(f).isDirectory()) f=path.join('dist','index.html'); res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'}); res.end(fs.readFileSync(f)) })
await new Promise(r=>server.listen(5282,'127.0.0.1',r))
const base = JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev = base.events[0]
const rows = [{ event_id: ev.id, position:'winner', team_name:'Kavya & Team', college:'Thiagarajar School of Management', members:'' }]

const browser = await chromium.launch({ channel:'chrome', args:['--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--autoplay-policy=no-user-gesture-required'] })

async function record({ tag, seconds, announceAt }) {
  const outDir = '/tmp/deck/frames-' + tag
  fs.rmSync(outDir, { recursive: true, force: true }); fs.mkdirSync(outDir, { recursive: true })
  let announcements = []
  const ctx = await browser.newContext({ viewport:{ width:1280, height:720 } })
  await ctx.addInitScript(() => localStorage.setItem('yukti_console_session', JSON.stringify({ access_token:'fake', refresh_token:'fake', email:'c@y.test', expires_at: Date.now()+3600000 })))
  await ctx.route('**/rest/v1/roles**', r => r.fulfill({ status:200, contentType:'application/json', body: JSON.stringify([{ email:'c@y.test', display_name:'C', role:'super_admin', is_active:true }]) }))
  await ctx.route('**/rest/v1/event_results**', r => r.fulfill({ status:200, contentType:'application/json', body: JSON.stringify(rows) }))
  await ctx.route('**/rest/v1/result_announcements**', r => r.fulfill({ status:200, contentType:'application/json', body: JSON.stringify(announcements) }))
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  const frames = []
  let n = 0
  cdp.on('Page.screencastFrame', f => {
    const file = path.join(outDir, String(n).padStart(5,'0') + '.jpg')
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
    frames.push({ file, ts: f.metadata.timestamp })
    n++
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
  })
  // The deck is on screen before the camera rolls, so the recording opens on the
  // card itself - no white browser paint, no "connecting" flash.
  await page.goto('http://127.0.0.1:5282/yk27-results-5f3a91c7', { waitUntil:'load' })
  await page.bringToFront()
  await page.waitForFunction(() => /\d\d\s*\/\s*\d\d/.test(document.body.innerText), { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(300)
  await cdp.send('Page.startScreencast', { format:'jpeg', quality:92, maxWidth:1280, maxHeight:720, everyNthFrame:1 })
  const t0 = Date.now()
  const at = async ms => { const wait = t0 + ms - Date.now(); if (wait > 0) await page.waitForTimeout(wait) }
  let counterBefore = null, counterAfter = null, blanks = 0, samples = 0
  const watch = setInterval(async () => {
    try {
      const t = await page.evaluate(() => document.body.innerText.replace(/\s+/g,' '))
      samples++
      if (t.length < 120) blanks++
    } catch {}
  }, 200)
  if (announceAt != null) {
    await at(announceAt)
    counterBefore = await page.evaluate(() => (document.body.innerText.match(/\d\d\s*\/\s*\d\d/)||[null])[0])
    announcements = [{ id: 31, event_id: ev.id, event_title: ev.title, position:'winner', team_name:'Kavya & Team', college:'Thiagarajar School of Management', created_at: new Date().toISOString() }]
  }
  await at(seconds * 1000)
  if (announceAt != null) counterAfter = await page.evaluate(() => (document.body.innerText.match(/\d\d\s*\/\s*\d\d/)||[null])[0])
  clearInterval(watch)
  await cdp.send('Page.stopScreencast').catch(() => {})
  await ctx.close()
  const list = []
  for (let i = 0; i < frames.length; i++) {
    const next = frames[i+1] ? frames[i+1].ts : frames[i].ts + 0.04
    list.push(`file '${frames[i].file}'`, `duration ${Math.max(0.01, next - frames[i].ts).toFixed(4)}`)
  }
  list.push(`file '${frames[frames.length-1].file}'`)
  fs.writeFileSync(`/tmp/deck/frames-${tag}.txt`, list.join('\n') + '\n')
  return { tag, frames: frames.length, seconds: Math.round(frames[frames.length-1].ts - frames[0].ts), blanks, samples, counterBefore, counterAfter }
}

const a = await record({ tag:'A', seconds: 40, announceAt: 5 })
const b = await record({ tag:'B', seconds: 20, announceAt: null })
console.log(JSON.stringify({ a, b }, null, 1))
await browser.close(); server.close()
