/**
 * YUKTI '27 — the "your video is due" mail.
 *
 * Sent the moment the committee approves the payment on a docket that carries
 * Meltyrag or Riff Rumbles, because approval is what opens the upload box. The
 * mail goes out through the same Apps Script mail route and the same letterhead
 * as the pass mail, with one difference: there is no Drive link in it, ever.
 * The button opens the delegate's own profile, and the page asks them to sign
 * in, so a forwarded mail gets the next person nowhere.
 */
import { jsPDF } from 'jspdf'
import { readSiteValue } from './paymentProofService'
import { VIDEO_EVENTS, VIDEO_DEADLINE_LABEL, VIDEO_MAX_BYTES, videoEventsOn } from './videoUploadService'

const MARK_URL = 'https://www.yuktitsm.com/yukti-mark-160.png'
const SITE = 'https://www.yuktitsm.com'
const FROM_NAME = "YUKTI '27 - TSM Madurai"
const DEFAULT_FROM = 'sv100204@gmail.com'

const INK = '#f4efff'
const MUTED = '#a99cc0'
const GOLD = '#f5d77f'
const GOLD_DIM = '#c59b3c'
const GROUND = '#0b0514'
const CARD = '#140b22'

const esc = (v) =>
  String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The profile page, with the docket already in mind. Sign-in still required. */
export function videoUploadUrl(regId) {
  return `${SITE}/register?videoupload=${encodeURIComponent(regId || '')}`
}

const eventTitles = (ids) => ids.map((id) => (VIDEO_EVENTS[id] ? VIDEO_EVENTS[id].title : id))

export function videoMailSubject(ids) {
  const titles = eventTitles(ids)
  if (titles.length === 1) return `YUKTI '27 - send your ${titles[0]} round 1 video`
  return `YUKTI '27 - send your round 1 video (${titles.join(', ')})`
}

export function videoMailText({ name, regId, ids }) {
  const titles = eventTitles(ids).join(' and ')
  const url = videoUploadUrl(regId)
  return [
    `Hi ${name || 'there'},`,
    '',
    `Your payment for ${titles} is verified, so the round 1 video box is open on your YUKTI '27 profile.`,
    '',
    `Send your video here: ${url}`,
    '',
    'Sign in with the email you registered with, then open this reference: ' + (regId || '') + '.',
    `One video per event, up to ${Math.round(VIDEO_MAX_BYTES / (1024 * 1024))} MB (1 GB). mp4, mov or webm.`,
    `The last day to send it, or replace it, is ${VIDEO_DEADLINE_LABEL}.`,
    '',
    "You do not need a Drive account and you will not be sent a folder link: the video goes straight to the committee from your profile.",
    '',
    "YUKTI '27 - Thiagarajar School of Management, Madurai",
  ].join('\n')
}

