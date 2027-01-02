/**
 * YUKTI '27 — fill the sent box with the mail that was already sent.
 *
 * The console's "Sent mails" tab should start with history, not an empty list.
 * This function copies what the providers still hold for noreply@yuktitsm.com
 * into public.mail_log and marks every row backfilled. From then on the live
 * functions write the rows themselves, and this only has to run again when
 * something older turns up.
 *
 *   POST  Authorization: Bearer <service role key>      (or the cron key)
 *   body  { provider?: 'brevo' | 'resend' | 'both', dry_run?: boolean }
 *
 * Two providers, two shapes:
 *   * Brevo  — everything sent through Brevo: the sign-in codes Supabase Auth
 *              mails over Brevo SMTP, and the pass mails that went that way.
 *   * Resend — the mail the edge functions send today.
 *
 * What it will not do: keep a sign-in code. A row whose subject is a code is
 * written with category 'otp' and no body, the same rule the live table
 * follows. A mail the provider kept no body for is written with the subject
 * and the recipient and body_available false, never an invented body.
 *
 * Safe to run again: a row is keyed on (provider, provider message id).
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') || ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || ''
const BREVO_API_KEY = Deno.env.get('BREVO_API_KEY') || ''
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || ''

const SENDER_DOMAIN = 'yuktitsm.com'
const FROM_NAME = "YUKTI '27 - TSM Madurai"
const MAX_PAGES = 60

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

const plain = (v: unknown) => String(v ?? '').trim()

function classify(subject: string): { template: string; category: string } {
  const s = String(subject || '').toLowerCase()
  if (s.includes('sign-in code') || s.includes('sign in code')) return { template: 'signin-code', category: 'otp' }
  if (s.includes('reset your password') || (s.includes('set your yukti') && s.includes('password'))) return { template: 'password-reset', category: 'otp' }
  if (s.includes('confirm your email')) return { template: 'confirm-email', category: 'otp' }
  if (s.includes('delegate pass')) return { template: 'pass', category: 'transactional' }
  if (s.includes('receipt')) return { template: 'receipt', category: 'transactional' }
  if (s.includes('still pending') || s.includes('still open')) return { template: 'reminder', category: 'transactional' }
  if (s.includes('quotation')) return { template: 'quotation', category: 'transactional' }
  if (s.includes('video')) return { template: 'video', category: 'transactional' }
  if (s.includes('was removed') || s.includes('was closed')) return { template: 'docket-closed', category: 'transactional' }
  return { template: 'other', category: 'transactional' }
}

function statusOf(raw: unknown): { status: string; error: string | null } {
  const s = plain(raw).toLowerCase()
  if (!s) return { status: 'sent', error: null }
  if (/deliver|sent|click|open|request/.test(s)) return { status: 'sent', error: null }
  if (/bounce|block|invalid|fail|error|spam/.test(s)) return { status: 'failed', error: s }
  return { status: 'sent', error: null }
}

async function existingKeys(): Promise<Set<string>> {
  const seen = new Set<string>()
  let offset = 0
  for (;;) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/mail_log?select=provider,provider_message_id&provider_message_id=not.is.null&limit=1000&offset=${offset}`,
      { headers: svc },
    )
    if (!res.ok) throw new Error(`could not read mail_log (${res.status})`)
    const rows = (await res.json()) as { provider: string; provider_message_id: string }[]
    for (const r of rows) seen.add(`${r.provider}:${r.provider_message_id}`)
    if (rows.length < 1000) break
    offset += 1000
  }
  return seen
}

async function insert(rows: Record<string, unknown>[], dryRun: boolean) {
  if (!rows.length || dryRun) return rows.length
  const res = await fetch(`${SUPABASE_URL}/rest/v1/mail_log`, {
    method: 'POST',
    headers: { ...svc, Prefer: 'return=minimal' },
    body: JSON.stringify(rows),
  })
  if (!res.ok) throw new Error(`insert failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
  return rows.length
}

/* ── Brevo ───────────────────────────────────────────────────────── */
async function fromBrevo(seen: Set<string>, dryRun: boolean) {
  if (!BREVO_API_KEY) return { provider: 'brevo', skipped: 'no key', written: 0, listed: 0, kept: 0, range: null, otp: 0, noBody: 0 }
  const rows: Record<string, unknown>[] = []
  let listed = 0
  let first: string | null = null
  let last: string | null = null
  let refused = ''

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = `https://api.brevo.com/v3/smtp/emails?limit=100&offset=${page * 100}&sort=desc`
    const res = await fetch(url, { headers: { 'api-key': BREVO_API_KEY, Accept: 'application/json' } })
    if (!res.ok) {
      refused = `${res.status} ${(await res.text().catch(() => '')).slice(0, 160)}`
      break
    }
    const answer = await res.json().catch(() => null)
    const items: Record<string, unknown>[] = Array.isArray(answer?.transactionalEmails) ? answer.transactionalEmails : []
    if (!items.length) break
    for (const item of items) {
      const uuid = plain(item.uuid || item.messageId)
      if (!uuid) continue
      listed += 1
      const from = plain(item.from || item.sender).toLowerCase()
      if (from && !from.includes(SENDER_DOMAIN)) continue
      if (seen.has(`brevo:${uuid}`)) continue

      let detail: Record<string, unknown> | null = null
      const detailRes = await fetch(`https://api.brevo.com/v3/smtp/emails/${encodeURIComponent(uuid)}`, {
        headers: { 'api-key': BREVO_API_KEY, Accept: 'application/json' },
      })
      if (detailRes.ok) detail = await detailRes.json().catch(() => null)

      const subject = plain(detail?.subject || item.subject)
      const { template, category } = classify(subject)
      const at = plain(item.date || detail?.date) || new Date().toISOString()
      const toRaw = (detail?.to || item.to || []) as unknown[]
      const firstTo = toRaw[0] as Record<string, unknown> | string | undefined
      const toEmail = plain(typeof firstTo === 'string' ? firstTo : (firstTo?.email || firstTo?.address)).toLowerCase()
      const html = detail?.htmlContent ? String(detail.htmlContent) : null
      const text = detail?.textContent ? String(detail.textContent) : null
      const { status, error } = statusOf(item.status || detail?.status)

      rows.push({
        created_at: at,
        to_email: toEmail,
        subject,
        body_html: category === 'otp' ? null : html,
        body_text: category === 'otp' ? null : text,
        template,
        category,
        provider: 'brevo',
        provider_message_id: uuid,
        status,
        error,
        body_available: category === 'otp' ? false : Boolean(html || text),
        backfilled: true,
        from_email: 'noreply@yuktitsm.com',
        from_name: FROM_NAME,
        attachments: [],
      })
      if (at) {
        if (!first || at < first) first = at
        if (!last || at > last) last = at
      }
    }
    if (items.length < 100) break
  }

  const written = await insert(rows, dryRun)
  return {
    provider: 'brevo',
    skipped: refused || null,
    listed,
    kept: rows.length,
    written,
    range: first && last ? { first, last } : null,
    otp: rows.filter((r) => r.category === 'otp').length,
    noBody: rows.filter((r) => r.body_available === false).length,
  }
}

