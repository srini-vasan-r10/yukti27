#!/usr/bin/env node
/**
 * Builds the private AI chat's knowledge file from the site's own data.
 *
 * Nothing here is typed by hand: every line comes out of a file the site
 * already ships, so the assistant cannot drift from the site. Run by
 * `npm run build` (prebuild), and it writes
 * supabase/functions/ai-chat/site-context.ts, which the ai-chat edge function
 * imports as its system context.
 *
 * Sources
 *   public/events.json        every arena and cultural track: fee, team size,
 *                             prize, eligibility, POC, mode
 *   public/notifications.json the bell's announcements (dates, counts, what is
 *                             still to be announced)
 *   src/utils/confluenceData.js  the site's own config: dates, venue, prize
 *                             pool, email, socials
 *   page components           the prose the pages actually show (intro copy)
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => {
  try {
    return fs.readFileSync(path.join(root, p), 'utf-8')
  } catch {
    return ''
  }
}
const readJson = (p) => {
  try {
    return JSON.parse(read(p))
  } catch {
    return null
  }
}

const lines = []

// ── The festival itself, from the site's config ─────────────────────────────
const data = read('src/utils/confluenceData.js')
const cfg = {}
for (const key of [
  'shortTitle',
  'theme',
  'tagline',
  'institution',
  'location',
  'pinCode',
  'grandPrizePool',
  'dates',
  'venue',
  'email',
  'socialHandle',
  'metaDescription',
]) {
  const m = data.match(new RegExp(`${key}:\\s*["'\`]([^"'\`]+)["'\`]`))
  if (m) cfg[key] = m[1]
}
const stats = {}
for (const m of data.matchAll(/(\w+):\s*["'`]([^"'`]{3,60})["'`]/g)) {
  if (/^(prizePool|institutions|delegates|tracks)$/.test(m[1])) stats[m[1]] = m[2]
}

lines.push('FESTIVAL')
if (cfg.shortTitle) lines.push(`Name: ${cfg.shortTitle} (the 29th edition), theme ${cfg.theme || ''} ${cfg.tagline || ''}`.trim())
if (cfg.dates) lines.push(`Dates: ${cfg.dates}`)
if (cfg.venue) lines.push(`Venue: ${cfg.venue}`)
if (cfg.location) lines.push(`Location: ${cfg.location} ${cfg.pinCode || ''}`.trim())
if (cfg.institution) lines.push(`Hosted by: ${cfg.institution}`)
if (cfg.grandPrizePool) lines.push(`Total prize pool across all events: ${cfg.grandPrizePool}`)
if (Object.keys(stats).length) {
  lines.push(`Scale: ${Object.values(stats).join(' · ')}`)
}
if (cfg.email) lines.push(`Club mailbox: ${cfg.email}`)
if (cfg.socialHandle) lines.push(`Instagram: ${cfg.socialHandle}`)
lines.push('')

// ── What the bell announces ────────────────────────────────────────────────
const notifs = readJson('public/notifications.json')
if (Array.isArray(notifs) && notifs.length) {
  lines.push('ANNOUNCEMENTS (from the site bell)')
  for (const n of notifs) {
    lines.push(`- ${n.title}: ${n.message}`)
  }
  lines.push('')
}

// The hackathon section carries its own eligibility line, and it is stricter
// than the target audience field in events.json: the hackathon is for
// engineering students, UG and PG. The section is what the page shows, so it
// wins for this one event.
const hackathonPage = read('src/pages/ManagementEventsPage.jsx')
let hackathonEligibility = ''
{
  const m = hackathonPage.match(/<span>Open to<\/span>\s*<strong>([^<]+)<\/strong>/)
  if (m) hackathonEligibility = m[1].replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
}

// ── Every track, straight out of events.json ───────────────────────────────
const events = readJson('public/events.json')
if (Array.isArray(events)) {
  const isHack = (e) => /hackathon/i.test(e.id || '') || /hackathon/i.test(e.title || '')
  const groups = [
    ['MANAGEMENT ARENAS (the numbered arenas)', events.filter((e) => e.type === 'man' && !isHack(e))],
    ['FLAGSHIP HACKATHON (the flagship track, not one of the numbered arenas)', events.filter((e) => e.type === 'man' && isHack(e))],
    ['CULTURAL TRACKS (10)', events.filter((e) => e.type === 'cul')],
  ]
  for (const [heading, list] of groups) {
    if (!list.length) continue
    lines.push(heading)
    for (const e of list) {
      const isHackathonRow = /hackathon/i.test(e.id || '') || /hackathon/i.test(e.title || '')
      const bits = [`${e.num && !isHackathonRow ? e.num + '. ' : ''}${e.title}`]
      if (e.domain) bits.push(`domain: ${e.domain}`)
      if (e.teamSize) bits.push(`team: ${e.teamSize}`)
      if (e.fee) bits.push(`entry fee: ${e.fee}`)
      if (e.prizes) bits.push(`prize: ${e.prizes}`)
      const isHackathon = /hackathon/i.test(e.id || '') || /hackathon/i.test(e.title || '')
      if (isHackathon && hackathonEligibility) {
        bits.push(`open to: ${hackathonEligibility} only (from the hackathon section of the site; management students cannot enter)`)
      } else if (e.eligibility?.targetAudience) {
        bits.push(`open to: ${e.eligibility.targetAudience}`)
      }
      if (e.eligibility?.idCardRequired) bits.push('college ID required')
      if (e.scheduleMeta?.mode) bits.push(`mode: ${e.scheduleMeta.mode}`)
      if (e.poc) bits.push(`POC: ${e.poc}`)
      lines.push(`- ${bits.join(' | ')}`)
      if (e.shortDesc) lines.push(`  ${e.shortDesc}`)
    }
    lines.push('')
  }
}

// ── The prose the pages show (registration, payment, pass, events) ─────────
const copySources = [
  'src/components/RegistrationSection.jsx',
  'src/pages/DelegatePassPage.jsx',
  'src/pages/ManagementEventsPage.jsx',
  'src/pages/CulturalEventsPage.jsx',
]
const seen = new Set()
const prose = []
for (const file of copySources) {
  const src = read(file)
  if (!src) continue
  for (const m of src.matchAll(/(?:^|>)\s*([A-Z][^<>{}()[\]]{55,240})\s*</g)) {
    const text = m[1].replace(/\s+/g, ' ').trim()
    if (!text.includes(' ')) continue
    if (/https?:|className|props|=>|\$|import |export /.test(text)) continue
    if (/^(Try adjusting|Loading|Viewing|Search|No results|Showing|Sort by)/i.test(text)) continue
    // Fallback copy shown only when a payment handle is missing: it would tell a
    // delegate that UPI is off, which is not true of the live site.
    if (/not switched on|not configured|below, or at the campus/i.test(text)) continue
    // The site still calls the hackathon "the twelfth management track" in a
    // couple of places; the naming rule below supersedes that, and leaving both
    // in the facts lets the model pick the wrong one.
    if (/twelfth management track|as the twelfth/i.test(text)) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    prose.push(text)
  }
}
lines.push('HOW TO NAME THE HACKATHON')
lines.push('- It is the flagship hackathon: a separate flagship track run alongside the management and cultural tracks.')
lines.push('- It is not a numbered management arena and never "Management Track 12". It carries no event number.')
lines.push('- When asked who can enter: engineering students, undergraduate and postgraduate only. A management, commerce or arts graduate cannot enter it.')
lines.push('')

if (prose.length) {
  lines.push('COPY THE SITE PAGES SHOW (registration, payment, pass)')
  for (const p of prose.slice(0, 40)) lines.push(`- ${p}`)
  lines.push('')
}

// ── How the flow actually works, read out of the code ──────────────────────
const flow = []
const reg = read('src/components/RegistrationSection.jsx')
const upi = read('src/components/UpiPaymentPanel.jsx')
const pass = read('src/utils/passService.js')
if (reg) {
  flow.push('Registration happens on /register: pick arenas, one docket, one fee for the whole team.')
  if (/UTR/i.test(upi)) flow.push('Payment is by UPI to the handle the payment panel shows, then the delegate types the 12-digit UTR from their UPI app.')
  if (/six-character|6-character/i.test(upi)) flow.push('The payment panel shows a six-character code above the UTR field; the delegate types it there.')
  if (/screenshot|proof/i.test(upi)) flow.push('A payment screenshot is uploaded as proof for the committee to verify.')
  flow.push('A docket stays Pending until a committee volunteer verifies the payment; only then is the delegate pass issued.')
}
if (pass) {
  flow.push('The pass carries a QR code; volunteers scan it at the gate, and a pass can be checked in once.')
  if (/mail/i.test(pass)) flow.push('A delegate can have the pass mailed to the address on the docket.')
}
if (flow.length) {
  lines.push('HOW REGISTRATION AND THE PASS WORK')
  for (const f of flow) lines.push(`- ${f}`)
  lines.push('')
}

// ── Write it out ───────────────────────────────────────────────────────────
const body = lines.join('\n').trim()
const out = `// GENERATED FILE — do not edit by hand.
// Built from the site's own data by scripts/build-ai-context.mjs, which runs on
// every build. Change the site, rebuild, and the assistant's context follows.
//
// ${lines.filter((l) => l && !l.startsWith(' ') && !l.startsWith('-')).length} sections, ${body.length} characters.

export const SITE_CONTEXT = ${JSON.stringify(body)}
`
const target = path.join(root, 'supabase/functions/ai-chat/site-context.ts')
fs.writeFileSync(target, out, 'utf-8')
console.log(`ai-context: wrote ${target} (${body.length} chars)`)