export function videoMailHtml({ name, regId, ids, team }) {
  const titles = eventTitles(ids)
  const url = videoUploadUrl(regId)
  const eventLine = titles.join(' \u00b7 ')
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>${esc(videoMailSubject(ids))}</title></head>
<body style="margin:0;padding:0;background-color:${GROUND};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GROUND}" style="background-color:${GROUND};"><tr><td align="center" style="padding:22px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CARD}" style="max-width:600px;width:100%;background-color:${CARD};border:1px solid rgba(197,155,60,0.35);border-radius:14px;">
<tr><td style="padding:24px 20px 16px 20px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="64" valign="middle"><img src="${MARK_URL}" width="56" height="56" alt="YUKTI '27 emblem" style="display:block;border:0;width:56px;height:56px;" /></td>
<td valign="middle" style="padding-left:14px;"><div style="font-family:Arial,Helvetica,sans-serif;font-size:21px;letter-spacing:3px;color:${GOLD};font-weight:bold;">YUKTI &rsquo;27</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:2.4px;color:${MUTED};padding-top:5px;">INTANGIBLES &middot; TSM MADURAI</div></td>
</tr></table></td></tr>
<tr><td style="padding:0 20px;"><div style="height:1px;background-color:${GOLD_DIM};opacity:0.45;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
<tr><td style="padding:20px 20px 2px 20px;"><div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${GOLD_DIM};">Round 1 video</div>
<div style="font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.25;color:${INK};padding-top:8px;">${esc(name || 'Delegate')}</div></td></tr>
<tr><td style="padding:12px 20px 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.65;color:${INK};">
Your payment is verified, so the video box is open on your YUKTI &rsquo;27 profile. Send one video for ${esc(eventLine)}.</td></tr>
<tr><td style="padding:14px 20px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
<tr><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${MUTED};width:36%;">Reference</td><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${INK};">${esc(regId || '')}</td></tr>
${team ? `<tr><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${MUTED};">Team</td><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${INK};">${esc(team)}</td></tr>` : ''}
<tr><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${MUTED};">Last day</td><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${INK};">${esc(VIDEO_DEADLINE_LABEL)}</td></tr>
<tr><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${MUTED};">Size limit</td><td style="padding:8px 0;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${INK};">1 GB (mp4, mov or webm)</td></tr>
</table></td></tr>
<tr><td style="padding:18px 20px 0 20px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${GOLD}" style="border-radius:9px;"><a href="${esc(url)}" style="display:inline-block;padding:13px 22px;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:#1a1030;text-decoration:none;">Open the upload page</a></td></tr></table></td></tr>
<tr><td style="padding:14px 20px 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${MUTED};">
Sign in with the email you registered with. The link opens your own profile, so it will not work for anyone else.<br />
Button not working? Paste this into your browser: <span style="color:${GOLD};word-break:break-all;">${esc(url)}</span></td></tr>
<tr><td style="padding:16px 20px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1b1030" style="background-color:#1b1030;border:1px solid rgba(245,215,127,0.35);border-radius:10px;">
<tr><td style="padding:13px 15px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:${INK};">You do not need a Drive account, and no folder link is sent: the video goes straight from your profile to the committee. You can replace it until the last day.</td></tr></table></td></tr>
<tr><td style="padding:20px;"><div style="height:1px;background-color:${GOLD_DIM};opacity:0.3;line-height:1px;font-size:1px;">&nbsp;</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.7;color:${MUTED};padding-top:13px;">YUKTI &rsquo;27 &middot; Thiagarajar School of Management, Madurai<br />Questions? Reply to this mail or call the events team.</div></td></tr>
</table>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:1.6px;color:#6b5f80;padding:13px 0 2px 0;">INTANGIBLES &middot; INFINITE POSSIBILITIES</div>
</td></tr></table></body></html>`
}

/**
 * The committee's mail script attaches a PDF on every mail it sends, so the
 * instructions travel as a one-page sheet the delegate can keep: reference,
 * event, last day and the same link as the button.
 */
function videoPdf({ name, regId, ids }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' })
  doc.setFillColor(11, 5, 20)
  doc.rect(0, 0, 210, 297, 'F')
  doc.setTextColor(245, 215, 127)
  doc.setFontSize(20)
  doc.text("YUKTI '27", 20, 30)
  doc.setFontSize(9)
  doc.setTextColor(169, 156, 192)
  doc.text('INTANGIBLES  ·  TSM MADURAI', 20, 37)
  doc.setDrawColor(197, 155, 60)
  doc.line(20, 43, 190, 43)
  doc.setTextColor(244, 239, 255)
  doc.setFontSize(15)
  doc.text('Round 1 video upload', 20, 58)
  doc.setFontSize(12)
  doc.text(String(name || 'Delegate'), 20, 68)
  doc.setFontSize(10)
  doc.setTextColor(203, 213, 225)
  doc.text(`Reference: ${regId || ''}`, 20, 82)
  doc.text(`Event: ${eventTitles(ids).join(' · ')}`, 20, 89)
  doc.text(`Last day: ${VIDEO_DEADLINE_LABEL}`, 20, 96)
  doc.text('Limit: 1 GB, mp4 / mov / webm', 20, 103)
  doc.text('Open your profile, sign in with the email you registered with,', 20, 118)
  doc.text('then open this reference and send the video:', 20, 125)
  doc.setTextColor(245, 215, 127)
  doc.text(videoUploadUrl(regId), 20, 134)
  doc.setTextColor(169, 156, 192)
  doc.setFontSize(9)
  doc.text('You do not need a Drive account, and no folder link is sent.', 20, 150)
  doc.text('The video goes straight from your profile to the committee.', 20, 156)
  const dataUrl = doc.output('datauristring')
  return {
    base64: String(dataUrl).split(',')[1] || '',
    filename: `YUKTI-27-video-upload-${regId || 'reference'}.pdf`,
  }
}

/* ── sending ─────────────────────────────────────────────────── */

async function mailProvider(token) {
  const [endpointRaw, keyRaw, fromRaw] = await Promise.all([
    readSiteValue('pass_mail_endpoint', token),
    readSiteValue('pass_mail_key', token),
    readSiteValue('pass_mail_from', token),
  ])
  const endpoint = (endpointRaw || '').trim()
  const key = (keyRaw || '').trim()
  if (!endpoint || !key) return null
  return { endpoint, key, from: (fromRaw || '').trim() || DEFAULT_FROM }
}

/**
 * Sends the upload mail for one docket. Returns {sent, reason}; a failure is
 * never silent, the console shows it, and the committee can send it again.
 */
export async function sendVideoUploadMail({ row, items, token }) {
  const ids = videoEventsOn(items)
  if (!ids.length) return { sent: false, reason: 'not_a_video_event' }
  const to = String((row && row.email) || '').trim()
  if (!to) return { sent: false, reason: 'no_email' }

  const provider = await mailProvider(token)
  if (!provider) return { sent: false, reason: 'no_mail_provider' }

  let pdf
  try {
    pdf = videoPdf({ name: row.lead_name || row.name, regId: row.reg_id, ids })
  } catch {
    return { sent: false, reason: 'pdf_failed' }
  }

  const payload = {
    secret: provider.key,
    kind: 'mail',
    to,
    pdfBase64: pdf.base64,
    filename: pdf.filename,
    subject: videoMailSubject(ids),
    body: videoMailText({ name: row.lead_name || row.name, regId: row.reg_id, ids }),
    html: videoMailHtml({ name: row.lead_name || row.name, regId: row.reg_id, ids, team: row.team_name }),
    from: provider.from,
    fromName: FROM_NAME,
  }

  try {
    const res = await fetch(provider.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    })
    const answer = await res.json().catch(() => null)
    if (answer && answer.ok === true) return { sent: true, to }
    return { sent: false, reason: (answer && (answer.error || answer.message)) || `provider_${res.status}` }
  } catch {
    return { sent: false, reason: 'network_error' }
  }
}
