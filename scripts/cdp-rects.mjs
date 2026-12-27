// Print the hero's live boxes at a viewport, for placing the robot and the clock.
import { spawn } from 'node:child_process'
const URL_TO_OPEN = process.argv[2]
const WIDTH = Number(process.argv[3] || 1440)
const HEIGHT = Number(process.argv[4] || 900)
const port = 9950 + Math.floor(Math.random() * 40)
const GPU = process.env.SHOT_GPU === '1'
const chrome = spawn('google-chrome', ['--headless=new', ...(GPU ? ['--enable-unsafe-swiftshader','--use-gl=swiftshader'] : ['--disable-gpu']), '--no-sandbox','--hide-scrollbars',`--remote-debugging-port=${port}`,`--user-data-dir=/tmp/cdp-rects-${port}`,`--window-size=${WIDTH},${HEIGHT}`,'about:blank'], { stdio: 'ignore' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function target(){ for(let i=0;i<40;i++){ try{ const l=await (await fetch(`http://127.0.0.1:${port}/json`)).json(); const p=l.find(t=>t.type==='page'); if(p) return p }catch{} await sleep(250) } throw new Error('no target') }
const page = await target()
const ws = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j})
let id=0; const pending=new Map()
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data); if(m.id&&pending.has(m.id)){const{resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(new Error(JSON.stringify(m.error))):resolve(m.result)}}
const send=(method,params={})=>new Promise((resolve,reject)=>{const mid=++id;pending.set(mid,{resolve,reject});ws.send(JSON.stringify({id:mid,method,params}))})
await send('Page.enable')
await send('Emulation.setDeviceMetricsOverride',{width:WIDTH,height:HEIGHT,deviceScaleFactor:1,mobile:WIDTH<600})
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
await send('Page.navigate',{url:URL_TO_OPEN})
await sleep(7000)
const r = await send('Runtime.evaluate',{expression:`(()=>{const q=(s)=>{const e=document.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return {top:Math.round(b.top),left:Math.round(b.left),w:Math.round(b.width),h:Math.round(b.height),bottom:Math.round(b.bottom),right:Math.round(b.right)}};return JSON.stringify({vw:innerWidth,vh:innerHeight,scrollWidth:document.documentElement.scrollWidth,hero:q('.hero'),copy:q('.hero-copy'),clock:q('.hero-countdown'),clockCard:q('.hero-countdown .cd-card-wrap'),pill:q('.cd-pill'),pillWrap:q('.hero-countdown-pill'),cue:q('.scroll-cue'),webgl:q('#webgl-container')})})()`,returnByValue:true})
console.log(r.result.value)
ws.close(); chrome.kill()
