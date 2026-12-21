import { chromium } from 'playwright'

const PATH = '/yk27-check-4b8e1d'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--host-resolver-rules=MAP verification.yuktitsm.com 127.0.0.1'],
})
const log = (...a) => console.log(...a)

async function signIn(host, user, pass, dutyLabel, person = { name: 'Desk Test', regno: 'TEST-DESK' }) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => log('PAGEERROR', e.message))
  await page.goto(`http://${host}:5201${PATH}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('input[placeholder="Username"]', { timeout: 20000 })
  const opts = await page.locator('select option').allInnerTexts()
  log('duty options on', host, '=>', JSON.stringify(opts))
  if (dutyLabel) await page.selectOption('select', { label: dutyLabel })
  await page.fill('input[placeholder="Your name"]', person.name)
  await page.fill('input[placeholder="Register number"]', person.regno)
  await page.fill('input[placeholder="Username"]', user)
  await page.waitForSelector('input[placeholder="Password"]', { timeout: 10000 })
  await page.fill('input[placeholder="Password"]', pass)
  await page.click('button[type="submit"]')
  await page.waitForFunction(() => !document.querySelector('input[placeholder="Username"]'), { timeout: 25000 })
  await page.waitForTimeout(2500)
  return { ctx, page }
}

// ── desk volunteer, Entry counter ──────────────────────────────────────────
{
  const { ctx, page } = await signIn('127.0.0.1', 'desk-t1', 'Desk#Pass27a', 'Entry')
  let txt = await page.innerText('body')
  log('--- entry desk text ---\n' + txt.slice(0, 900))
  log('has Food pill:', /^Food$/m.test(txt), '| has Arena pill:', /^Arena$/m.test(txt), '| has Payments:', /Payments to check/.test(txt))
  await page.screenshot({ path: 'shots/v-entry.png', fullPage: true })

  await page.fill('input[placeholder^="Or type the code"]', 'YKT-22B599')
  await page.getByRole('button', { name: /^(LOOK UP|Check|Find)/i }).first().click().catch(async () => {
    await page.locator('input[placeholder^="Or type the code"]').press('Enter')
  })
  await page.waitForTimeout(3000)
  txt = await page.innerText('body')
  log('--- after lookup (entry) ---\n' + txt.slice(0, 1200))
  const row = page.locator('text=Harry').first()
  const box = page.locator('xpath=//*[contains(text(),"Harry")]/ancestor::*[.//input[@type="checkbox"]][1]//input[@type="checkbox"]').first()
  if (await box.count()) { await box.check({ force: true }); log('ticked Harry gate box') } else { log('NO CHECKBOX found for Harry', await row.count()) }
  await page.getByRole('button', { name: /^SAVE$/ }).first().click().catch(() => log('SAVE not clickable'))
  await page.waitForTimeout(3000)
  log('--- after save (entry) ---\n' + (await page.innerText('body')).slice(0, 900))
  await page.screenshot({ path: 'shots/v-entry-saved.png', fullPage: true })
  await ctx.close()
}

// ── desk volunteer, Arena counter ──────────────────────────────────────────
{
  const { ctx, page } = await signIn('127.0.0.1', 'desk-t1', 'Desk#Pass27a', 'Arena')
  await page.fill('input[placeholder^="Or type the code"]', 'YKT-22B599')
  await page.locator('input[placeholder^="Or type the code"]').press('Enter')
  await page.waitForTimeout(3000)
  const txt = await page.innerText('body')
  log('--- arena card ---\n' + txt.slice(0, 1400))
  log('stray MEMBER|FOOD TOKEN header:', /FOOD TOKEN/i.test(txt))
  await page.screenshot({ path: 'shots/v-arena.png', fullPage: true })
  await ctx.close()
}

// ── verification volunteer on the verification host ────────────────────────
{
  const { ctx, page } = await signIn('verification.yuktitsm.com', 'verif-t1', 'Verif#Pass27a', 'Payments to check', { name: 'Verify Test', regno: 'TEST-VERIF' })
  const txt = await page.innerText('body')
  log('--- verify host text ---\n' + txt.slice(0, 900))
  log('has Gate scan tab:', /Gate scan/.test(txt), '| has Payments:', /Payments to check/.test(txt))
  await page.screenshot({ path: 'shots/v-verify.png', fullPage: true })
  await ctx.close()
}

await browser.close()
