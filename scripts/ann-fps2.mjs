import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5285,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar School of Management',members:''}]
const b=await chromium.launch({channel:'chrome',args:['--disable-background-timer-throttling','--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-frame-rate-limit','--disable-gpu-vsync','--enable-gpu-rasterization','--ignore-gpu-blocklist']})
const ctx=await b.newContext({viewport:{width:1920,height:1080}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
let ann=[]
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(ann)}))
const p=await ctx.newPage(); await p.goto('http://127.0.0.1:5285/yk27-results-5f3a91c7',{waitUntil:'load'})
const measure=async(label)=>p.evaluate((label)=>new Promise(done=>{
  const ts=[];const t0=performance.now()
  const step=t=>{ts.push(t);if(t-t0<4000)requestAnimationFrame(step);else{const g=[];for(let i=1;i<ts.length;i++)g.push(ts[i]-ts[i-1]);g.sort((a,b)=>a-b);done({label,frames:ts.length,fps:+(ts.length/((ts[ts.length-1]-ts[0])/1000)).toFixed(1),p50:+g[Math.floor(g.length*0.5)].toFixed(1),p95:+g[Math.floor(g.length*0.95)].toFixed(1),max:+g[g.length-1].toFixed(1)})}}
  requestAnimationFrame(step)}),label)
await p.waitForTimeout(3000)
console.log(JSON.stringify(await measure('event-slide baseline')))
ann=[{id:88,event_id:ev.id,event_title:ev.title,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar School of Management',created_at:new Date().toISOString()}]
for(let i=0;i<220;i++){if(await p.evaluate(()=>!!document.querySelector('.wk-announce-glow')))break;await p.waitForTimeout(200)}
await p.waitForTimeout(1500)
console.log(JSON.stringify(await measure('announcement as built')))
await p.evaluate(()=>{const g=document.querySelector('.wk-announce-glow');if(g)g.style.display='none'})
await p.waitForTimeout(600)
console.log(JSON.stringify(await measure('announcement, glow display:none')))
await p.evaluate(()=>{const g=document.querySelector('.wk-announce-glow');if(g){g.style.display='';g.style.animation='none';g.style.transform='none'}})
await p.waitForTimeout(600)
console.log(JSON.stringify(await measure('announcement, glow static')))
await p.evaluate(()=>{const a=document.querySelector('.wk-announce');if(a){a.style.animation='none';a.style.filter='none';a.style.transform='none'};document.querySelectorAll('.wk-announce *').forEach(e=>{e.style.animation='none';e.style.filter='none';e.style.textShadow='none'})})
await p.waitForTimeout(600)
console.log(JSON.stringify(await measure('announcement, everything static')))
await b.close();server.close()
