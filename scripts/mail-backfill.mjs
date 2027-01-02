/**
 * YUKTI '27 — fill the sent box with the mail that was already sent.
 *
 * The console's "Sent mails" tab starts with history, not an empty list: every
 * mail either provider still holds for noreply@yuktitsm.com is copied into
 * public.mail_log and marked backfilled. From then on the live functions write
 * the rows themselves.
 *
 *   RESEND_API_KEY=... BREVO_API_KEY=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/mail-backfill.mjs [--dry-run]
 *
 * Two providers, two shapes:
 *   * Resend — the mail the edge functions sent since 27 December (passes,
 *     receipts, reminders, announcements, quotations, video mails).
 *   * Brevo — everything that went out through Brevo: the sign-in codes that
 *     Supabase Auth mails over Brevo SMTP, and the earlier pass mails.
 *
 * What it will not do: keep a sign-in code. A row whose subject is a code is
 * written with the code stripped (category 'otp', body_available false), the
 * same rule the live table follows — the console never stores a code it did
 * not have to. A mail the provider kept no body for is written with the
 * subject and the recipient and body_available false, never an invented body.
 *
 * Safe to run again: a row is keyed on (provider, provider message id), so a
 * second run adds only what arrived since.
 */

const SUPABASE_URL = process.env.SUPABASE_URL || ''
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ''
const RESEND_API_KEY = process.env.RESEND_API_KEY || ''
const BREVO_API_KEY = process.env.BREVO_API_KEY || ''
const DRY = process.argv.includes('--dry-run')

const SENDER = 'noreply@yuktitsm.com'
const FROM_NAME = "YUKTI '27 - TSM Madurai"

const svc = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

const plain = (v) => String(v ?? '').trim()

function templateForSubject(subject) {
  const s = String(subject || '').toLowerCase()
  if (s.includes('sign-in code') || s.includes('sign in code') || s.includes('your code')) return { template: 'signin-code', category: 'otp' }
  if (s.includes('delegate pass')) return { template: 'pass', category: 'transactional' }
  if (s.includes('receipt')) return { template: 'receipt', category: 'transactional' }
  if (s.includes('still pending')) return { template: 'reminder', category: 'transactional' }
  if (s.includes('quotation')) return { template: 'quotation', category: 'transactional' }
  if (s.includes('video')) return { template: 'video', category: 'transactional' }
  if (s.includes('was closed')) return { template: 'docket-closed', category: 'transactional' }
  if (s.includes('reset') || s.includes('password')) return { template: 'password-reset', category: 'otp' }
  return { template: 'other', category: 'transactional' }
}

function statusOf(raw) {
  const s = plain(raw).toLowerCase()
  if (!s) return 'sent'
  if (s.includes('deliver')) return 'sent'
  if (s.includes('bounce') || s.includes('blocked') || s.includes('invalid') || s.includes('fail') || s.includes('error')) return 'failed'
  if (s.includes('click') || s.includes('open') || s.includes('sent') || s.includes('request')) return 'sent'
  return s
}

