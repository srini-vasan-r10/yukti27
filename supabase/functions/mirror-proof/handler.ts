/**
 * YUKTI '27 — a copy of every payment screenshot in the owner's Drive.
 *
 * The delegate's upload lands in Supabase Storage (the private bucket the
 * console reads). This function then copies that same picture into the
 * committee's "YUKTI '27 Payments" Drive area, one folder per month, named
 * <docket reference>-<timestamp>.<ext>, and writes the Drive file id back on
 * the docket so the console can still show it after the nightly move deletes
 * the Supabase object.
 *
 * It runs with the service role, so the Apps Script webhook key never reaches a
 * browser. The caller must be the delegate who owns the docket; nothing else is
 * accepted. Every failure answers ok:false and the upload stays valid: the
 * mirror is a copy, never a blocker.
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || ''

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

const svc = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function monthFolder(date = new Date()) {
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

function toBase64(bytes: Uint8Array) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk) as unknown as number[])
  }
  return btoa(binary)
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405)

  let regId = ''
  try {
    const body = await req.json()
    regId = String(body?.reg_id || '').trim()
  } catch {
    return json({ ok: false, error: 'bad body' }, 400)
  }
  if (!regId) return json({ ok: false, error: 'reg_id required' }, 400)

  const auth = req.headers.get('Authorization') || ''
  if (!auth.toLowerCase().startsWith('bearer ')) return json({ ok: false, error: 'sign in first' }, 401)

  // Who is asking.
  const whoRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: ANON_KEY, Authorization: auth } })
  if (!whoRes.ok) return json({ ok: false, error: 'sign in first' }, 401)
  const who = await whoRes.json()
  const email = String(who?.email || '').toLowerCase()
  if (!email) return json({ ok: false, error: 'sign in first' }, 401)

  // The docket, and the proof on it.
  const rowRes = await fetch(
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,email,payment_proof_path,payment_proof_uploaded_at,proof_drive_id&reg_id=eq.${encodeURIComponent(regId)}`,
    { headers: svc },
  )
  const rows = rowRes.ok ? await rowRes.json() : []
  const row = Array.isArray(rows) ? rows[0] : null
  if (!row) return json({ ok: false, error: 'no such docket' }, 404)
  if (String(row.email || '').toLowerCase() !== email) return json({ ok: false, error: 'not your docket' }, 403)
  if (!row.payment_proof_path) return json({ ok: false, error: 'no proof on this docket' }, 409)
  if (row.proof_drive_id) return json({ ok: true, already: true, drive_id: row.proof_drive_id })

  // The webhook, from the site's own config, with the service role.
  const cfgRes = await fetch(
    `${SUPABASE_URL}/rest/v1/site_config?select=key,value&key=in.(google_webhook_url,google_webhook_key)`,
    { headers: svc },
  )
  const cfgRows = cfgRes.ok ? await cfgRes.json() : []
  const cfg = new Map((Array.isArray(cfgRows) ? cfgRows : []).map((r: { key: string; value: string }) => [r.key, r.value]))
  const webhookUrl = String(cfg.get('google_webhook_url') || '').trim()
  const webhookKey = String(cfg.get('google_webhook_key') || '').trim()
  if (!webhookUrl || !webhookKey) return json({ ok: false, error: 'no google webhook configured' }, 503)

  // The picture itself.
  const objRes = await fetch(`${SUPABASE_URL}/storage/v1/object/payment-proofs/${encodeURI(row.payment_proof_path)}`, { headers: svc })
  if (!objRes.ok) return json({ ok: false, error: 'proof not in storage' }, 404)
  const bytes = new Uint8Array(await objRes.arrayBuffer())
  const ext = String(row.payment_proof_path).split('.').pop() || 'png'
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '')
  const filename = `${regId}-${stamp}.${ext}`

  let drive: Record<string, unknown> = {}
  try {
    const post = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        kind: 'file',
        folder: `YUKTI 27 Payment Proofs/${monthFolder()}`,
        filename,
        mime: objRes.headers.get('content-type') || 'image/png',
        base64: toBase64(bytes),
        code: regId,
        secret: webhookKey,
      }),
    })
    drive = await post.json().catch(() => ({}))
  } catch {
    return json({ ok: false, error: 'could not reach the google script' }, 502)
  }
  if (drive?.ok !== true) return json({ ok: false, error: String(drive?.error || 'google refused the file') }, 502)

  const driveId = String(drive.id || drive.fileId || '')
  const driveUrl = String(drive.url || drive.link || '')
  if (driveId || driveUrl) {
    await fetch(`${SUPABASE_URL}/rest/v1/registrations?reg_id=eq.${encodeURIComponent(regId)}`, {
      method: 'PATCH',
      headers: { ...svc, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ proof_drive_id: driveId || null, proof_drive_url: driveUrl || null, proof_drive_at: new Date().toISOString() }),
    })
  }

  return json({ ok: true, drive_id: driveId, drive_url: driveUrl, folder: `YUKTI 27 Payment Proofs/${monthFolder()}`, filename })
}
