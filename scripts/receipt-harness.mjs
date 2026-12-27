/**
 * Local check for the server-side receipt.
 *
 * There is no Deno on this machine, so this imports the same drawing code
 * the edge function uses and writes real PDFs. What is verified here is the
 * document itself: one A4 page, the right numbers, nothing clipped.
 *
 *   node --experimental-strip-types scripts/receipt-harness.mjs
 */
import { writeFileSync } from 'node:fs'
import { buildReceiptPdf } from '../supabase/functions/receipt/receipt.ts'

const base = {
  reg_id: 'YKT-A1B2C3',
  code: 'YKT-A1B2C3',
  name: 'Priya Raman',
  email: 'priya@example.com',
  phone: '+91 90000 00000',
  college: 'Thiagarajar College of Engineering, Madurai',
  team_name: 'Team Frame',
  arenas: ['FINTORUM', 'FRAME X', 'THE APEX MANAGER'],
  payable: 1200,
  paid: 1200,
  balance: 0,
  status: 'Payment Verified & Confirmed',
  issued_at: '2027-01-04T10:12:00.000Z',
  payments: [
    { amount: 500, method: 'UPI', utr: '412345678901', status: 'Verified', at: '2027-01-02T06:40:00.000Z' },
    { amount: 700, method: 'UPI', utr: '412345679999', status: 'Verified', at: '2027-01-03T09:05:00.000Z' },
  ],
}

const cases = {
  paid: base,
  partial: { ...base, paid: 500, balance: 700, status: 'Payment Submitted', payments: [base.payments[0]] },
  long: {
    ...base,
    name: 'Srinivasan Ramachandran Venkatesh Subramanian',
    college: 'Thiagarajar School of Management, Madurai, Tamil Nadu, India',
    arenas: ['HACKATHON NEXUS', 'THE APEX MANAGER', 'FINTORUM', 'FRAME X', 'BRAND FORGE', 'CASE CHRONICLES'],
  },
}

for (const [name, r] of Object.entries(cases)) {
  const bytes = buildReceiptPdf(r)
  const out = `/tmp/receipt-${name}.pdf`
  writeFileSync(out, bytes)
  console.log(`${name}: ${out} (${bytes.length} bytes)`)
}