async function existingKeys() {
  const seen = new Set()
  let offset = 0
  for (;;) {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/mail_log?select=provider,provider_message_id&provider_message_id=not.is.null&limit=1000&offset=${offset}`,
      { headers: svc },
    )
    if (!res.ok) throw new Error(`could not read mail_log (${res.status})`)
    const rows = await res.json()
    rows.forEach((r) => seen.add(`${r.provider}:${r.provider_message_id}`))
    if (rows.length < 1000) break
    offset += 1000
  }
  return seen
}

async function insert(rows) {
  if (!rows.length) return 0
  if (DRY) return rows.length
  const res = await fetch(`${SUPABASE_URL}/rest/v1/mail_log`, {
    method: 'POST',
    headers: { ...svc, Prefer: 'return=minimal' },
    body: JSON.stringify(rows),
  })
  if (!res.ok) throw new Error(`insert failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
  return rows.length
}

/* ── Resend ──────────────────────────────────────────────────────── */
async function fromResend(seen) {
  if (!RESEND_API_KEY) return { provider: 'resend', skipped: 'no key', rows: [], range: null }
  const rows = []
  let cursor = ''
  let listed = 0
  let first = null
  let last = null
  for (let page = 0; page < 40; page += 1) {
    const url = `https://api.resend.com/emails?limit=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`
    const res = await fetch(url, { headers: { Authorization: `Bearer ${RESEND_API_KEY}` } })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      return { provider: 'resend', skipped: `list refused (${res.status}) ${body.slice(0, 120)}`, rows, range: null }
    }
    const page1 = await res.json().catch(() => null)
    const items = Array.isArray(page1?.data) ? page1.data : Array.isArray(page1) ? page1 : []
    if (!items.length) break
    for (const item of items) {
      const id = plain(item.id)
      if (!id) continue
      listed += 1
      const from = plain(item.from).toLowerCase()
      if (from && !from.includes('yuktitsm.com')) continue
      if (seen.has(`resend:${id}`)) continue
      const detailRes = await fetch(`https://api.resend.com/emails/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Bearer ${RESEND_API_KEY}` },
      })
      const detail = detailRes.ok ? await detailRes.json().catch(() => null) : null
      const subject = plain(detail?.subject || item.subject)
      const { template, category } = templateForSubject(subject)
      const at = plain(detail?.created_at || item.created_at)
      const to = Array.isArray(detail?.to) ? detail.to : Array.isArray(item.to) ? item.to : []
      const bodyHtml = detail?.html || null
      const bodyText = detail?.text || null
      rows.push({
        created_at: at || new Date().toISOString(),
        to_email: plain(to[0]).toLowerCase(),
        subject,
        body_html: category === 'otp' ? null : bodyHtml,
        body_text: category === 'otp' ? null : bodyText,
        template,
        category,
        provider: 'resend',
        provider_message_id: id,
        status: statusOf(detail?.last_event || item.last_event),
        body_available: category === 'otp' ? false : Boolean(bodyHtml || bodyText),
        backfilled: true,
        from_email: SENDER,
        from_name: FROM_NAME,
        error: null,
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
  return { provider: 'resend', listed, rows, range: first && last ? { first, last } : null }
}

/* ── Brevo ───────────────────────────────────────────────────────── */
async function fromBrevo(seen) {
  if (!BREVO_API_KEY) return { provider: 'brevo', skipped: 'no key', rows: [], range: null }
  const rows = []
  let offset = 0
  let listed = 0
  let first = null
  let last = null
  for (let page = 0; page < 40; page += 1) {
    const url = `https://api.brevo.com/v3/smtp/emails?limit=100&offset=${offset}&sort=desc`
    const res = await fetch(url, { headers: { 'api-key': BREVO_API_KEY, Accept: 'application/json' } })
    if (!res.ok) {
      const body = await res.text().catch(() => '')
      return { provider: 'brevo', skipped: `list refused (${res.status}) ${body.slice(0, 160)}`, rows, range: null }
    }
    const answer = await res.json().catch(() => null)
    const items = Array.isArray(answer?.transactionalEmails) ? answer.transactionalEmails : []
    if (!items.length) break
    for (const item of items) {
      const uuid = plain(item.uuid)
      if (!uuid) continue
      listed += 1
      const from = plain(item.from || item.sender).toLowerCase()
      if (from && !from.includes('yuktitsm.com')) continue
      if (seen.has(`brevo:${uuid}`)) continue
      let detail = null
      const detailRes = await fetch(`https://api.brevo.com/v3/smtp/emails/${encodeURIComponent(uuid)}`, {
        headers: { 'api-key': BREVO_API_KEY, Accept: 'application/json' },
      })
      if (detailRes.ok) detail = await detailRes.json().catch(() => null)
      const subject = plain(detail?.subject || item.subject)
      const { template, category } = templateForSubject(subject)
      const at = plain(item.date || detail?.date)
      const to = Array.isArray(detail?.to) ? detail.to : Array.isArray(item.to) ? item.to : []
      const toEmail = plain(typeof to[0] === 'string' ? to[0] : to[0]?.email || to[0]?.address).toLowerCase()
      const bodyHtml = detail?.htmlContent || null
      const bodyText = detail?.textContent || null
      rows.push({
        created_at: at || new Date().toISOString(),
        to_email: toEmail,
        subject,
        body_html: category === 'otp' ? null : bodyHtml,
        body_text: category === 'otp' ? null : bodyText,
        template,
        category,
        provider: 'brevo',
        provider_message_id: uuid,
        status: statusOf(item.status || detail?.status),
        body_available: category === 'otp' ? false : Boolean(bodyHtml || bodyText),
        backfilled: true,
        from_email: SENDER,
        from_name: FROM_NAME,
        error: null,
      })
      if (at) {
        if (!first || at < first) first = at
        if (!last || at > last) last = at
      }
    }
    if (items.length < 100) break
    offset += 100
  }
  return { provider: 'brevo', listed, rows, range: first && last ? { first, last } : null }
}

/* ── run ─────────────────────────────────────────────────────────── */
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required')
  process.exit(1)
}

const seen = await existingKeys()
const out = []
for (const run of [fromResend, fromBrevo]) {
  const result = await run(seen)
  const written = await insert(result.rows)
  out.push({
    provider: result.provider,
    skipped: result.skipped || null,
    listed: result.listed || 0,
    kept: result.rows.length,
    written,
    from: result.range?.first || null,
    to: result.range?.last || null,
    otp_rows: result.rows.filter((r) => r.category === 'otp').length,
    without_body: result.rows.filter((r) => !r.body_available).length,
  })
}

console.log(JSON.stringify({ dry_run: DRY, providers: out }, null, 2))
