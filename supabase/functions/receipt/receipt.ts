/**
 * The receipt itself: one A4 page, drawn from the docket facts.
 *
 * Same voice and type as the rest of the site (serif wordmark, monospace
 * references, gold rule) but flat: a receipt is a document, not a poster.
 */
import { Pdf, PAGE_W, PAGE_H, INK, MUTED, GOLD, RULE } from './pdf.ts'

export type ReceiptPayment = {
  amount: number
  method?: string
  utr?: string
  status?: string
  at?: string
}

export type Receipt = {
  reg_id: string
  code: string
  name: string
  email?: string
  phone?: string
  college?: string
  team_name?: string
  arenas: string[]
  payable: number
  paid: number
  balance: number
  status: string
  /** True once the money is verified: before that this document is an acknowledgement. */
  verified: boolean
  issued_at: string
  payments: ReceiptPayment[]
}

const rupees = (n: number) =>
  'Rs. ' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })

const shortDate = (iso?: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return String(iso)
  const day = String(d.getDate()).padStart(2, '0')
  const month = d.toLocaleString('en-GB', { month: 'short' })
  return `${day} ${month} ${d.getFullYear()}`
}

const shortTime = (iso?: string) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

export function buildReceiptPdf(r: Receipt): Uint8Array {
  const pdf = new Pdf()
  const L = 48
  const R = PAGE_W - 48

  /* ── header ─────────────────────────────────────────────────────── */
  pdf.text("YUKTI '27", L, PAGE_H - 78, 26, { font: 'bold' })
  pdf.text('Thiagarajar School of Management, Madurai', L, PAGE_H - 98, 9, { color: MUTED })
  pdf.text('28-30 January 2027', L, PAGE_H - 112, 9, { color: MUTED })

  // A document handed out before the money is verified is not a receipt, and
  // must not be titled like one: it would say a delegate still owes money on a
  // payment that was already checked.
  pdf.textRight(r.verified ? 'PAYMENT RECEIPT' : 'PAYMENT ACKNOWLEDGEMENT', R, PAGE_H - 74, 10, { font: 'bold', color: GOLD })
  pdf.textRight(`Issued ${shortDate(r.issued_at)} ${shortTime(r.issued_at)}`, R, PAGE_H - 90, 8.5, { color: MUTED })
  pdf.textRight(r.status || '', R, PAGE_H - 104, 8.5, { color: MUTED })

  pdf.rect(L, PAGE_H - 128, R - L, 2, GOLD)

  /* ── docket facts ───────────────────────────────────────────────── */
  let y = PAGE_H - 158
  pdf.text('DOCKET', L, y, 8, { font: 'bold', color: MUTED })
  // The docket reference is the line a delegate recognises and quotes; the pass
  // code is a different thing and gets its own line.
  pdf.text(r.reg_id, L, y - 16, 13, { font: 'bold' })
  if (r.code && r.code !== r.reg_id) {
    pdf.text(`Pass code ${r.code}`, L, y - 30, 9, { color: MUTED })
  }

  const col2 = L + 210
  pdf.text('DELEGATE', col2, y, 8, { font: 'bold', color: MUTED })
  pdf.text(pdf.fit(r.name || 'Delegate', R - col2, 12), col2, y - 15, 12)

  y -= 42
  // The college belongs with the name, not level with the TEAM label.
  const college = pdf.fit(r.college || '', R - col2, 9.5)
  if (college) pdf.text(college, col2, y + 13, 9.5, { color: MUTED })
  if (r.team_name) {
    pdf.text('TEAM', L, y, 8, { font: 'bold', color: MUTED })
    pdf.text(pdf.fit(r.team_name, R - L, 10), L, y - 14, 10)
    y -= 14
  }

  /* ── arenas ─────────────────────────────────────────────────────── */
  y -= 26
  pdf.text('ARENAS', L, y, 8, { font: 'bold', color: MUTED })
  y -= 15
  for (const arena of r.arenas.length ? r.arenas : ['—']) {
    pdf.text(pdf.fit(arena, R - L, 10), L, y, 10)
    y -= 14
  }

  /* ── payments table ─────────────────────────────────────────────── */
  y -= 14
  pdf.line(L, y + 6, R, y + 6, RULE, 0.7)
  y -= 8
  pdf.text('METHOD', L, y, 8, { font: 'bold', color: MUTED })
  pdf.text('REFERENCE', L + 110, y, 8, { font: 'bold', color: MUTED })
  pdf.text('DATE', L + 300, y, 8, { font: 'bold', color: MUTED })
  pdf.textRight('AMOUNT', R, y, 8, { font: 'bold', color: MUTED })
  y -= 8
  pdf.line(L, y, R, y, RULE, 0.7)
  y -= 16

  // An acknowledgement has no payment line to show: printing an empty row that
  // reads Rs. 0 next to a real amount submitted is the thing that confused the
  // delegate in the first place.
  const rows = r.payments.length ? r.payments : []
  if (rows.length === 0) {
    pdf.text('No payment is recorded against this docket yet.', L, y, 10, { color: MUTED })
    y -= 13
    pdf.line(L, y + 6, R, y + 6, RULE, 0.4)
    y -= 8
  }
  for (const p of rows) {
    pdf.text(pdf.fit(p.method || 'UPI', 95, 10), L, y, 10)
    pdf.text(pdf.fit(p.utr || '—', 175, 10), L + 110, y, 10)
    pdf.text(shortDate(p.at), L + 300, y, 10, { color: MUTED })
    pdf.textRight(rupees(p.amount), R, y, 10)
    y -= 13
    if (p.status && p.status !== 'Verified') {
      pdf.text(pdf.fit(p.status, 175, 8), L + 110, y, 8, { color: MUTED })
      y -= 11
    }
    pdf.line(L, y + 6, R, y + 6, RULE, 0.4)
    y -= 8
  }

  /* ── totals ─────────────────────────────────────────────────────── */
  y -= 8
  const totX = R - 170
  pdf.text('Payable', totX, y, 10, { color: MUTED })
  pdf.textRight(rupees(r.payable), R, y, 10)
  y -= 16
  pdf.text(r.verified ? 'Paid' : 'Amount submitted', totX - 40, y, 10, { color: MUTED })
  pdf.textRight(rupees(r.verified ? r.paid : r.payable), R, y, 10, { font: 'bold' })
  y -= 18
  pdf.line(totX - 40, y + 8, R, y + 8, GOLD, 1.2)
  if (r.verified) {
    pdf.text(r.balance > 0 ? 'Balance due' : 'Balance', totX - 40, y - 6, 11, { font: 'bold' })
    pdf.textRight(rupees(r.balance), R, y - 6, 11, { font: 'bold', color: r.balance > 0 ? INK : GOLD })
  } else {
    pdf.text('Verified', totX - 40, y - 6, 11, { font: 'bold' })
    pdf.textRight('Not yet', R, y - 6, 11, { font: 'bold', color: INK })
  }

  /* ── what to do with it ─────────────────────────────────────────── */
  y -= 34
  pdf.line(L, y + 18, R, y + 18, RULE, 0.7)
  y -= 2
  pdf.text(r.verified ? 'KEEP THIS RECEIPT' : 'THIS IS AN ACKNOWLEDGEMENT, NOT A RECEIPT', L, y, 8, { font: 'bold', color: MUTED })
  y -= 14
  pdf.text(
    r.verified
      ? 'The desk matches it against your delegate pass on all three days.'
      : 'We have your payment details and are checking them. Your receipt is issued the moment the payment is verified.',
    L,
    y,
    9.5,
  )
  y -= 13
  const contact = [r.email, r.phone].filter(Boolean).join('  ·  ')
  if (contact) pdf.text(pdf.fit(contact, R - L, 9.5), L, y, 9.5, { color: MUTED })
  y -= 13
  pdf.text(
    pdf.fit(`Dockets and passes: yuktitsm.com/register · queries: events@tsm.ac.in`, R - L, 9.5),
    L,
    y,
    9.5,
    { color: MUTED },
  )

  /* ── footer, right under the content ────────────────────────────── */
  y -= 26
  pdf.line(L, y + 12, R, y + 12, RULE, 0.7)
  pdf.text(
    r.verified ? 'Computer-generated receipt. No signature is required.' : 'Computer-generated acknowledgement. No signature is required.',
    L,
    y - 2,
    8,
    { color: MUTED },
  )
  pdf.text(
    pdf.fit(`Verify at the desk against docket ${r.reg_id}${r.code && r.code !== r.reg_id ? ` (pass code ${r.code})` : ''}.`, R - L, 8),
    L,
    y - 13,
    8,
    { color: MUTED },
  )
  pdf.text('YUKTI 2027 · Thiagarajar School of Management · Madurai', L, y - 24, 8, { color: MUTED })

  return pdf.build()
}
