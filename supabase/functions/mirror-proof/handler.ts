/**
 * YUKTI '27 — a copy of every payment screenshot in the owner's Drive.
 *
 * Two jobs, one function:
 *
 * 1. A call from the delegate who owns a docket (after their upload) copies that
 *    one picture into the committee's "YUKTI 27 Payment Proofs" Drive area, one
 *    folder per month, named <docket reference>-<timestamp>.<ext>, and writes the
 *    Drive file id and link back on the docket.
 *
 * 2. A nightly sweep (called by pg_cron with the sweep secret) copies any proof
 *    that still has no Drive copy, then deletes the Supabase object of a proof
 *    whose Drive copy is at least a day old, so the 1 GB free plan does not fill
 *    up. The console reads the Drive link from then on.
 *
 * It runs with the service role, so the Apps Script webhook key never reaches a
 * browser. Every failure answers ok:false and the upload stays valid: the mirror
 * is a copy, never a blocker.
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') || ''

const BUCKET = 'payment-proofs'
const ROOT = 'YUKTI 27 Payment Proofs'

/** A Drive copy is only deleted from Supabase after this long, so a bad copy is visible first. */
const ARCHIVE_AFTER_MS = 24 * 60 * 60 * 1000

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

type Row = {
  reg_id: string
  email: string | null
  payment_proof_path: string | null
  proof_drive_id: string | null
  proof_drive_at: string | null
}

async function getConfig() {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/site_config?select=key,value&key=in.(google_webhook_url,google_webhook_key,proof_sweep_secret)`,
    { headers: svc },
  )
  const rows = res.ok ? await res.json() : []
  return new Map<string, string>(
    (Array.isArray(rows) ? rows : []).map((r: { key: string; value: string }) => [r.key, String(r.value ?? '')]),
  )
}

/** Copies one docket's proof into Drive and records where it went. */
async function mirrorRow(row: Row, cfg: Map<string, string>) {
  if (!row.payment_proof_path) return { ok: false as const, error: 'no proof on this docket' }
  if (row.proof_drive_id) return { ok: true as const, already: true, drive_id: row.proof_drive_id }

  const webhookUrl = (cfg.get('google_webhook_url') || '').trim()
  const webhookKey = (cfg.get('google_webhook_key') || '').trim()
  if (!webhookUrl || !webhookKey) return { ok: false as const, error: 'no google webhook configured' }

  const objRes = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURI(row.payment_proof_path)}`, { headers: svc })
  if (!objRes.ok) return { ok: false as const, error: 'proof not in storage' }
  const bytes = new Uint8Array(await objRes.arrayBuffer())
  const ext = String(row.payment_proof_path).split('.').pop() || 'png'
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+$/, '')
  const filename = `${row.reg_id}-${stamp}.${ext}`

  let drive: Record<string, unknown> = {}
  try {
    const post = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        kind: 'file',
        folder: `${ROOT}/${monthFolder()}`,
        filename,
        mime: objRes.headers.get('content-type') || 'image/png',
        base64: toBase64(bytes),
        code: row.reg_id,
        secret: webhookKey,
      }),
    })
    drive = await post.json().catch(() => ({}))
  } catch {
    return { ok: false as const, error: 'could not reach the google script' }
  }
  if (drive?.ok !== true) return { ok: false as const, error: String(drive?.error || 'google refused the file') }

  const driveId = String(drive.id || drive.fileId || '')
  const driveUrl = String(drive.url || drive.link || '')
  if (driveId || driveUrl) {
    await fetch(`${SUPABASE_URL}/rest/v1/registrations?reg_id=eq.${encodeURIComponent(row.reg_id)}`, {
      method: 'PATCH',
      headers: { ...svc, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ proof_drive_id: driveId || null, proof_drive_url: driveUrl || null, proof_drive_at: new Date().toISOString() }),
    })
  }

  return { ok: true as const, drive_id: driveId, drive_url: driveUrl, folder: `${ROOT}/${monthFolder()}`, filename, bytes: bytes.length }
}

