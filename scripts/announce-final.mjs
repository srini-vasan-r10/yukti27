import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5277,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''},
            {event_id:ev.id,position:'runner_up',team_name:'Meera & Co',college:'PSG Tech',members:''}]
let announcements=[]
const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext({viewport:{width:1920,height:1080}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(announcements)}))
const p=await ctx.newPage()
const errs=[];p.on('pageerror',e=>errs.push(String(e).slice(0,150)))
await p.goto('http://127.0.0.1:5277/yk27-results-5f3a91c7',{waitUntil:'load'})
const text=()=>p.evaluate(()=>document.body.innerText.replace(/\s+/g,' '))
const has=()=>p.evaluate(()=>!!document.querySelector('.wk-announce'))
let blanks=0, frames=0
const watch=setInterval(async()=>{try{const t=await text();frames++;if(t.length<120)blanks++}catch{}},150)
await p.waitForTimeout(3000)
// 1. winner
announcements=[{id:11,event_id:ev.id,event_title:ev.title,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',created_at:'2026-12-23T04:00:00Z'}]
for(let i=0;i<30;i++){if(await has())break;await p.waitForTimeout(250)}
await p.waitForTimeout(2200)
await p.screenshot({path:'/tmp/deck/ann-winner.png'})
const winnerText=await p.evaluate(()=>document.querySelector('.wk-announce')?.innerText.replace(/\s+/g,' '))
// hold, then leave
let leftAt=null
for(let i=0;i<100;i++){if(!(await has())){leftAt=i;break}await p.waitForTimeout(250)}
await p.waitForTimeout(600)
const resumedCounter=await p.evaluate(()=>(document.body.innerText.match(/\d\d\s*\/\s*\d\d/)||[null])[0])
await p.screenshot({path:'/tmp/deck/ann-resumed.png'})
// 2. runner-up next, same style
announcements=[...announcements,{id:12,event_id:ev.id,event_title:ev.title,position:'runner_up',team_name:'Meera & Co',college:'PSG Tech',created_at:'2026-12-23T04:01:00Z'}]
for(let i=0;i<30;i++){if(await has())break;await p.waitForTimeout(250)}
await p.waitForTimeout(2200)
await p.screenshot({path:'/tmp/deck/ann-runner.png'})
const runnerText=await p.evaluate(()=>document.querySelector('.wk-announce')?.innerText.replace(/\s+/g,' '))
clearInterval(watch)
console.log(JSON.stringify({winnerText,runnerText,resumedCounter,frames,blanks,errs,seen:await p.evaluate(()=>localStorage.getItem('yk27.announce.seen'))},null,1))
await b.close();server.close()
