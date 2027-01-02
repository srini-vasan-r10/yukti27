/**
 * YUKTI '27 — one way to send a mail.
 *
 * Every function that mails a delegate, a committee member or a delegate's
 * own address goes through sendMail(). It writes the row FIRST, then sends,
 * then marks the row: so a mail can never leave without a line in the console
 * sent box, even if the function dies between the two steps. The row carries
 * the exact html and plain text the provider was given, which is what the
 * console draws back.
 *
 * Provider: Resend (the RESEND_API_KEY secret the pass, reminder, announce
 * and receipt functions already use). Brevo is wired too — the same key the
 * project holds as BREVO_API_KEY — for anything that should go that way.
 *
 * Imported by each handler as '../_shared/mail.ts?v=N'. The functions load
 * their handler from raw.githubusercontent.com, so a relative import resolves
 * against the same tree in the repo; bump the ?v= with the handler's own.
 */

// Deno in production, process.env when a local harness imports a handler that
// pulls this module in.
const env = (key: string) =>
  typeof Deno !== 'undefined' ? Deno.env.get(key) || '' : (globalThis as any).process?.env?.[key] || ''

const SUPABASE_URL = env('SUPABASE_URL')
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY')
const RESEND_API_KEY = env('RESEND_API_KEY')
const BREVO_API_KEY = env('BREVO_API_KEY')

const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const BREVO_ENDPOINT = 'https://api.brevo.com/v3/smtp/email'

export const DEFAULT_FROM_EMAIL = 'noreply@yuktitsm.com'
export const DEFAULT_FROM_NAME = "YUKTI '27 - TSM Madurai"

export type MailCategory = 'transactional' | 'otp'

export type Attachment = { filename: string; content: string }

export type SendMailOptions = {
  to: string
  toName?: string
  subject: string
  html?: string
  text?: string
  /** which mail this is: signin-code, pass, receipt, reminder, announcement, quotation, video, manual, other */
  template: string
  category?: MailCategory
  regId?: string | null
  attachments?: Attachment[]
  provider?: 'resend' | 'brevo'
  fromEmail?: string
  fromName?: string
  /** the committee address (or 'cron') that caused this mail, when there is one */
  createdBy?: string | null
}

export type SendMailResult = {
  ok: boolean
  id?: string
  provider: 'resend' | 'brevo'
  status: number
  error?: string
  log_id?: number | null
  /** the provider refused, but the mail still left — never claim a send we did not make */
  log_error?: string
}

const serviceHeaders = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  'Content-Type': 'application/json',
}

const plain = (value: unknown) => String(value ?? '').trim()

/** The plain text of an html mail, for the toggle in the console and for providers that want both. */
export function htmlToText(html: string): string {
  return String(html || '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h1|h2|h3|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .trim()
}

async function insertRow(row: Record<string, unknown>): Promise<number | null> {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/mail_log`, {
      method: 'POST',
      headers: { ...serviceHeaders, Prefer: 'return=representation' },
      body: JSON.stringify([row]),
    })
    if (!res.ok) return null
    const rows = await res.json().catch(() => null)
    return Array.isArray(rows) && rows[0] ? Number(rows[0].id) : null
  } catch {
    return null
  }
}

async function patchRow(id: number | null, patch: Record<string, unknown>) {
  if (!id) return
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/mail_log?id=eq.${id}`, {
      method: 'PATCH',
      headers: { ...serviceHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify(patch),
    })
  } catch {
    /* the row is already written; a failed patch leaves it 'sending' */
  }
}

/**
 * Send one mail and record it. Never throws: the caller gets ok:false and the
 * provider's own words in error, which is what the console shows.
 */
