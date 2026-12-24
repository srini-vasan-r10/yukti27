import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5281,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const TITLE=process.env.ANN_TITLE||ev.title
const TAG=process.env.ANN_TAG||'v2'
const POS=process.env.ANN_POS||'winner'
const rows=[{event_id:ev.id,position:POS,team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
let ann=[]
const w=Number(process.argv[2]||1920), h=Number(process.argv[3]||1080)
const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext({viewport:{width:w,height:h}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(ann)}))
const p=await ctx.newPage(); await p.goto('http://127.0.0.1:5281/yk27-results-5f3a91c7',{waitUntil:'load'})
await p.waitForTimeout(2600)
ann=[{id:5,event_id:ev.id,event_title:TITLE,position:POS,team_name:'Kavya & Team',college:'Thiagarajar School of Management',created_at:new Date().toISOString()}]
let found=false
for(let i=0;i<160;i++){if(await p.evaluate(()=>!!document.querySelector('.wk-announce'))){found=true;break}await p.waitForTimeout(200)}
console.log('overlay found:',found)
await p.waitForTimeout(Number(process.env.ANN_SETTLE||3200))
const m=await p.evaluate(()=>{const g=s=>{const e=document.querySelector(s);if(!e)return null;const c=getComputedStyle(e);const r=e.getBoundingClientRect();const sc=document.querySelector('.wk-canvas');const k=sc?sc.getBoundingClientRect().width/1920:1;return{fs:c.fontSize,lines:Math.round(r.height/parseFloat(c.lineHeight)),boxW:Math.round(r.width/k),boxH:Math.round(r.height/k)}};return{event:g('.wk-announce-event'),place:g('.wk-announce-place'),team:g('.wk-announce-team'),college:g('.wk-announce-college')}})
console.log(JSON.stringify(m))
await p.screenshot({path:`/tmp/deck/ann-${TAG}-${w}.png`})
console.log('shot',TAG,w)
await b.close();server.close()
