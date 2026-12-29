/**
 * YUKTI '27 — registration writer for Supabase.
 *
 * Every registration is written through the public.submit_registration() RPC.
 * That function is the only thing the public key is allowed to run: it writes
 * the docket and its event line items in one transaction, and it decides the
 * status itself so a browser cannot mark its own payment as verified.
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
 * The line items of a docket: one row per selected event, each with the fee
 * for one unit and how many units that event charges for this roster.
 */
const lineItems = (dossier) => {
  if (Array.isArray(dossier.items) && dossier.items.length) {
    return dossier.items.map((item) => ({
      event_id: item.eventId || item.event_id || '',
      event_title: item.eventTitle || item.event_title || '',
      fee_amount: Number(item.feeAmount ?? item.fee_amount ?? 0) || 0,
      quantity: Number(item.quantity ?? 1) || 1,
      team_members: (Array.isArray(item.members) ? item.members : []).join(', '),
    }))
  }
  if (dossier.eventId) {
    return [
      {
        event_id: dossier.eventId,
        event_title: dossier.event || '',
        fee_amount: digitsOnly(dossier.fee) || 0,
        quantity: 1,
        team_members: memberList(dossier).join(', '),
      },
    ]
  }
  return []
}

/**
 * Writes one registration docket with its events. Safe to call twice with the
 * same regId: the second call rewrites the docket instead of duplicating it.
 */
export const submitToPostgres = async (dossier) => {
  if (!isPostgresConfigured()) {
    return { success: false, reason: 'unconfigured' }
  }
  if (!dossier || !dossier.regId) {
    return { success: false, reason: 'missing_reg_id' }
  }

  const items = lineItems(dossier)
  const total = items.reduce((sum, item) => sum + item.fee_amount * item.quantity, 0)

  const payload = {
    reg_id: dossier.regId,
    root_reg_id: dossier.rootRegId || null,
    event_id: items[0]?.event_id || null,
    event_title: dossier.event || items.map((item) => item.event_title).join(' \u00b7 '),
    fee_amount: total,
    payable_amount: total,
    participants: Number(dossier.participants) || 1,
    lead_name: dossier.name || '',
    email: dossier.email || '',
    phone: dossier.phone || '',
    college: dossier.college || '',
    academic_year: dossier.academicYear || dossier.year || null,
    // The profile step: level -> stream -> course. Labels, not ids, so the
    // console and the exports read them without a lookup table.
    level: dossier.level || null,
    stream: dossier.stream || null,
    course: dossier.course || null,
    delegation_type: dossier.delegationType || null,
    team_name: dossier.teamName || null,
    team_members: memberList(dossier).join(', '),
    special_requirements: dossier.specialRequirements || null,
    payment_method: dossier.paymentMethod || 'Pending',
    transaction_ref: dossier.razorpayPaymentId || '',
    status: dossier.status || 'Pending Payment',
    items,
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
      let message = ''
      try {
        const body = JSON.parse(detail)
        message = body.message || body.error_description || body.hint || ''
      } catch {
        message = ''
      }
      throw new Error(message || `Database error: ${res.status} - ${detail}`)
    }

    const result = await res.json().catch(() => null)
    return { success: true, result }
  } catch (err) {
    console.error('Error posting registration to Supabase:', err)
    return { success: false, error: err }
  }
}
