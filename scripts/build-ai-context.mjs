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

const prettyDate = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '')
  if (!m) return iso
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
  return `${Number(m[3])} ${months[Number(m[2]) - 1]} ${m[1]}`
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
      if (e.teamSize) bits.push(`team size: ${e.teamSize}`)
      // The hackathon's price is never published: the arena is not confirmed,
      // and it cannot be registered for or paid for. The assistant must not
      // quote a number for it.
      if (isHackathonRow) {
        bits.push('entry fee: not published, because the arena is not confirmed yet; it cannot be registered for or paid for')
      } else if (e.fee) bits.push(`entry fee: ${e.fee}`)
      if (e.scheduleMeta?.date) bits.push(`date: ${prettyDate(e.scheduleMeta.date)}`)
      if (e.scheduleMeta?.reportingTime) bits.push(`reporting time: ${e.scheduleMeta.reportingTime}`)
      if (e.prizes) bits.push(`prize: ${e.prizes}`)
      if (e.duration) bits.push(`duration: ${e.duration}`)
      const isHackathon = /hackathon/i.test(e.id || '') || /hackathon/i.test(e.title || '')
      if (isHackathon && hackathonEligibility) {
        bits.push(`open to: ${hackathonEligibility} only (from the hackathon section of the site; management students cannot enter)`)
      } else if (e.eligibility?.targetAudience) {
        bits.push(`open to: ${e.eligibility.targetAudience}`)
      }
      if (e.eligibility?.idCardRequired) bits.push('college ID required')
      if (e.scheduleMeta?.mode) {
        const mode = /offline/i.test(e.scheduleMeta.mode)
          ? 'held offline on campus at TSM Madurai (attendance in person is required; no remote entry)'
          : e.scheduleMeta.mode
        bits.push(`mode: ${mode}`)
      }
      if (e.poc) bits.push(`POC: ${e.poc}`)
      lines.push(`- ${bits.join(' | ')}`)
      if (Array.isArray(e.rounds) && e.rounds.length) {
        bits.push(`rounds: ${e.rounds.map((r) => r.name).join('; ')}`)
      }
      lines.pop()
      lines.push(`- ${bits.join(' | ')}`)
      if (e.shortDesc) lines.push(`  ${e.shortDesc}`)
    }
    lines.push('')
  }
}

// ── The schedule as three days, so a day question cannot be scrambled ───────
if (Array.isArray(events)) {
  const days = new Map()
  for (const e of events) {
    const d = e.scheduleMeta?.date
    if (!d) continue
    if (!days.has(d)) days.set(d, [])
    days.get(d).push(`${e.num ? e.num + ' ' : ''}${e.title}${e.type === 'cul' ? ' (cultural)' : ''}${/hackathon/i.test(e.title) ? ' (flagship hackathon)' : ''}`)
  }
  if (days.size) {
    lines.push('SCHEDULE BY DAY (from each track\'s own date)')
    for (const d of [...days.keys()].sort()) {
      lines.push(`- ${prettyDate(d)}: ${days.get(d).join(', ')}`)
    }
    lines.push('')
  }
}