/** Every proof that has no Drive copy yet, then the ones whose copy is a day old. */
async function sweep(cfg: Map<string, string>) {
  const pendingRes = await fetch(
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,email,payment_proof_path,proof_drive_id,proof_drive_at` +
      `&payment_proof_path=not.is.null&proof_drive_id=is.null&order=created_at.asc&limit=40`,
    { headers: svc },
  )
  const pending: Row[] = pendingRes.ok ? await pendingRes.json() : []

  const copied: string[] = []
  const failed: { reg_id: string; error: string }[] = []
  for (const row of Array.isArray(pending) ? pending : []) {
    const out = await mirrorRow(row, cfg)
    if (out.ok) copied.push(row.reg_id)
    else failed.push({ reg_id: row.reg_id, error: out.error })
  }

  // Now the move: a proof whose Drive copy is at least a day old leaves Supabase.
  const cutoff = new Date(Date.now() - ARCHIVE_AFTER_MS).toISOString()
  const doneRes = await fetch(
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,email,payment_proof_path,proof_drive_id,proof_drive_at` +
      `&payment_proof_path=not.is.null&proof_drive_id=not.is.null&proof_drive_at=lt.${encodeURIComponent(cutoff)}` +
      `&proof_archived_at=is.null&limit=40`,
    { headers: svc },
  )
  const done: Row[] = doneRes.ok ? await doneRes.json() : []

  const archived: string[] = []
  const kept: { reg_id: string; error: string }[] = []
  for (const row of Array.isArray(done) ? done : []) {
    if (!row.payment_proof_path) continue
    const del = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${encodeURI(row.payment_proof_path)}`, {
      method: 'DELETE',
      headers: svc,
    })
    if (!del.ok) {
      const text = await del.text().catch(() => '')
      // Already gone is fine: the row still records the Drive copy.
      if (!/not found|not_found|404/i.test(text) && del.status !== 404) {
        kept.push({ reg_id: row.reg_id, error: `storage delete failed (${del.status})` })
        continue
      }
    }
    await fetch(`${SUPABASE_URL}/rest/v1/registrations?reg_id=eq.${encodeURIComponent(row.reg_id)}`, {
      method: 'PATCH',
      headers: { ...svc, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify({ proof_archived_at: new Date().toISOString() }),
    })
    archived.push(row.reg_id)
  }

  return { ok: true, copied, failed, archived, kept }
}

export default async function handler(req: Request) {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405)

  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    return json({ ok: false, error: 'bad body' }, 400)
  }

  const cfg = await getConfig()

  // The nightly sweep: no user, one shared secret, and it only ever copies or
  // moves proofs that are already on file.
  if (body?.sweep === true) {
    const secret = String(body?.secret || '')
    const expected = (cfg.get('proof_sweep_secret') || '').trim()
    if (!expected || secret !== expected) return json({ ok: false, error: 'not allowed' }, 403)
    return json(await sweep(cfg))
  }

  const regId = String(body?.reg_id || '').trim()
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
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,email,payment_proof_path,proof_drive_id,proof_drive_at&reg_id=eq.${encodeURIComponent(regId)}`,
    { headers: svc },
  )
  const rows = rowRes.ok ? await rowRes.json() : []
  const row: Row | null = Array.isArray(rows) ? rows[0] : null
  if (!row) return json({ ok: false, error: 'no such docket' }, 404)
  if (String(row.email || '').toLowerCase() !== email) return json({ ok: false, error: 'not your docket' }, 403)
  if (!row.payment_proof_path) return json({ ok: false, error: 'no proof on this docket' }, 409)

  const out = await mirrorRow(row, cfg)
  if (!out.ok) return json({ ok: false, error: out.error }, out.error === 'no google webhook configured' ? 503 : 502)
  return json(out)
}
