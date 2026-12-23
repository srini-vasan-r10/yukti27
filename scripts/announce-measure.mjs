import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5280,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
let announcements=[]
const b=await chromium.launch({channel:'chrome'})
const out=[]
async function run(w,h,name,place){
  const ctx=await b.newContext({viewport:{width:w,height:h}})
  await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
  await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
  await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
  await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(announcements)}))
  announcements=[]
  const p=await ctx.newPage()
  await p.goto('http://127.0.0.1:5280/yk27-results-5f3a91c7',{waitUntil:'load'})
  await p.waitForTimeout(2600)
  announcements=[{id:100+name.length,event_id:ev.id,event_title:ev.title,position:place,team_name:name,college:'Thiagarajar School of Management',created_at:new Date().toISOString()}]
  for(let i=0;i<30;i++){if(await p.evaluate(()=>!!document.querySelector('.wk-announce')))break;await p.waitForTimeout(250)}
  await p.waitForTimeout(1600)
  const m=await p.evaluate(()=>{
    const team=document.querySelector('.wk-announce-team'); const ev2=document.querySelector('.wk-announce-event')
    const place=document.querySelector('.wk-announce-place'); const col=document.querySelector('.wk-announce-college')
    const r=team.getBoundingClientRect(); const cs=getComputedStyle(team)
    const lh=parseFloat(cs.lineHeight)||parseFloat(cs.fontSize)*1.05
    const scale=r.height/ (team.offsetHeight||r.height)
    return {
      teamFontCssPx:parseFloat(cs.fontSize),
      teamVisualPx:Math.round(r.width), teamVisualHeight:Math.round(r.height),
      lines:Math.round(r.height/ (lh* (r.height/ (team.offsetHeight||r.height)))),
      teamCanvasPx:team.offsetHeight,
      eventPx:Math.round(ev2.getBoundingClientRect().height),
      placePx:Math.round(place.getBoundingClientRect().height),
      collegePx:Math.round(col.getBoundingClientRect().height),
      overflowX: r.width > window.innerWidth, overflowY: r.height > window.innerHeight*0.7,
    }
  })
  await p.screenshot({path:`/tmp/deck/ann-${w}-${place}-${name.length>26?'long':'short'}.png`})
  out.push({viewport:`${w}x${h}`,place,name:name.slice(0,40),...m})
  await ctx.close()
}
await run(1280,720,'Kavya & Team','winner')
await run(1920,1080,'Kavya & Team','winner')
await run(1280,720,'Thiagarajar School of Management Mavericks','winner')
await run(1920,1080,'Thiagarajar School of Management Mavericks','winner')
await run(1920,1080,'Meera & Co','runner_up')
console.log(JSON.stringify(out,null,1))
await b.close();server.close()