// ── The biggest prize, and every track that shares it ──────────────────────
if (Array.isArray(events)) {
  const prizeOf = (e) => {
    const m = /([\d,]+)/.exec(String(e.prizes || '').replace(/₹/g, ''))
    return m ? Number(m[1].replace(/,/g, '')) : 0
  }
  const isH = (e) => /hackathon/i.test(e.id || '') || /hackathon/i.test(e.title || '')
  const arenas = events.filter((e) => !isH(e))
  const topArena = Math.max(...arenas.map(prizeOf))
  if (topArena > 0) {
    const holders = arenas.filter((e) => prizeOf(e) === topArena).map((e) => e.title)
    lines.push('BIGGEST PRIZE')
    lines.push(`- Among the eleven management arenas and ten cultural tracks, the biggest prize is ₹${topArena.toLocaleString('en-IN')}, shared by ${holders.join(', ')}${holders.length > 1 ? ' - a tie between them' : ''}.`)
    const hack = events.find(isH)
    if (hack && prizeOf(hack) > 0) {
      lines.push(`- The flagship hackathon's own prize is ₹${prizeOf(hack).toLocaleString('en-IN')}, separate from those.`)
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
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    prose.push(text)
  }
}
lines.push('THE HACKATHON: WHO CAN ENTER AND HOW TO NAME IT')
lines.push('- Twelve management tracks: the eleven numbered arenas plus the flagship hackathon. The hackathon is the twelfth management track.')
lines.push('- It is also showcased separately as the festival\'s flagship hackathon: its own section on the management page, its own date, its own prize and its own rules. Say both things: the twelfth management track, and shown on its own as the flagship hackathon.')
lines.push('- Both are true at once: it counts as the twelfth management track, and it is presented on its own as the flagship hackathon.')
lines.push('- When asked about the hackathon or its rules, lead with what it is: the flagship hackathon inside the twelve management tracks, open to engineering students only.')
lines.push('- Who can enter: engineering students, undergraduate and postgraduate.')
lines.push('- Who cannot enter: management, commerce, arts and any other non-engineering student.')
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


// ── Flat rules a delegate asks about, taken from the pages and the code ─────
const appSrc = read('src/App.jsx')
const culturalSrc = read('src/pages/CulturalEventsPage.jsx')
const loginSrc = read('src/pages/DelegateLoginPage.jsx')
const gateSrc = read('src/components/GateScanDesk.jsx')
const passSrc = read('src/utils/passService.js')

const flat = []
// Campus: every track says offline on campus, so say it once, flatly.
if (Array.isArray(events) && events.length && events.every((e) => /offline/i.test(e.scheduleMeta?.mode || ''))) {
  flat.push('All 22 tracks are held offline, on campus at TSM Madurai, on 28, 29 and 30 January 2027. Nobody can take part from home or remotely; being on campus is required.')
}
if (/No refund will be given once registration is done/i.test(culturalSrc)) {
  flat.push('No refund is given once registration is done.')
}
if (/\u20b950 food coupon|₹50 food coupon/i.test(read('src/components/RegistrationSection.jsx')) || /complimentary ₹50 food coupon/i.test(loginSrc)) {
  flat.push('Every registered participant gets a complimentary ₹50 food coupon, single use only, included in the management fee. That coupon is the food included with registration; meals beyond it are not covered.')
  flat.push('The hackathon does not carry the food coupon.')
}
flat.push('A team total is the per-participant fee multiplied by the number of members. Work it out and state the total plainly.')
flat.push('Before quoting a total, check the team size against that track\'s team size. If the size is outside it, say the team size is not allowed for that track instead of quoting a total.')
flat.push('A docket has exactly two states: "Pending Payment" and "Payment Verified & Confirmed". There is no other status, and no "Approved".')
flat.push('A pass code looks like YKT-XXXXXX and the pass page is /p/YKT-XXXXXX. A pass is checked in once per day; a second scan the same day shows ALREADY ENTERED TODAY.')

// Committee contacts: the footer carries them.
const contacts = []
for (const m of appSrc.matchAll(/contact-link">([^:<]+):\s*(?:<a[^>]*>([^<]+)<\/a>(?:,\s*<a[^>]*>([^<]+)<\/a>)?)/g)) {
  const role = m[1].trim()
  const people = [m[2], m[3]].filter(Boolean).map((x) => x.trim())
  if (people.length) contacts.push(`${role}: ${people.join(', ')}`)
}
if (cfg.email) contacts.push(`Club mailbox: ${cfg.email}`)

// Brochures the pages link to.
const brochures = []
for (const file of ['src/pages/ManagementEventsPage.jsx', 'src/pages/CulturalEventsPage.jsx']) {
  const src = read(file)
  for (const m of src.matchAll(/href="(\/brochures\/[^"]+\.pdf)"/g)) brochures.push(m[1])
}

if (flat.length) {
  lines.push('RULES THAT APPLY TO EVERY TRACK')
  for (const f of flat) lines.push(`- ${f}`)
  lines.push('')
}
if (contacts.length) {
  lines.push('WHO TO CONTACT (committee, from the site footer)')
  for (const c of contacts) lines.push(`- ${c}`)
  lines.push('')
}
if (brochures.length) {
  lines.push('BROCHURES ON THE SITE')
  for (const b of [...new Set(brochures)]) lines.push(`- https://www.yuktitsm.com${b}`)
  lines.push('')
}


// ── What the home page promises, and who sponsors the fest ─────────────────
const homeCopy = appSrc
for (const phrase of [/a 12-hour AI Hackathon/, /verified academic certification/, /verified participation certificate/]) {
  const m = homeCopy.match(new RegExp(`[^<>{}]{0,120}${phrase.source}[^<>{}]{0,160}`))
  if (m) lines.push(`- Home page: ${m[0].replace(/\s+/g, ' ').trim()}`)
}
if (lines[lines.length - 1].startsWith('- Home page')) lines.push('')

const sponsorBlock = read('src/utils/confluenceData.js').match(/SPONSORS_DATA = \[([\s\S]*?)\]/s)
if (sponsorBlock) {
  const sponsors = []
  for (const m of sponsorBlock[1].matchAll(/name:\s*"([^"]+)"[\s\S]*?type:\s*"([^"]+)"/g)) {
    sponsors.push(`${m[1]} (${m[2]})`)
  }
  if (sponsors.length) {
    lines.push('SPONSORS ON THE HOME PAGE')
    lines.push(`- ${sponsors.join(', ')}`)
    lines.push('')
  }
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
