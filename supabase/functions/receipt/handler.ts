/**
 * YUKTI '27 — mail-free receipt PDF.
 *
 * POST { reg_id }  with the delegate's session token.
 * → application/pdf
 *
 * The caller must be signed in. A delegate may draw only the receipt for a
 * docket on their own address; committee accounts may draw any docket. The
 * numbers come from public.receipt_payload(), so the PDF cannot drift from
 * the database.
 */
// The query string is the deploy's cache-buster: bump it (here and in index.ts)
// when receipt.ts changes, or the runtime serves the previous copy.
import { buildReceiptPdf, type Receipt } from './receipt.ts?v=3'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'Content-Disposition',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } })

const clean = (value: unknown) => String(value || '').trim().toLowerCase()

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return json({ error: 'signed_out' }, 401)
  const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY || SERVICE_KEY, Authorization: `Bearer ${token}` },
  })
  if (!meRes.ok) return json({ error: 'signed_out' }, 401)
  const me = await meRes.json().catch(() => null)
  const email = clean(me && me.email)
  if (!email) return json({ error: 'signed_out' }, 401)

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { return json({ error: 'bad body' }, 400) }
  const regId = String(body.reg_id || '').trim()
  if (!regId) return json({ error: 'no docket' }, 400)

  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/receipt_payload`, {
    method: 'POST',
    headers: serviceHeaders,
    body: JSON.stringify({ p_reg_id: regId }),
  })
  if (!rpc.ok) return json({ error: 'no_such_docket' }, 404)
  const payload = await rpc.json().catch(() => null)
  if (!payload || !payload.reg_id) return json({ error: 'no_such_docket' }, 404)

  const owner = clean(payload.email)
  let allowed = owner !== '' && owner === email
  if (!allowed) {
    const roles = await fetch(
      `${SUPABASE_URL}/rest/v1/roles?select=role&is_active=eq.true&email=eq.${encodeURIComponent(email)}&limit=1`,
      { headers: serviceHeaders },
    )
    const rows = await roles.json().catch(() => [])
    allowed = Array.isArray(rows) && rows.length > 0
  }
  if (!allowed) return json({ error: 'not_your_receipt' }, 403)

  const receipt: Receipt = {
    reg_id: String(payload.reg_id),
    code: String(payload.code || payload.reg_id),
    name: String(payload.name || ''),
    email: String(payload.email || ''),
    phone: String(payload.phone || ''),
    college: String(payload.college || ''),
    team_name: String(payload.team_name || ''),
    arenas: Array.isArray(payload.arenas) ? payload.arenas.map(String) : [],
    payable: Number(payload.payable || 0),
    paid: Number(payload.paid || 0),
    balance: Number(payload.balance || 0),
    status: String(payload.status || ''),
    verified: payload.verified === true,
    issued_at: String(payload.issued_at || new Date().toISOString()),
    payments: Array.isArray(payload.payments) ? payload.payments : [],
  }

  const bytes = buildReceiptPdf(receipt)
  const kind = receipt.verified ? 'RECEIPT' : 'ACKNOWLEDGEMENT'
  const filename = `YUKTI27-${kind}-${receipt.reg_id.replace(/[^\w-]+/g, '')}.pdf`
  return new Response(bytes, {
    status: 200,
    headers: {
      ...CORS,
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
