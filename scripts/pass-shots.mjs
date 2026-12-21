import { chromium } from 'playwright'
const PAYLOAD = JSON.parse(require('fs').readFileSync('scripts/payload.json','utf8')) || {
  reg_id: 'YK27-L2PD-DURG', code: 'YKT-22B599', name: 'Harry',
  email: 'hariniblack69@gmail.com', phone: '9177150583',
  college: 'Thiagarajar School of Management', team_name: 'Zenith Squadron',
  participants: 3, amount: 1700, status: 'Payment Verified & Confirmed',
  utr: '423198765432', verified: true, issued_at: '2026-12-21T17:10:00+00:00', sent_at: null, checked_in_at: null,
  arenas: [
    { event_id: 'emporia', title: 'EMPORIA', members: ['Harry', 'Prani', 'Srini'] },
    { event_id: 'ipl-auction', title: 'IPL AUCTION', members: ['Harry', 'Prani', 'Srini'] },
    { event_id: 'operation-z', title: 'OPERATION Z', members: ['Harry', 'Prani'] },
  ],
  pending_arenas: [], family: null,
}
const browser = await chromium.launch({ channel: 'chrome' })
for (const [name, width, height] of [['desktop', 1440, 1100], ['phone', 390, 900]]) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  await page.route('**/rest/v1/rpc/pass_by_code**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PAYLOAD) }))
  await page.goto('http://127.0.0.1:5201/p/YKT-22B599', { waitUntil: 'load', timeout: 45000 })
  await page.waitForTimeout(3500)
  const t = await page.innerText('body')
  console.log(name, 'text:', t.slice(0, 260).replace(/\n+/g, ' | '))
  await page.screenshot({ path: `shots/appwin-${name}.png`, fullPage: true })
  await ctx.close()
}
await browser.close()