/* ── Resend ──────────────────────────────────────────────────────── */
async function fromResend(seen: Set<string>, dryRun: boolean) {
  if (!RESEND_API_KEY) return { provider: 'resend', skipped: 'no key', written: 0, listed: 0, kept: 0, range: null, otp: 0, noBody: 0 }
  const rows: Record<string, unknown>[] = []
  let listed = 0
  let first: string | null = null
  let last: string | null = null
  let refused = ''
  let cursor = ''

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const url = `https://api.resend.com/emails?limit=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`
    const res = await fetch(url, { headers: { Authorization: `Bearer ${RESEND_API_KEY}` } })
    if (!res.ok) {
      refused = `${res.status} ${(await res.text().catch(() => '')).slice(0, 160)}`
      break
    }
    const answer = await res.json().catch(() => null)
    const items: Record<string, unknown>[] = Array.isArray(answer?.data) ? answer.data : Array.isArray(answer) ? answer : []
    if (!items.length) break
    for (const item of items) {
      const id = plain(item.id)
      if (!id) continue
      listed += 1
      const from = plain(item.from).toLowerCase()
      if (from && !from.includes(SENDER_DOMAIN)) continue
      if (seen.has(`resend:${id}`)) continue
      const detailRes = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
      })
      const detail: Record<string, unknown> | null = detailRes.ok ? await detailRes.json().catch(() => null) : null
      const subject = plain(detail?.subject || item.subject)
      const { template, category } = classify(subject)
      const at = plain(detail?.created_at || item.created_at) || new Date().toISOString()
      const toRaw = (detail?.to || item.to || []) as unknown[]
      const toEmail = plain(toRaw[0]).toLowerCase()
      const html = detail?.html ? String(detail.html) : null
      const text = detail?.text ? String(detail.text) : null
      const { status, error } = statusOf(detail?.last_event || item.last_event)
      rows.push({
        created_at: at,
        to_email: toEmail,
        subject,
        body_html: category === 'otp' ? null : html,
        body_text: category === 'otp' ? null : text,
        template,
        category,
        provider: 'resend',
        provider_message_id: id,
        status,
        error,
        body_available: category === 'otp' ? false : Boolean(html || text),
        backfilled: true,
        from_email: 'noreply@yuktitsm.com',
        from_name: FROM_NAME,
        attachments: [],
      })
      if (at) {
        if (!first || at < first) first = at
        if (!last || at > last) last = at
      }
    }
    const next = plain(items[items.length - 1]?.id)
    if (!next || items.length < 100) break
    cursor = next
  }

  const written = await insert(rows, dryRun)
  return {
    provider: 'resend',
    skipped: refused || null,
    listed,
    kept: rows.length,
    written,
    range: first && last ? { first, last } : null,
    otp: rows.filter((r) => r.category === 'otp').length,
    noBody: rows.filter((r) => r.body_available === false).length,
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!SERVICE_KEY || token !== SERVICE_KEY) return json({ error: 'service_role_only' }, 401)

  let body: Record<string, unknown> = {}
  try { body = await req.json() } catch { body = {} }
  const provider = String(body.provider || 'both')
  const dryRun = body.dry_run === true

  try {
    const seen = await existingKeys()
    const out: Record<string, unknown>[] = []
    if (provider === 'brevo' || provider === 'both') out.push(await fromBrevo(seen, dryRun))
    if (provider === 'resend' || provider === 'both') out.push(await fromResend(seen, dryRun))
    return json({ ok: true, dry_run: dryRun, providers: out })
  } catch (err) {
    return json({ ok: false, error: String((err as Error)?.message || err) }, 500)
  }
})
