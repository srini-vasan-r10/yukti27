import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5284,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
let announcements=[]
const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext({viewport:{width:1280,height:720}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(announcements)}))
const p=await ctx.newPage()
await p.goto('http://127.0.0.1:5284/yk27-results-5f3a91c7',{waitUntil:'load'})
await p.waitForTimeout(2500)
announcements=[{id:77,event_id:ev.id,event_title:ev.title,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar School of Management',created_at:new Date().toISOString()}]
const t0=Date.now()
const samples=[]
for(let i=0;i<600;i++){
  const s=await p.evaluate(()=>{
    const t=document.body.innerText.replace(/\s+/g,' ')
    const counter=(t.match(/\d\d\s*\/\s*\d\d/)||[null])[0]
    const overlay=!!document.querySelector('.wk-announce')
    const mark=!!document.querySelector('.wk-mark-layer.is-on')
    // the slide's own title is the biggest heading on the card
    const h=document.querySelector('.wk-stage h1, .wk-stage .wk-event-title, .wk-slide h1')
    return {counter, overlay, mark, title: h?h.innerText.trim():null, overlayText: overlay? (document.querySelector('.wk-announce')?.innerText||'').replace(/\s+/g,' '):null}
  })
  samples.push({t:Date.now()-t0, ...s})
  if(Date.now()-t0 > 46000) break
  await p.waitForTimeout(80)
}
// analysis: a slide title may only appear when the mark card is off and no overlay is up;
// and once a title leaves the screen it must not come back before the rotation returns to it.
const seen=[]
const violations=[]
let lastTitle=null
for(const s of samples){
  const visible = !s.mark && !s.overlay
  const title = visible ? s.title : null
  if(title && title !== lastTitle){
    const prev = seen[seen.length-1]
    if(prev && prev.title === title && s.t - prev.t < 40000) violations.push({kind:'title came back early', title, at:s.t})
    seen.push({title, t:s.t, counter:s.counter})
    lastTitle = title
  }
  if(!title) lastTitle = null
  if(s.overlay && s.overlayText && !/KAVYA|WINNER|APEX/i.test(s.overlayText)) violations.push({kind:'overlay showing wrong content', at:s.t, text:s.overlayText.slice(0,80)})
}
const seq = seen.map(s=>`${Math.round(s.t/1000)}s ${s.counter} ${s.title}`)
console.log(JSON.stringify({samples:samples.length, sequence:seq, violations}, null, 1))
await b.close();server.close()
