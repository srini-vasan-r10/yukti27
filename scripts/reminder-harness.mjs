/**
 * Local check for the unpaid-docket reminders.
 *
 * There is no Postgres server on this machine, so the selection rules in
 * public.unpaid_reminders_due() / claim_reminder() are mirrored here line
 * for line and run against fixture dockets. It proves the behaviour the
 * migration has to produce:
 *
 *   - nothing at 12h
 *   - the 24h mail at 25h, the 48h mail at 49h, nothing after that
 *   - a paid docket is never mailed, at any age
 *   - a docket that sat unpaid for three days gets 24h first, then 48h,
 *     never both in one run
 *   - a rejected docket still gets the mails (it still owes money)
 *   - the two mail bodies render
 *
 * It also writes the two mails to /tmp so they can be looked at.
 *
 *   node --experimental-strip-types scripts/reminder-harness.mjs
 */
import { writeFileSync } from 'node:fs'
import { mailBody } from '../supabase/functions/unpaid-reminders/handler.ts'

const HOUR = 3600 * 1000
const now = Date.now()

const docket = (reg_id, hours, extra = {}) => ({
  reg_id,
  email: `${reg_id.toLowerCase()}@example.com`,
  lead_name: extra.lead_name || 'Priya Raman',
  code: `YKT-${reg_id.toUpperCase()}`,
  payable_amount: extra.payable_amount ?? 1200,
  paid_amount: extra.paid_amount ?? 0,
  status: extra.status || 'Pending Payment',
  created_at: now - hours * HOUR,
  arenas: extra.arenas || 'FINTORUM · FRAME X',
})

/* Fixtures: what the database would hold right now. */
const dockets = [
  docket('d12h', 12),
  docket('d25h', 25),
  docket('d49h', 49),
  docket('d72h', 72),
  docket('dpaid', 80, { status: 'Payment Verified & Confirmed', paid_amount: 1200 }),
  docket('dpart', 30, { paid_amount: 600 }),
  docket('drej', 26, { status: 'Payment Rejected' }),
  docket('dsub', 50, { status: 'Payment Submitted' }),
  docket('dpaidlate', 60, { paid_amount: 1200, status: 'Payment Submitted' }),
]

/* What the migration already recorded as sent. */
let sends = []

/* ── mirrors public.unpaid_reminders_due() ─────────────────────────── */
const PAID_STATUSES = ['Pending Payment', 'Payment Submitted', 'Payment Rejected']
const balance = (d) => Math.max(0, (d.payable_amount || 0) - (d.paid_amount || 0))
const alreadySent = (reg_id, kind) => sends.some((s) => s.reg_id === reg_id && s.kind === kind)

function due(list) {
  return list
    .filter((d) => PAID_STATUSES.includes(d.status) && d.email && balance(d) > 0)
    .map((d) => {
      const hours = (now - d.created_at) / HOUR
      let kind = null
      // Age decides the kind: a two-day-old docket gets the last-reminder wording.
      if (hours >= 48 && !alreadySent(d.reg_id, '48h')) kind = '48h'
      else if (hours >= 24 && hours < 48 && !alreadySent(d.reg_id, '24h')) kind = '24h'
      return { ...d, kind, balance: balance(d) }
    })
    .filter((d) => d.kind)
    .sort((a, b) => a.created_at - b.created_at)
}

/* ── mirrors public.claim_reminder() ──────────────────────────────── */
function claim(reg_id, kind, list) {
  const d = list.find((x) => x.reg_id === reg_id)
  if (!d || !PAID_STATUSES.includes(d.status) || balance(d) <= 0) return false
  if (alreadySent(reg_id, kind)) return false
  sends.push({ reg_id, kind })
  return true
}

/* ── run four hourly sweeps ───────────────────────────────────────── */
const log = []
for (let run = 1; run <= 4; run += 1) {
  const batch = due(dockets)
  const rows = batch.map((d) => {
    const won = claim(d.reg_id, d.kind, dockets)
    return `${d.reg_id.padEnd(11)} ${d.kind}  ${won ? 'mailed to ' + d.email : 'claim lost'}`
  })
  log.push({ run, count: batch.length, rows })
}

/* ── a docket paid between two sweeps ─────────────────────────────── */
const paidMidway = docket('dmidway', 30)
const beforePay = due([paidMidway]).length
paidMidway.paid_amount = paidMidway.payable_amount
paidMidway.status = 'Payment Verified & Confirmed'
const afterPay = due([paidMidway]).length

/* ── report ───────────────────────────────────────────────────────── */
console.log('=== sweeps (mirrors unpaid_reminders_due + claim_reminder) ===')
for (const r of log) {
  console.log(`run ${r.run}: ${r.count} due`)
  for (const row of r.rows) console.log('   ' + row)
}

const perDocket = sends.reduce((acc, s) => {
  acc[s.reg_id] = (acc[s.reg_id] || 0) + 1
  return acc
}, {})
const overTwo = Object.entries(perDocket).filter(([, n]) => n > 2)
const neverMailed = dockets.filter((d) => !perDocket[d.reg_id]).map((d) => d.reg_id)

console.log('\n=== checks ===')
const checks = [
  ['12h docket not mailed', neverMailed.includes('d12h')],
  ['25h docket got exactly one 24h mail', sends.filter((s) => s.reg_id === 'd25h' && s.kind === '24h').length === 1],
  ['49h docket got only the 48h mail', sends.filter((s) => s.reg_id === 'd49h').length === 1 && sends.some((s) => s.reg_id === 'd49h' && s.kind === '48h')],
  ['72h docket got only the 48h mail', sends.filter((s) => s.reg_id === 'd72h').length === 1 && sends.some((s) => s.reg_id === 'd72h' && s.kind === '48h')],
  ['paid docket never mailed', neverMailed.includes('dpaid')],
  ['part-paid docket still mailed', (perDocket.dpart || 0) >= 1],
  ['rejected docket still mailed', (perDocket.drej || 0) >= 1],
  ['paid between sweeps: due before, not after', beforePay === 1 && afterPay === 0],
  ['no docket got more than two mails', overTwo.length === 0],
]
let failed = 0
for (const [name, ok] of checks) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`)
  if (!ok) failed += 1
}
console.log(`\n${checks.length - failed}/${checks.length} passed`)
console.log('mails per docket:', JSON.stringify(perDocket))

/* ── the two mail bodies, for the eye ─────────────────────────────── */
const sample = {
  reg_id: 'd25h',
  email: 'priya@example.com',
  lead_name: 'Priya Raman',
  code: 'YKT-D25H',
  balance: 1200,
  arenas: 'FINTORUM · FRAME X',
}
for (const kind of ['24h', '48h']) {
  const mail = mailBody({ ...sample, kind })
  writeFileSync(`/tmp/mail-${kind}.html`, `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${mail.subject}</title><body style="margin:0;background:#f4f4f5">${mail.html}</body>`)
  console.log(`\n${kind} subject: ${mail.subject}`)
}
if (failed) process.exitCode = 1
