import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5278,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar SOM',members:''}]
const b=await chromium.launch({channel:'chrome'});const ctx=await b.newContext({viewport:{width:1440,height:1000}})
await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:'[]'}))
const p=await ctx.newPage()
await p.goto('http://127.0.0.1:5278/yk27-results-5f3a91c7/enter',{waitUntil:'load'})
await p.waitForTimeout(3000)
const edit=p.locator('button.re-head').first()
if(await edit.count()) await edit.click()
await p.waitForTimeout(900)
const buttons=await p.evaluate(()=>[...document.querySelectorAll('.re-announce')].map(b=>({t:b.innerText,d:b.disabled})))
await p.screenshot({path:'/tmp/deck/ann-desk.png',fullPage:false})
console.log(JSON.stringify({buttons}))
await b.close();server.close()
