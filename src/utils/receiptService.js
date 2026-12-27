/**
 * YUKTI '27 — the delegate's receipt, as a PDF drawn on the server.
 *
 * The receipt used to be a picture drawn in the browser from whatever the
 * page held in memory. It is now a document: the numbers come from the
 * database through the receipt edge function, so a receipt can never show a
 * figure the console does not agree with.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const FUNCTIONS = `${SUPABASE_URL}/functions/v1/receipt`

/** Fetch the receipt PDF and hand it to the browser as a download. */
export async function downloadReceiptPdf(session, regId, code) {
  if (!regId) throw new Error('No docket to draw a receipt for.')
  const token = (session && session.access_token) || ''
  if (!token) throw new Error('Sign in first, then download the receipt.')

  const res = await fetch(FUNCTIONS, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ reg_id: regId }),
  })

  if (res.status === 403) throw new Error('That receipt belongs to another docket.')
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new Error(body.error === 'signed_out' ? 'Your session expired. Sign in again.' : 'Could not draw the receipt right now.')
  }

  const blob = await res.blob()
  if (!blob || blob.size < 500) throw new Error('The receipt came back empty. Try again.')

  const name = `YUKTI27-RECEIPT-${String(code || regId).replace(/[^\w-]+/g, '')}.pdf`
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 4000)
  return name
}
