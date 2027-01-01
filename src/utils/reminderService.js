/**
 * YUKTI '27 — the console's "Send email reminder" button.
 *
 * One POST to the unpaid-reminders function with the committee member's own
 * session token. The function decides: it checks the account still holds an
 * active role, builds the mail from the docket, and refuses a docket that is
 * paid, voided, or was reminded in the last ten minutes. The template and the
 * sender are the same ones the automatic 24-hour reminder uses.
 */
import { SUPABASE_URL } from './supabaseConfig'

const REMINDERS = `${SUPABASE_URL}/functions/v1/unpaid-reminders`

export async function sendDocketReminder(regId, accessToken) {
  if (!regId) return { ok: false, reason: 'no_docket' }
  if (!accessToken) return { ok: false, reason: 'signed_out' }

  let res
  try {
    res = await fetch(REMINDERS, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ reg_id: regId }),
    })
  } catch {
    return { ok: false, reason: 'offline' }
  }

  const body = await res.json().catch(() => ({}))
  if (res.ok && body && body.ok) {
    return { ok: true, to: body.to || '', id: body.id || '' }
  }
  return { ok: false, reason: (body && body.error) || `http_${res.status}`, status: res.status }
}
