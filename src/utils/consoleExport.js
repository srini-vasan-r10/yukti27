/**
 * YUKTI '27 — the two CSV files the committee asked for.
 *
 * Built in the browser from rows the console already holds, so nothing is
 * uploaded and no file gets a public link: the phone saves a download.
 *
 * The shape is deliberately plain, because a treasurer will open it in Excel or
 * Sheets on a phone. One header row, one row per docket, text fields quoted
 * when they need it (RFC 4180 quoting, doubled quotes inside), amounts as bare
 * numbers so the column adds up, dates as YYYY-MM-DD HH:mm in IST so they sort,
 * CRLF line ends, and a UTF-8 BOM so a name with an accent survives Excel.
 */

const CRLF = '\r\n'
const BOM = '\ufeff'
const IST = 'Asia/Kolkata'

const cell = (value) => {
  if (value === null || value === undefined) return ''
  const text = String(value)
  if (text === '') return ''
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** A bare number, never "1,500": Excel has to read it as a number. */
const amount = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n.toFixed(2) : ''
}

export const whenCell = (iso) => {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || ''
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`
}

export const isVoided = (row) =>
  Boolean(row && row.voided_at) || String((row && row.status) || '').toLowerCase() === 'voided'

/** How the money on this row stands, in the words the finance file uses. */
export const moneyStatusOf = (row) => {
  const status = String((row && row.status) || '')
  const lower = status.toLowerCase()
  if (isVoided(row)) return 'Voided'
  if (lower === 'cancelled') return 'Cancelled'
  if (lower.includes('rejected')) return 'Rejected'
  if (lower.includes('verified') || lower.includes('confirmed') || (row && row.paid_at)) return 'Collected'
  return 'Pending'
}

const arenasOf = (row, itemsByDocket) => {
  const items = itemsByDocket && itemsByDocket[row.reg_id]
  if (Array.isArray(items) && items.length) {
    return items
      .map((item) => `${item.event_title}${Number(item.quantity) > 1 ? ` x${item.quantity}` : ''}`)
      .join(' | ')
  }
  return row.event_title || ''
}

const codeOf = (row) => row.payment_code || row.reg_id

const build = (columns, rows) =>
  BOM + [
    columns.map((c) => cell(c.label)).join(','),
    ...rows.map((row) => columns.map((c) => cell(c.value(row))).join(',')),
  ].join(CRLF) + CRLF

const stamp = () => {
  const d = new Date()
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d)
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || ''
  return `${get('year')}-${get('month')}-${get('day')}-${get('hour')}${get('minute')}`
}

const entriesColumns = (items) => [
  { label: 'Docket', value: (row) => row.reg_id },
  { label: 'Pass code', value: codeOf },
  { label: 'Delegate', value: (row) => row.lead_name },
  { label: 'Email', value: (row) => row.email },
  { label: 'Phone', value: (row) => row.phone },
  { label: 'College', value: (row) => row.college },
  { label: 'Contact consent', value: (row) => (row.marketing_consent === true ? 'Yes' : 'No') },
  { label: 'Consent given at', value: (row) => whenCell(row.marketing_consent_at) },
  { label: 'Team', value: (row) => row.team_name },
  { label: 'Arenas', value: (row) => arenasOf(row, items) },
  { label: 'People', value: (row) => row.participants },
  { label: 'Amount (INR)', value: (row) => amount(row.payable_amount ?? row.total_amount) },
  { label: 'Payment status', value: moneyStatusOf },
  { label: 'Pass sent', value: (row) => whenCell(row.pass_sent_at) },
  { label: 'Checked in', value: (row) => whenCell(row.checked_in_at) },
  { label: 'Received', value: (row) => whenCell(row.created_at) },
]

const financeColumns = (items) => [
  { label: 'Docket', value: (row) => row.reg_id },
  { label: 'Pass code', value: codeOf },
  { label: 'Delegate', value: (row) => row.lead_name },
  { label: 'Email', value: (row) => row.email },
  { label: 'College', value: (row) => row.college },
  { label: 'Arenas', value: (row) => arenasOf(row, items) },
  { label: 'Amount (INR)', value: (row) => amount(row.payable_amount ?? row.total_amount) },
  { label: 'Money status', value: moneyStatusOf },
  { label: 'Method', value: (row) => row.payment_method || (row.payment_proof_path ? 'UPI' : '') },
  { label: 'Reference', value: (row) => row.transaction_ref || row.reg_id },
  { label: 'Paid to handle', value: (row) => row.paid_to_handle },
  { label: 'Verified by', value: (row) => row.verified_by || row.reviewed_by_name },
  { label: 'Verified at', value: (row) => whenCell(row.verified_at || row.reviewed_at) },
  { label: 'Voided at', value: (row) => whenCell(row.voided_at) },
  { label: 'Voided by', value: (row) => row.voided_by_name || row.voided_by },
  { label: 'Void reason', value: (row) => row.void_reason },
  { label: 'Received', value: (row) => whenCell(row.created_at) },
]

/**
 * Entries: the dockets that are live. A voided docket has left the lists, so it
 * is not here; it is in the finance file, marked Voided, so the two reconcile.
 */
export function entriesCsv(dockets, itemsByDocket) {
  const rows = (dockets || []).filter((row) => !isVoided(row))
  return {
    filename: `yukti27-entries-${stamp()}.csv`,
    csv: build(entriesColumns(itemsByDocket || {}), rows),
    rows: rows.length,
    detail: { voided_left_out: (dockets || []).length - rows.length },
  }
}

/** Finance: every money row, including the voided ones and the cancelled ones. */
export function financeCsv(dockets, itemsByDocket) {
  const rows = dockets || []
  const counted = { Collected: 0, Pending: 0, Rejected: 0, Voided: 0, Cancelled: 0 }
  rows.forEach((row) => {
    const status = moneyStatusOf(row)
    counted[status] = (counted[status] || 0) + 1
  })
  return {
    filename: `yukti27-finance-${stamp()}.csv`,
    csv: build(financeColumns(itemsByDocket || {}), rows),
    rows: rows.length,
    detail: counted,
  }
}

const collectionColumns = (holderOf) => [
  { label: 'Account', value: (row) => holderOf(row.handle) },
  { label: 'UPI ID', value: (row) => row.handle },
  { label: 'Docket', value: (row) => row.reg_id },
  { label: 'Reference in the note', value: (row) => row.reg_id },
  { label: 'Delegate', value: (row) => row.lead_name },
  { label: 'Team', value: (row) => row.team_name },
  { label: 'Amount (INR)', value: (row) => amount(row.amount) },
  { label: 'Money status', value: (row) => moneyStatusOf(row) },
  { label: 'Collected at', value: (row) => whenCell(row.verified_at) },
  { label: 'Screenshot on file', value: (row) => (row.has_proof ? 'Yes' : '') },
  { label: 'Received', value: (row) => whenCell(row.created_at) },
]

/**
 * Collections: one row per docket, grouped by the account it was paid into, so
 * the treasurer can put the file beside that account's statement. `holderOf`
 * turns a UPI ID into the name on the console's slot list.
 */
export function collectionCsv(dockets, holderOf) {
  const rows = (dockets || []).slice().sort((a, b) => {
    const byHandle = String(a.handle || '').localeCompare(String(b.handle || ''))
    if (byHandle !== 0) return byHandle
    return String(a.created_at || '').localeCompare(String(b.created_at || ''))
  })
  const counted = { Collected: 0, Pending: 0, Rejected: 0, Voided: 0, Cancelled: 0 }
  rows.forEach((row) => {
    const status = moneyStatusOf(row)
    counted[status] = (counted[status] || 0) + 1
  })
  return {
    filename: `yukti27-collections-${stamp()}.csv`,
    csv: build(collectionColumns(holderOf || ((handle) => handle)), rows),
    rows: rows.length,
    detail: counted,
  }
}

/* ── per account: the summary, then the dockets behind it ───── */

/**
 * Money in each account, for the committee and for whoever reconciles it
 * against a bank statement. Two sections in one file: a summary row per handle
 * (holder, UPI ID, payments, collected, pending, whether it is the live slot),
 * then every docket with its handle, so the summary can be added up from the
 * rows underneath it and nothing has to be taken on trust.
 *
 * The counts come from the same docket rows that are printed, not from a
 * separate total, so the file always reconciles with itself.
 */
export function handlesCsv(report, itemsByDocket) {
  const slots = Array.isArray(report?.slots) ? report.slots : []
  const dockets = Array.isArray(report?.dockets) ? report.dockets : []
  const items = itemsByDocket || {}

  const slotOf = (handle) =>
    slots.find((s) => String(s.handle || '').toLowerCase() === String(handle || '').toLowerCase()) || null
  const orderOf = (handle) => {
    const index = slots.findIndex((s) => String(s.handle || '').toLowerCase() === String(handle || '').toLowerCase())
    return index === -1 ? 99 : index
  }

  // A voided or cancelled docket is not money in an account any more, and the
  // finance file already carries it: leaving it here would make the docket rows
  // add up to more than the summary above them.
  const rows = dockets
    .filter((row) => moneyStatusOf(row) !== 'Voided' && moneyStatusOf(row) !== 'Cancelled')
    .map((row) => ({ ...row, holder: (slotOf(row.handle) || {}).holder || '' }))
    .sort((a, b) => {
      const bySlot = orderOf(a.handle) - orderOf(b.handle)
      if (bySlot !== 0) return bySlot
      return String(a.created_at || '').localeCompare(String(b.created_at || ''))
    })

  const tally = new Map()
  rows.forEach((row) => {
    const key = String(row.handle || '').toLowerCase()
    const entry = tally.get(key) || { payments: 0, collected: 0, pending: 0 }
    const status = moneyStatusOf(row)
    if (status === 'Collected') {
      entry.payments += 1
      entry.collected += Number(row.amount) || 0
    } else if (status === 'Pending') {
      entry.pending += Number(row.amount) || 0
    }
    tally.set(key, entry)
  })

  const summaryHeader = ['Account', 'UPI ID', 'Payments', 'Collected (INR)', 'Still pending (INR)', 'Live now', 'In the rotation']
  const summary = slots.map((slot) => {
    const entry = tally.get(String(slot.handle || '').toLowerCase()) || { payments: 0, collected: 0, pending: 0 }
    return [
      slot.holder || '',
      slot.handle || 'not set',
      entry.payments,
      amount(entry.collected),
      amount(entry.pending),
      slot.is_current ? 'Yes' : '',
      !slot.is_active ? 'No' : slot.is_verified ? 'Yes' : 'Not verified yet',
    ]
  })
  const totals = summary.reduce(
    (acc, line) => [acc[0] + Number(line[2] || 0), acc[1] + Number(line[3] || 0), acc[2] + Number(line[4] || 0)],
    [0, 0, 0],
  )

  const docketHeader = ['Account', 'UPI ID', 'Docket', 'Delegate', 'Team', 'Arenas', 'Amount (INR)', 'Money status', 'Collected at', 'Received']
  const docketRows = rows.map((row) => [
    row.holder,
    row.handle,
    row.reg_id,
    row.lead_name,
    row.team_name,
    arenasOf(row, items),
    amount(row.amount),
    moneyStatusOf(row),
    whenCell(row.verified_at),
    whenCell(row.created_at),
  ])

  const lines = [
    'Money in each account',
    summaryHeader.map(cell).join(','),
    ...summary.map((line) => line.map(cell).join(',')),
    ['TOTAL', '', totals[0], amount(totals[1]), amount(totals[2]), '', ''].map(cell).join(','),
    '',
    'The dockets behind those numbers',
    docketHeader.map(cell).join(','),
    ...docketRows.map((line) => line.map(cell).join(',')),
  ]

  return {
    filename: `yukti27-accounts-${stamp()}.csv`,
    csv: BOM + lines.join(CRLF) + CRLF,
    rows: docketRows.length,
    detail: {
      accounts: slots.length,
      dockets: docketRows.length,
      collected: totals[1],
      pending: totals[2],
    },
  }
}

/** Hands the file to the phone. Nothing leaves the device. */
export function downloadCsv(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
