import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5283,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
const w=Number(process.argv[2]||1920), h=Number(process.argv[3]||1080)
const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext({viewport:{width:w,height:h}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:'[]'}))
const p=await ctx.newPage()
await p.goto('http://127.0.0.1:5283/yk27-results-5f3a91c7',{waitUntil:'load'})
let shot=0
for(let i=0;i<200;i++){
  const st=await p.evaluate(()=>({outro:!!document.querySelector('.wk-mark-outro.is-on'),letters:document.querySelectorAll('.wk-mark-letter').length}))
  if(st.outro){
    await p.waitForTimeout(shot===0?450:700)
    await p.screenshot({path:`/tmp/deck/outro-${shot}.png`})
    shot++
    if(shot>=2)break
  }
  await p.waitForTimeout(120)
}
console.log(JSON.stringify({shots:shot}))
await b.close();server.close()
