/**
 * YUKTI '27 — the pass mail, as HTML.
 *
 * A mail is not a web page: tables for layout, every style inline, no external
 * fonts, no scripts, nothing that needs an image to make sense. The mark at the
 * top is a hosted PNG with real alt text, so the mail still reads when images
 * are blocked. Sized for a 360px phone first.
 */

const MARK_URL = 'https://www.yuktitsm.com/yukti-mark-160.png'
const INK = '#f4efff'
const MUTED = '#a99cc0'
const GOLD = '#f5d77f'
const GOLD_DIM = '#c59b3c'
const GROUND = '#0b0514'
const CARD = '#140b22'

const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const rupees = (n) => `\u20b9${Number(n || 0).toLocaleString('en-IN')}`

const row = (label, value, last) => `
  <tr><td style="padding:9px 0;border-bottom:${last ? 'none' : '1px solid rgba(197,155,60,0.16)'};font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${MUTED};width:36%;vertical-align:top;">${esc(label)}</td>
  <td style="padding:9px 0;border-bottom:${last ? 'none' : '1px solid rgba(197,155,60,0.16)'};font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${INK};vertical-align:top;">${esc(value)}</td></tr>`

export function passMailHtml(pass, options = {}) {
  const name = (pass && (pass.name || pass.lead_name)) || 'Delegate'
  const code = (pass && (pass.code || pass.reg_id)) || ''
  // The delegate quotes the reference number when they ask about anything; the
  // pass code is what the gate scans. Both belong in the mail.
  const reference = (pass && (pass.reg_id || pass.reference)) || ''
  const arenas = (pass && Array.isArray(pass.arenas) ? pass.arenas : []).map((a) => a && a.title).filter(Boolean)
  const passUrl = options.passUrl || (code ? `https://www.yuktitsm.com/p/${encodeURIComponent(code)}` : '')
  const team = pass && pass.team_name
  const college = pass && pass.college
  const amount = pass && pass.amount
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Your YUKTI '27 delegate pass</title></head>
<body style="margin:0;padding:0;background-color:${GROUND};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GROUND}" style="background-color:${GROUND};"><tr><td align="center" style="padding:22px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${CARD}" style="max-width:600px;width:100%;background-color:${CARD};border:1px solid rgba(197,155,60,0.35);border-radius:14px;">
<tr><td style="padding:24px 20px 16px 20px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="64" valign="middle"><img src="${MARK_URL}" width="56" height="56" alt="YUKTI '27 emblem" style="display:block;border:0;width:56px;height:56px;" /></td>
<td valign="middle" style="padding-left:14px;"><div style="font-family:Arial,Helvetica,sans-serif;font-size:21px;letter-spacing:3px;color:${GOLD};font-weight:bold;">YUKTI &rsquo;27</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:2.4px;color:${MUTED};padding-top:5px;">INTANGIBLES &middot; TSM MADURAI</div></td>
</tr></table></td></tr>
<tr><td style="padding:0 20px;"><div style="height:1px;background-color:${GOLD_DIM};opacity:0.45;line-height:1px;font-size:1px;">&nbsp;</div></td></tr>
<tr><td style="padding:20px 20px 2px 20px;"><div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:${GOLD_DIM};">Delegate pass</div>
<div style="font-family:Georgia,'Times New Roman',serif;font-size:25px;line-height:1.25;color:${INK};padding-top:8px;">${esc(name)}</div></td></tr>
<tr><td style="padding:4px 20px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${row('Pass code', code)}${reference ? row('Reference number', reference) : ''}${row('Arenas', arenas.join(' \u00b7 '))}${team ? row('Team', team) : ''}${college ? row('College', college) : ''}${pass && pass.utr ? row('TXN / UTR', String(pass.utr)) : ''}${amount ? row('Paid', rupees(amount), true) : ''}
</table></td></tr>
<tr><td style="padding:16px 20px 0 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#1b1030" style="background-color:#1b1030;border:1px solid rgba(245,215,127,0.35);border-radius:10px;">
<tr><td style="padding:13px 15px;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.6;color:${INK};">Your pass is attached as a PDF. Show it at the desk: they check the code and the name on it.</td></tr></table></td></tr>
<tr><td style="padding:14px 20px 0 20px;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:${MUTED};">Cannot open the attachment? Your pass is always here: <a href="${esc(passUrl)}" style="color:${GOLD};text-decoration:none;">${esc(passUrl)}</a></td></tr>
<tr><td style="padding:20px;"><div style="height:1px;background-color:${GOLD_DIM};opacity:0.3;line-height:1px;font-size:1px;">&nbsp;</div>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;line-height:1.7;color:${MUTED};padding-top:13px;">YUKTI &rsquo;27 &middot; Thiagarajar School of Management, Madurai<br />One pass per docket, not transferable. Keep it after the tear.</div></td></tr>
</table>
<div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;letter-spacing:1.6px;color:#6b5f80;padding:13px 0 2px 0;">INTANGIBLES &middot; INFINITE POSSIBILITIES</div>
</td></tr></table></body></html>`
}

/** The same mail as plain text, for clients that block HTML. */
export function passMailText(pass, options = {}) {
  const name = (pass && (pass.name || pass.lead_name)) || 'Delegate'
  const code = (pass && (pass.code || pass.reg_id)) || ''
  const arenas = (pass && Array.isArray(pass.arenas) ? pass.arenas : []).map((a) => a && a.title).filter(Boolean)
  const passUrl = options.passUrl || (code ? `https://www.yuktitsm.com/p/${encodeURIComponent(code)}` : '')
  const lines = [
    `Hello ${name},`,
    '',
    "Your YUKTI '27 delegate pass is attached as a PDF. Show it at the desk: they check the code and the name on it.",
    '',
    `Pass code: ${code}`,
    arenas.length ? `Arenas: ${arenas.join(' \u00b7 ')}` : '',
    pass && pass.team_name ? `Team: ${pass.team_name}` : '',
    pass && pass.college ? `College: ${pass.college}` : '',
    '',
    `If the attachment will not open, your pass is at ${passUrl}`,
    '',
    "YUKTI '27, TSM Madurai",
  ]
  return lines.join('\n')
}