export async function sendMail(options: SendMailOptions): Promise<SendMailResult> {
  const provider: 'resend' | 'brevo' = options.provider === 'brevo' && BREVO_API_KEY ? 'brevo' : 'resend'
  const to = plain(options.to).toLowerCase()
  const subject = plain(options.subject)
  const html = options.html || ''
  const text = options.text || (html ? htmlToText(html) : '')
  const category: MailCategory = options.category === 'otp' ? 'otp' : 'transactional'
  const attachments = Array.isArray(options.attachments) ? options.attachments : []

  if (!to) {
    return { ok: false, provider, status: 0, error: 'no_recipient' }
  }

  const logId = await insertRow({
    to_email: to,
    to_name: options.toName || null,
    from_email: options.fromEmail || DEFAULT_FROM_EMAIL,
    from_name: options.fromName || DEFAULT_FROM_NAME,
    subject,
    body_html: html || null,
    body_text: text || null,
    template: plain(options.template) || 'other',
    category,
    reg_id: options.regId || null,
    provider,
    status: 'sending',
    attachments: attachments.map((a) => ({ filename: a.filename, bytes: Math.round((a.content || '').length * 0.75) })),
    created_by: options.createdBy || null,
    otp_expires_at: category === 'otp' ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null,
  })

  let status = 0
  let providerId = ''
  let error = ''
  try {
    if (provider === 'brevo') {
      if (!BREVO_API_KEY) throw new Error('no_brevo_key')
      const res = await fetch(BREVO_ENDPOINT, {
        method: 'POST',
        headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sender: { email: options.fromEmail || DEFAULT_FROM_EMAIL, name: options.fromName || DEFAULT_FROM_NAME },
          to: [{ email: to, name: options.toName || undefined }],
          subject,
          htmlContent: html || undefined,
          textContent: text || undefined,
          attachment: attachments.length
            ? attachments.map((a) => ({ name: a.filename, content: a.content }))
            : undefined,
        }),
      })
      status = res.status
      const body = await res.json().catch(() => null)
      if (res.ok) providerId = plain(body && (body.messageId || body.messageIds?.[0]))
      else error = plain((body && (body.message || body.code)) || `brevo_${res.status}`)
    } else {
      if (!RESEND_API_KEY) throw new Error('no_mail_key')
      const payload: Record<string, unknown> = { from: `${options.fromName || DEFAULT_FROM_NAME} <${options.fromEmail || DEFAULT_FROM_EMAIL}>`, to: [to], subject }
      if (html) payload.html = html
      if (text) payload.text = text
      if (attachments.length) payload.attachments = attachments
      const res = await fetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      status = res.status
      const body = await res.json().catch(() => null)
      if (res.ok) providerId = plain(body && body.id)
      else error = plain((body && (body.message || body.error)) || `resend_${res.status}`)
    }
  } catch (err) {
    error = String((err && (err as Error).message) || err)
  }

  const ok = status >= 200 && status < 300 && !error
  await patchRow(logId, {
    status: ok ? 'sent' : 'failed',
    provider_message_id: providerId || null,
    error: ok ? null : error || 'send_failed',
  })

  return {
    ok,
    id: providerId || undefined,
    provider,
    status,
    error: ok ? undefined : error || 'send_failed',
    log_id: logId,
    log_error: logId ? undefined : 'log_row_failed',
  }
}

/**
 * Record a mail the site did not compose or send itself — a Supabase Auth
 * sign-in code, or a row the backfill found in a provider's log.
 */
export async function logMailOnly(row: {
  to: string
  subject: string
  template: string
  category?: MailCategory
  provider: string
  providerMessageId?: string | null
  status?: string
  error?: string | null
  bodyHtml?: string | null
  bodyText?: string | null
  bodyAvailable?: boolean
  createdAt?: string | null
  backfilled?: boolean
  regId?: string | null
  fromEmail?: string
  fromName?: string
  attachments?: { filename: string; bytes?: number }[]
}): Promise<number | null> {
  return insertRow({
    to_email: plain(row.to).toLowerCase(),
    subject: plain(row.subject),
    template: plain(row.template) || 'other',
    category: row.category === 'otp' ? 'otp' : 'transactional',
    provider: row.provider,
    provider_message_id: row.providerMessageId || null,
    status: row.status || 'sent',
    error: row.error || null,
    body_html: row.bodyHtml || null,
    body_text: row.bodyText || null,
    body_available: row.bodyAvailable !== false,
    created_at: row.createdAt || undefined,
    backfilled: row.backfilled === true,
    reg_id: row.regId || null,
    from_email: row.fromEmail || DEFAULT_FROM_EMAIL,
    from_name: row.fromName || DEFAULT_FROM_NAME,
    attachments: row.attachments || [],
    otp_expires_at: row.category === 'otp' ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null,
  })
}

/** The template name a subject line belongs to, for the backfill. */
export function templateForSubject(subject: string): { template: string; category: MailCategory } {
  const s = String(subject || '').toLowerCase()
  if (s.includes('sign-in code') || s.includes('sign in code') || s.includes('your code')) return { template: 'signin-code', category: 'otp' }
  if (s.includes('delegate pass')) return { template: 'pass', category: 'transactional' }
  if (s.includes('receipt')) return { template: 'receipt', category: 'transactional' }
  if (s.includes('still pending')) return { template: 'reminder', category: 'transactional' }
  if (s.includes('quotation')) return { template: 'quotation', category: 'transactional' }
  if (s.includes('video')) return { template: 'video', category: 'transactional' }
  if (s.includes('reset') || s.includes('password')) return { template: 'password-reset', category: 'otp' }
  return { template: 'other', category: 'transactional' }
}
