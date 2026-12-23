import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5276,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
let announcements=[]
const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext({viewport:{width:1920,height:1080}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(announcements)}))
const p=await ctx.newPage()
await p.goto('http://127.0.0.1:5276/yk27-results-5f3a91c7',{waitUntil:'load'})
await p.waitForTimeout(3000)
announcements=[{id:7,event_id:ev.id,event_title:ev.title,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',created_at:new Date().toISOString()}]
const t0=Date.now()
const timeline=[]
for(let i=0;i<50;i++){
  const s=await p.evaluate(()=>({
    overlay:!!document.querySelector('.wk-announce'),
    leaving:!!document.querySelector('.wk-announce.is-leaving'),
    counter:(document.body.innerText.match(/\d\d\s*\/\s*\d\d/)||[null])[0],
    stage:!!document.querySelector('.wk-stage'),
    canvas:!!document.querySelector('.wk-canvas'),
  }))
  timeline.push([Math.round((Date.now()-t0)/1000),s.overlay?'A':'-',s.leaving?'L':'-',s.counter,s.stage?'stage':'NOSTAGE',s.canvas?'canvas':'NOCANVAS'].join(' '))
  await p.waitForTimeout(500)
}
console.log(timeline.join('\n'))
await b.close();server.close()
