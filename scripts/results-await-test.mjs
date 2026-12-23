import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5274,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8'))
const empty=()=>({name:'',college:'',members:''})
const events=base.events.slice(0,3).map(e=>({...e,winner:empty(),runnerUp:empty(),third:empty()}))
const fixture={...base,events}
let rows=[]
const b=await chromium.launch({channel:'chrome'})
const ctx=await b.newContext({viewport:{width:1920,height:1080}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/results.json',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(fixture)}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
const p=await ctx.newPage()
const errs=[]; p.on('pageerror',e=>errs.push(String(e).slice(0,120)))
await p.goto('http://127.0.0.1:5274/yk27-results-5f3a91c7',{waitUntil:'load'})
const bodyText=()=>p.evaluate(()=>document.body.innerText.replace(/\s+/g,' '))
let blanks=0, frames=0
const watch=setInterval(async()=>{try{const t=await bodyText();frames++;if(t.length<120)blanks++}catch{}},200)
await p.waitForTimeout(2500)
const firstText=await bodyText()
await p.screenshot({path:'/tmp/deck/await-1-empty.png'})
await p.waitForTimeout(11000)
rows=[{event_id:events[0].id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
const addedAt=Date.now()
let back=null
for(let i=0;i<110;i++){
  const t=await bodyText()
  if(t.includes('Kavya & Team')){back=Math.round((Date.now()-addedAt)/1000);await p.screenshot({path:'/tmp/deck/await-2-resolved.png'});break}
  await p.waitForTimeout(500)
}
clearInterval(watch)
console.log(JSON.stringify({eventTitle:events[0].title,firstHasAwaited:firstText.includes('Result awaited'),firstHasNoName:!firstText.includes('Kavya'),rowVisibleAfterSeconds:back,frames,blanks,errs}))
await b.close();server.close()
