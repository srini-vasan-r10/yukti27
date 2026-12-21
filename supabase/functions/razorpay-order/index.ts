/**
 * YUKTI '27 — Razorpay order + signature verification.
 *
 * Why this exists: the key secret must never reach a browser. The site
 * creates the order and verifies the payment here, then marks the docket
 * paid. The browser only ever holds the public key_id.
 *
 * POST { action: "create", reg_id }
 *   → { ok, order_id, amount, currency, key_id, prefill }
 *   The amount is recomputed from the docket's line items, never taken
 *   from the request.
 *
 * POST { action: "verify", reg_id, razorpay_order_id, razorpay_payment_id, razorpay_signature }
 *   → { ok, reg_id, status }
 *
 * Secrets (Supabase → Edge Functions → Secrets):
 *   RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are injected by the platform.
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })

const env = (key: string) => {
  const value = Deno.env.get(key)
  if (!value) throw new Error(`${key} is not set on this function`)
  return value
}

const SUPABASE_URL = () => env('SUPABASE_URL').replace(/\/+$/, '')
const SERVICE_KEY = () => env('SUPABASE_SERVICE_ROLE_KEY')

const rest = (path: string, init: RequestInit = {}) =>
  fetch(`${SUPABASE_URL()}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: SERVICE_KEY(),
      Authorization: `Bearer ${SERVICE_KEY()}`,
      'Content-Type': 'application/json',
      ...(init.headers || {}),
    },
  })

async function loadDocket(regId: string) {
  const res = await rest(
    `registrations?reg_id=eq.${encodeURIComponent(regId)}&select=reg_id,payable_amount,total_amount,status,razorpay_order_id,lead_name,email,phone`,
  )
  if (!res.ok) throw new Error(`Could not read the docket (${res.status})`)
  const rows = await res.json()
  return Array.isArray(rows) && rows.length ? rows[0] : null
}

/**
 * The hackathon is not confirmed, so it is not for sale. The site never lets it
 * into a docket, and this refuses any docket that carries it anyway - an order
 * for it cannot be created, and a payment for one cannot be verified.
 */
const HACKATHON_EVENT_ID = 'hackathon-nexus'

async function docketHasClosedArena(regId: string) {
  const res = await rest(
    `registration_items?reg_id=eq.${encodeURIComponent(regId)}&event_id=eq.${HACKATHON_EVENT_ID}&select=event_id`,
  )
  if (!res.ok) throw new Error(`Could not read the docket lines (${res.status})`)
  const rows = await res.json()
  return Array.isArray(rows) && rows.length > 0
}

async function docketTotal(regId: string) {
  const res = await rest(
    `registration_items?reg_id=eq.${encodeURIComponent(regId)}&select=fee_amount,quantity`,
  )
  if (!res.ok) throw new Error(`Could not read the docket lines (${res.status})`)
  const rows = await res.json()
  const total = (Array.isArray(rows) ? rows : []).reduce(
    (sum, row) => sum + (Number(row.fee_amount) || 0) * (Number(row.quantity) || 1),
    0,
  )
  return Math.round(total)
}

async function razorpay(path: string, body: unknown) {
  const auth = btoa(`${env('RAZORPAY_KEY_ID')}:${env('RAZORPAY_KEY_SECRET')}`)
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let parsed: any = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = { raw: text }
  }
  if (!res.ok) {
    throw new Error(parsed?.error?.description || parsed?.message || `Razorpay said ${res.status}`)
  }
  return parsed
}

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405)

  let body: any
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'Body must be JSON' }, 400)
  }

  const action = String(body?.action || '')
  const regId = String(body?.reg_id || '').trim()
  if (!regId) return json({ ok: false, error: 'reg_id is required' }, 400)

  try {
    if (action === 'create') {
      const docket = await loadDocket(regId)
      if (!docket) return json({ ok: false, error: 'Unknown docket' }, 404)
      if (String(docket.status || '') === 'Payment Verified & Confirmed') {
        return json({ ok: false, error: 'This docket is already paid' }, 409)
      }

      if (await docketHasClosedArena(regId)) {
        return json(
          {
            ok: false,
            error:
              'The hackathon is not open for registration: it is not confirmed yet. Nothing can be paid for it.',
          },
          409,
        )
      }

      const total = await docketTotal(regId)
      if (!total || total < 1) return json({ ok: false, error: 'This docket has no payable events' }, 400)

      const order = await razorpay('orders', {
        amount: total * 100,
        currency: 'INR',
        receipt: regId,
        notes: { reg_id: regId, site: 'yukti27' },
      })

      const patch = await rest(`registrations?reg_id=eq.${encodeURIComponent(regId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({ razorpay_order_id: order.id, total_amount: total, updated_at: new Date().toISOString() }),
      })
      if (!patch.ok) throw new Error(`Could not store the order id (${patch.status})`)

      return json({
        ok: true,
        order_id: order.id,
        amount: total * 100,
        currency: 'INR',
        key_id: env('RAZORPAY_KEY_ID'),
        prefill: {
          name: docket.lead_name || '',
          email: docket.email || '',
          contact: docket.phone || '',
        },
      })
    }

    if (action === 'verify') {
      const orderId = String(body?.razorpay_order_id || '')
      const paymentId = String(body?.razorpay_payment_id || '')
      const signature = String(body?.razorpay_signature || '')
      if (!orderId || !paymentId || !signature) {
        return json({ ok: false, error: 'order id, payment id and signature are required' }, 400)
      }

      const expected = await hmacHex(env('RAZORPAY_KEY_SECRET'), `${orderId}|${paymentId}`)
      if (!sameSecret(expected, signature)) {
        return json({ ok: false, error: 'Signature does not match' }, 400)
      }

      if (await docketHasClosedArena(regId)) {
        return json(
          {
            ok: false,
            error:
              'The hackathon is not open for registration: it is not confirmed yet. Nothing can be paid for it.',
          },
          409,
        )
      }

      const docket = await loadDocket(regId)
      if (!docket) return json({ ok: false, error: 'Unknown docket' }, 404)
      if (docket.razorpay_order_id && docket.razorpay_order_id !== orderId) {
        return json({ ok: false, error: 'Order does not belong to this docket' }, 409)
      }

      const patch = await rest(`registrations?reg_id=eq.${encodeURIComponent(regId)}`, {
        method: 'PATCH',
        headers: { Prefer: 'return=minimal' },
        body: JSON.stringify({
          status: 'Payment Verified & Confirmed',
          payment_method: 'Razorpay',
          transaction_ref: paymentId,
          razorpay_payment_id: paymentId,
          paid_at: new Date().toISOString(),
          verified_at: new Date().toISOString(),
          verified_by: 'razorpay',
          updated_at: new Date().toISOString(),
        }),
      })
      if (!patch.ok) throw new Error(`Could not mark the docket paid (${patch.status})`)

      return json({ ok: true, reg_id: regId, status: 'Payment Verified & Confirmed' })
    }

    return json({ ok: false, error: 'Unknown action' }, 400)
  } catch (err) {
    return json({ ok: false, error: (err as Error)?.message || 'Unexpected error' }, 500)
  }
})
