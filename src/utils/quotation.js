/**
 * YUKTI '27 — the line where a registration stops being payable on the site.
 *
 * Up to ₹2,000 the delegate pays here, by UPI. Above it the committee quotes the
 * entry by hand: the delegate mails their selection to the committee and the
 * committee answers with the quotation and how to pay. Nothing above the line is
 * ever charged by the site, so the mail button replaces the pay button there.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export const QUOTATION_LIMIT = 2000
export const COMMITTEE_INBOX = 'yukti@tsm.ac.in'

const QUOTE_MAIL = `${SUPABASE_URL}/functions/v1/quote-mail`

/** Strictly above the line: exactly ₹2,000 is still paid on the site. */
export const needsQuotation = (amount) => Number(amount || 0) > QUOTATION_LIMIT

/**
 * One row per arena, the way the quotation reads: the fee, how many of it, and
 * what the line comes to. A team charged once shows one unit and its members.
 */
export const quotationRows = (items = []) =>
  (Array.isArray(items) ? items : []).map((item) => {
    const fee = Number(item.feeAmount ?? item.fee_amount ?? 0)
    const qty = Math.max(1, Number(item.quantity ?? 1))
    return {
      eventId: item.eventId || item.event_id || '',
      title: item.eventTitle || item.event_title || '',
      fee,
      qty,
      amount: fee * qty,
      members: Array.isArray(item.members)
        ? item.members.filter(Boolean).join(', ')
        : String(item.team_members || ''),
    }
  })

export const quotationTotal = (rows = []) => rows.reduce((sum, row) => sum + row.amount, 0)

async function failMessage(res, fallback) {
  let detail = ''
  try {
    const body = await res.json()
    detail = body.error_description || body.message || body.error || ''
  } catch {
    detail = ''
  }
  const map = {
    signed_out: 'Your session ended. Sign in again and open this reference.',
    not_your_docket: 'This reference belongs to another address. Sign in with the address that registered.',
    under_limit: 'This docket is inside the online limit, so it pays on the site.',
    already_paid: 'This docket is already marked paid. Nothing needs a quotation.',
    cancelled: 'This reference was cancelled.',
    no_docket: 'We could not find that reference.',
    wait: 'The committee already has this quotation. Give it ten minutes before mailing again.',
  }
  return map[detail] || detail || `${fallback} (HTTP ${res.status})`
}

/**
 * Ask the committee for a quotation. The function composes the mail from the
 * docket itself, so the quotation the committee reads cannot drift from what the
 * delegate picked, and it always goes to the committee's own inbox.
 */
export async function requestQuotation({ regId, token }) {
  const res = await fetch(QUOTE_MAIL, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reg_id: regId }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'The mail did not go out'))
  return res.json()
}
