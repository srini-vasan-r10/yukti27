import { chromium } from 'playwright'
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.json':'application/json','.woff2':'font/woff2','.svg':'image/svg+xml','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{const u=new URL(req.url,'http://x');let f=path.join('dist',decodeURIComponent(u.pathname));if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join('dist','index.html');res.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'});res.end(fs.readFileSync(f))})
await new Promise(r=>server.listen(5284,'127.0.0.1',r))
const base=JSON.parse(fs.readFileSync('dist/results.json','utf8')); const ev=base.events[0]
const rows=[{event_id:ev.id,position:'winner',team_name:'Kavya & Team',college:'Thiagarajar School of Management',members:''}]
const b=await chromium.launch({channel:'chrome'})
async function bake(pos) {
  const ctx=await b.newContext({viewport:{width:1920,height:1080}})
  await ctx.addInitScript(()=>localStorage.setItem('yukti_console_session',JSON.stringify({access_token:'fake',refresh_token:'fake',email:'c@y.test',expires_at:Date.now()+3600000})))
  await ctx.route('**/rest/v1/roles**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{email:'c@y.test',display_name:'C',role:'super_admin',is_active:true}])}))
  await ctx.route('**/rest/v1/event_results**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(rows)}))
  let ann=[]
  await ctx.route('**/rest/v1/result_announcements**',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(ann)}))
  const p=await ctx.newPage(); await p.goto('http://127.0.0.1:5284/yk27-results-5f3a91c7',{waitUntil:'load'})
  await p.waitForTimeout(2500)
  ann=[{id:9,event_id:ev.id,event_title:ev.title,position:pos,team_name:'Kavya & Team',college:'Thiagarajar School of Management',created_at:new Date().toISOString()}]
  let seen=false
  for(let i=0;i<220;i++){if(await p.evaluate(()=>!!document.querySelector('.wk-announce-glow'))){seen=true;break}await p.waitForTimeout(200)}
  if(!seen) throw new Error('announcement never appeared for '+pos)
  await p.waitForTimeout(1600)
  // freeze the drift at its neutral point so the baked image is the card's base state
  await p.evaluate(()=>{const g=document.querySelector('.wk-announce-glow'); if(g){g.style.animation='none'; g.style.transform='none'; g.style.opacity='1'}})
  await p.waitForTimeout(300)
  const el=await p.$('.wk-announce-glow')
  const box=await el.boundingBox()
  const out = pos==='winner' ? 'public/announce-glow.png' : 'public/announce-glow-silver.png'
  await p.evaluate(()=>{
    document.querySelectorAll('.wk-announce-body,.wk-ring,.wk-mark-layer').forEach(e=>{e.style.visibility='hidden'})
  })
  await p.waitForTimeout(400)
  const shot = out + '.full.png'
  await p.screenshot({ path: shot })
  const { execFileSync } = await import('node:child_process')
  execFileSync('python3', ['-c', `
from PIL import Image
im = Image.open('${shot}').convert('RGB')
im.resize((1280,720), Image.LANCZOS).save('${out}', optimize=True)
`])
  fs.rmSync(shot)
  console.log(pos, out, fs.statSync(out).size)
  await ctx.close()
}
await Promise.all(['winner','runner_up'].map(bake))
await b.close(); server.close()
