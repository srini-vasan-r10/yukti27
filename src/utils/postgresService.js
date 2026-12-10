/**
 * YUKTI '27 — registration writer for Supabase.
 *
 * Every registration is written through the public.submit_registration() RPC.
 * That function is the only thing the public key is allowed to run: it inserts a
 * new docket, or updates the same docket when the delegate comes back with a UPI
 * reference, and it decides the status itself so a browser cannot mark its own
 * payment as verified.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export const isPostgresConfigured = () => {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_URL.includes('PLACEHOLDER') &&
      !SUPABASE_ANON_KEY.includes('PLACEHOLDER')
  )
}

const digitsOnly = (value) => {
  const cleaned = String(value == null ? '' : value).replace(/[^0-9.]/g, '')
  const parsed = Number.parseFloat(cleaned)
  return Number.isFinite(parsed) ? parsed : null
}

const memberList = (dossier) => {
  if (Array.isArray(dossier.members)) return dossier.members.filter(Boolean)
  if (Array.isArray(dossier.teamMembers)) return dossier.teamMembers.filter(Boolean)
  return String(dossier.teamMembers || '')
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
}

/**
 * Writes one registration docket. Safe to call twice with the same regId: the
 * second call fills in the payment reference instead of creating a duplicate.
 */
export const submitToPostgres = async (dossier) => {
  if (!isPostgresConfigured()) {
    return { success: false, reason: 'unconfigured' }
  }
  if (!dossier || !dossier.regId) {
    return { success: false, reason: 'missing_reg_id' }
  }

  const payload = {
    reg_id: dossier.regId,
    event_id: dossier.eventId || null,
    event_title: dossier.event || '',
    fee_amount: digitsOnly(dossier.fee),
    payable_amount: digitsOnly(dossier.payableAmount),
    participants: Number(dossier.participants) || 1,
    lead_name: dossier.name || '',
    email: dossier.email || '',
    phone: dossier.phone || '',
    college: dossier.college || '',
    academic_year: dossier.year || null,
    delegation_type: dossier.delegationType || null,
    team_name: dossier.teamName || null,
    team_members: memberList(dossier).join(', '),
    special_requirements: dossier.specialRequirements || null,
    payment_method: dossier.paymentMethod || 'UPI QR',
    transaction_ref: dossier.utr || dossier.razorpayPaymentId || '',
    status: dossier.status || 'Pending Payment',
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/submit_registration`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p: payload }),
    })

    if (!res.ok) {
      const detail = await res.text()
      throw new Error(`Database error: ${res.status} - ${detail}`)
    }

    return { success: true }
  } catch (err) {
    console.error('Error posting registration to Supabase:', err)
    return { success: false, error: err }
  }
}
