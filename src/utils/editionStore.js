/**
 * YUKTI — the edition the site is pointing at.
 *
 * One row in public.edition holds everything that belongs to a single edition:
 * the number, the dates, the theme, the tagline, the hero line, the prize pool,
 * the venue and the button labels. The console edits it; every page reads it
 * through this module, so next year is a form and not a deploy.
 *
 * The defaults below are the last values we shipped, so a reader that cannot
 * reach the database still shows a complete, correct page instead of blanks.
 */
import { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export const EDITION_DEFAULTS = {
  number: 29,
  start_date: '2027-01-28',
  end_date: '2027-01-30',
  theme: 'INTANGIBLES',
  tagline: 'INFINITE POSSIBILITIES',
  hero_sub:
    'Exploring the human-AI nexus, celebrating the core values of innovation and creativity. Where logic meets magic and human intuition collaborates with artificial intelligence.',
  prize_pool: 350000,
  venue: 'TSM Campus, Thiruparankundram, Madurai, Tamil Nadu 625005',
  cta_primary: "Register for YUKTI '27",
  cta_secondary: 'Management Tracks',
}

const CACHE_KEY = 'yk.edition.v1'
let cached = null
let inflight = null

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** 'YYYY-MM-DD' into parts, without letting a timezone move the day. */
function parts(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''))
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]) - 1, d: Number(m[3]) }
}

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? { ...EDITION_DEFAULTS, ...parsed } : null
  } catch {
    return null
  }
}

export async function loadEdition() {
  if (cached) return cached
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_edition`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      })
      if (res.ok) {
        const row = await res.json()
        if (row && typeof row === 'object' && !Array.isArray(row)) {
          cached = { ...EDITION_DEFAULTS, ...row }
          try {
            sessionStorage.setItem(CACHE_KEY, JSON.stringify(cached))
          } catch {
            /* private mode: the module copy still serves this page */
          }
          return cached
        }
      }
    } catch {
      /* offline or blocked: fall through to the cached copy */
    }
    cached = readCache() || EDITION_DEFAULTS
    return cached
  })()
  const value = await inflight
  inflight = null
  return value
}

/** Drop the cached copy, after the console saves a change. */
export function clearEditionCache() {
  cached = null
  try {
    sessionStorage.removeItem(CACHE_KEY)
  } catch {
    /* nothing to clear */
  }
}

export function useEdition() {
  const [edition, setEdition] = useState(cached || readCache() || EDITION_DEFAULTS)
  useEffect(() => {
    let alive = true
    loadEdition().then((value) => {
      if (alive && value) setEdition(value)
    })
    return () => {
      alive = false
    }
  }, [])
  return edition
}

/* ── how the values are written on the page ───────────────────── */

export function ordinal(n) {
  const num = Number(n) || 0
  const mod100 = num % 100
  if (mod100 >= 11 && mod100 <= 13) return `${num}th`
  const suffix = { 1: 'st', 2: 'nd', 3: 'rd' }[num % 10] || 'th'
  return `${num}${suffix}`
}

export function editionBadge(edition) {
  return `${ordinal(edition.number)} Edition \u00b7 Pan-India Management & Cultural Fest`
}

/** "28, 29 & 30 January 2027", the long form the cards use. */
export function datesLong(edition) {
  const a = parts(edition.start_date)
  const b = parts(edition.end_date)
  if (!a || !b) return ''
  if (a.y === b.y && a.m === b.m) {
    const days = []
    for (let d = a.d; d <= b.d; d += 1) days.push(d)
    const list = days.length === 1 ? `${days[0]}` : `${days.slice(0, -1).join(', ')} & ${days[days.length - 1]}`
    return `${list} ${MONTHS[a.m]} ${a.y}`
  }
  return `${a.d} ${MONTHS[a.m]} ${a.y} \u2013 ${b.d} ${MONTHS[b.m]} ${b.y}`
}

/** "28 – 30 January 2027", the meta row and the ticket use this one. */
export function datesRange(edition) {
  const a = parts(edition.start_date)
  const b = parts(edition.end_date)
  if (!a || !b) return ''
  if (a.y === b.y && a.m === b.m) {
    if (a.d === b.d) return `${a.d} ${MONTHS[a.m]} ${a.y}`
    return `${a.d} \u2013 ${b.d} ${MONTHS[a.m]} ${a.y}`
  }
  return `${a.d} ${MONTHS[a.m]} ${a.y} \u2013 ${b.d} ${MONTHS[b.m]} ${b.y}`
}

/** "28 – 30 Jan 2027", for the small print on a printed pass. */
export function datesShort(edition) {
  const a = parts(edition.start_date)
  const b = parts(edition.end_date)
  if (!a || !b) return ''
  if (a.y === b.y && a.m === b.m) return `${a.d}\u2013${b.d} ${MONTHS_SHORT[a.m]} ${a.y}`
  return `${a.d} ${MONTHS_SHORT[a.m]} \u2013 ${b.d} ${MONTHS_SHORT[b.m]} ${b.y}`
}

/** "30 January 2027", one end of the run on its own. */
export function dayLong(edition, which = 'end') {
  const start = parts(edition.start_date)
  const end = parts(edition.end_date)
  if (!start || !end) return ''
  if (which === 'start') return `${start.d} ${MONTHS[start.m]} ${start.y}`
  if (which === 'end') return `${end.d} ${MONTHS[end.m]} ${end.y}`
  // The middle day of the run, used by the pages that call out one track's day.
  const mid = new Date(Date.UTC(start.y, start.m, start.d + 1))
  return `${mid.getUTCDate()} ${MONTHS[mid.getUTCMonth()]} ${mid.getUTCFullYear()}`
}

/** "28-30 January 2027", for meta descriptions and prose. */
export function datesCompact(edition) {
  const a = parts(edition.start_date)
  const b = parts(edition.end_date)
  if (!a || !b) return ''
  if (a.y === b.y && a.m === b.m) return `${a.d}-${b.d} ${MONTHS[a.m]} ${a.y}`
  return `${a.d} ${MONTHS[a.m]} ${a.y} to ${b.d} ${MONTHS[b.m]} ${b.y}`
}

export function isoDate(edition, which = 'start') {
  return which === 'end' ? edition.end_date : edition.start_date
}

/** Indian grouping, the way the prize is written on the page. */
export function rupees(value) {
  const n = Number(value || 0)
  return `\u20b9${n.toLocaleString('en-IN')}`
}

export function year(edition) {
  const a = parts(edition.start_date)
  return a ? a.y : ''
}

/** "YUKTI ’27" with the two-digit year that follows the dates. */
export function festName(edition) {
  const y = year(edition)
  return y ? `YUKTI \u2019${String(y).slice(2)}` : 'YUKTI'
}
