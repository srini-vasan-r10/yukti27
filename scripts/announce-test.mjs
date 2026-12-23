import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5275,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8'))
const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
let announcements=[]
const b=await chromium.launch({channel:'chrome'})
const ctx=await b.newContext({viewport:{width:1920,height:1080}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(announcements)}))
const p=await ctx.newPage()
const errs=[];p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto('http://127.0.0.1:5275/yk27-results-5f3a91c7',{waitUntil:'load'})
const text=()=>p.evaluate(()=>document.body.innerText.replace(/\s+/g,' '))
const counter=()=>p.evaluate(()=>{const m=document.body.innerText.match(/(\d\d)\s*\/\s*(\d\d)/);return m?m[0].replace(/\s+/g,''):null})
const hasOverlay=()=>p.evaluate(()=>!!document.querySelector('.wk-announce'))
let blanks=0, frames=0
const watch=setInterval(async()=>{try{const t=await text();frames++;if(t.length<120)blanks++}catch{}},200)
await p.waitForTimeout(3000)
const counterBefore=await counter()
const slideBefore=(await text()).slice(0,120)
// the committee presses Announce while the deck is looping
announcements=[{id:7,event_id:ev.id,event_title:ev.title,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',created_at:new Date().toISOString()}]
const pressedAt=Date.now()
let appeared=null
for(let i=0;i<40;i++){if(await hasOverlay()){appeared=Math.round((Date.now()-pressedAt)/1000);break}await p.waitForTimeout(250)}
await p.waitForTimeout(900)
await p.screenshot({path:'/tmp/deck/announce-hold.png'})
const overlayText=await p.evaluate(()=>document.querySelector('.wk-announce')?.innerText.replace(/\s+/g,' ')||null)
const counterDuring=await counter()
// it must leave on its own and the loop must carry on from the same slide
let gone=null
for(let i=0;i<100;i++){if(!(await hasOverlay())){gone=Math.round((Date.now()-pressedAt)/1000);break}await p.waitForTimeout(250)}
await p.waitForTimeout(400)
const counterAfter=await counter()
await p.screenshot({path:'/tmp/deck/announce-resumed.png'})
// a second press of the same announcement must not replay
const seenBefore=await p.evaluate(()=>localStorage.getItem('yk27.announce.seen'))
await p.waitForTimeout(6000)
const replay=await hasOverlay()
clearInterval(watch)
console.log(JSON.stringify({appearedSeconds:appeared,overlayText,counterBefore,counterDuring,counterAfter,goneSeconds:gone,replayed:replay,seen:seenBefore,frames,blanks,errs,slideBefore},null,1))
await b.close();server.close()
