import { chromium } from 'playwright'
const PATH = '/yk27-check-4b8e1d'
const browser = await chromium.launch({ channel: 'chrome', args: ['--host-resolver-rules=MAP verification.yuktitsm.com 127.0.0.1'] })
const log = (...a) => console.log(...a)
async function run(host, user, pass, dutyLabel, person, shot, extra) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1100 } })
  const page = await ctx.newPage()
  try {
    await page.goto(`http://${host}:5201${PATH}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(1200)
    const opts = await page.locator('select option').allInnerTexts()
    log(host, 'duty options:', JSON.stringify(opts))
    if (dutyLabel) await page.selectOption('select', { label: dutyLabel })
    await page.fill('input[placeholder="Your name"]', person.name)
    await page.fill('input[placeholder="Register number"]', person.regno)
    await page.fill('input[placeholder="Username"]', user)
    await page.waitForSelector('input[placeholder="Password"]', { timeout: 10000 })
    await page.fill('input[placeholder="Password"]', pass)
    await page.click('button[type="submit"]')
    await page.waitForFunction(() => !document.querySelector('input[placeholder="Username"]'), { timeout: 25000 })
    await page.waitForTimeout(2500)
    log(host, 'after sign-in:', (await page.innerText('body')).slice(0, 320).replace(/\n+/g, ' | '))
    if (extra) await extra(page)
    await page.screenshot({ path: shot, fullPage: true })
    log('shot', shot)
  } catch (e) {
    log('FAILED', host, e.message.split('\n')[0])
    await page.screenshot({ path: shot.replace('.png', '-fail.png'), fullPage: true }).catch(() => {})
  } finally { await ctx.close() }
}
await run('127.0.0.1', 'desk-t1', 'Desk#Pass27a', 'Arena', { name: 'Desk Test', regno: 'TEST-DESK' }, 'shots/v-arena.png', async (page) => {
  await page.fill('input[placeholder^="Or type the code"]', 'YKT-22B599')
  await page.locator('input[placeholder^="Or type the code"]').press('Enter')
  await page.waitForTimeout(3000)
  const t = await page.innerText('body')
  log('arena card:', t.slice(0, 1100).replace(/\n+/g, ' | '))
  log('stray MEMBER/GATEPASS header:', /GATEPASS|FOOD TOKEN/.test(t), '| team arena band:', /Team arenas/i.test(t))
})
await run('127.0.0.1', 'desk-t1', 'Desk#Pass27a', 'Food', { name: 'Desk Test', regno: 'TEST-DESK' }, 'shots/v-food.png', async (page) => {
  await page.fill('input[placeholder^="Or type the code"]', 'YKT-22B599')
  await page.locator('input[placeholder^="Or type the code"]').press('Enter')
  await page.waitForTimeout(3000)
  const t = await page.innerText('body')
  log('food card:', t.slice(0, 1100).replace(/\n+/g, ' | '))
  log('has entered-today banner:', /Already entered today/.test(t), '| days pills:', /DAYS ALREADY IN[\s\S]{0,40}/.exec(t)?.[0].replace(/\n+/g, ' '))
})
await run('verification.yuktitsm.com', 'verif-t1', 'Verif#Pass27a', 'Payments to check', { name: 'Verify Test', regno: 'TEST-VERIF' }, 'shots/v-verify.png', async (page) => {
  await page.waitForTimeout(2500)
  const t = await page.innerText('body')
  log('verify host:', t.slice(0, 500).replace(/\n+/g, ' | '))
  log('gate scan tab:', /Gate scan/.test(t), '| error line:', /only a .* can open/.test(t))
})
await browser.close()
