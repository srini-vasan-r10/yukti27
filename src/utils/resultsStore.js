/**
 * YUKTI '27 — results, as both results pages show them.
 *
 * One source, two readers: the deck at /yk27-results-5f3a91c7 and the delegate
 * cards. public/results.json carries the schedule side - title, track, day,
 * start time, venue - and is what a page falls back to when it cannot reach the
 * database. public.event_results carries what the committee posts during the
 * fest, one row per place, and it wins over the file, so a result entered once
 * shows on both pages on the next load with no deploy.
 *
 * While RESULTS_SAMPLE is on, the delegate page reads public/results-sample.json
 * instead: invented names, clearly labelled, so the layout can be reviewed
 * before the fest.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { RESULTS_SAMPLE } from './featureFlags'

const EDITION = 29

/** position in public.event_results -> the slot on an event. */
const SLOTS = { winner: 'winner', runner_up: 'runnerUp', third: 'third' }

const blankPlace = () => ({ name: '', college: '', members: '' })

function normalisePlace(value) {
  const place = value && typeof value === 'object' ? value : {}
  return {
    name: String(place.name || place.team_name || '').trim(),
    college: String(place.college || '').trim(),
    members: String(place.members || '').trim(),
  }
}

function normaliseEvent(event) {
  return {
    id: String(event?.id || ''),
    title: String(event?.title || ''),
    // 'man', 'cul', or 'hack' for the hackathon, which is never counted as management.
    type: ['cul', 'hack'].includes(event?.type) ? event.type : 'man',
    date: String(event?.date || ''),
    time: String(event?.time || ''),
    venue: String(event?.venue || ''),
    winner: normalisePlace(event?.winner),
    runnerUp: normalisePlace(event?.runnerUp || event?.runner_up),
    third: normalisePlace(event?.third),
  }
}

async function readJson(url) {
  const res = await fetch(url, { cache: 'no-store' })
  if (!res.ok) throw new Error(`could not read ${url}`)
  return res.json()
}

/** The committee's rows. Anon can read them; only a console member can write. */
async function readRows() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/event_results?select=event_id,position,team_name,college,members&edition_number=eq.${EDITION}`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
    )
    if (!res.ok) return []
    const rows = await res.json()
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

/**
 * The schedule the entry desk has written: day, time and venue per arena.
 * Public read; the super admin writes it. An empty answer just means nobody has
 * moved anything yet, and the file's own schedule stands.
 */
async function readSchedule() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/event_schedule?select=event_id,day,start_time,venue&edition_number=eq.${EDITION}`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` }, cache: 'no-store' },
    )
    if (!res.ok) return []
    const rows = await res.json()
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

/** A written row wins over the file, field by field, so an edited venue never
 *  gets overwritten by the shipped one. */
function foldSchedule(events, rows) {
  const byId = new Map(events.map((event) => [event.id, event]))
  rows.forEach((row) => {
    const event = byId.get(String(row.event_id || ''))
    if (!event) return
    if (row.day) event.date = String(row.day).slice(0, 10)
    if (row.start_time !== null && row.start_time !== undefined) event.time = String(row.start_time)
    if (row.venue !== null && row.venue !== undefined) event.venue = String(row.venue)
  })
  return events
}

function foldRows(events, rows) {
  const byId = new Map(events.map((event) => [event.id, event]))
  rows.forEach((row) => {
    const event = byId.get(String(row.event_id || ''))
    const slot = SLOTS[row.position]
    if (!event || !slot) return
    event[slot] = normalisePlace(row)
  })
  return events
}

/**
 * Everything a results page needs.
 *
 * sample: read the invented preview file instead of the real source.
 */
/**
 * Which source a page should read. ?sample=1 asks for the invented preview
 * file, which the page labels as such; otherwise the site-wide flag decides.
 */
function resolveSample(asked) {
  if (asked !== undefined) return asked
  const param = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('sample') === '1'
  return RESULTS_SAMPLE || param
}

export async function loadResults({ sample } = {}) {
  sample = resolveSample(sample)
  const base = await readJson(sample ? '/results-sample.json' : '/results.json')
  const events = (Array.isArray(base?.events) ? base.events : []).map(normaliseEvent)
  if (!sample) {
    const [rows, schedule] = await Promise.all([readRows(), readSchedule()])
    foldRows(events, rows)
    foldSchedule(events, schedule)
  }
  return {
    edition: String(base?.edition || ''),
    days: Array.isArray(base?.days) ? base.days : [],
    events,
    sample: Boolean(sample),
  }
}

/** The places an event has, in order, for a card or a slide. */
export function placesOf(event) {
  return [
    { key: 'winner', label: 'First', ...normalisePlace(event?.winner) },
    { key: 'runnerUp', label: 'Second', ...normalisePlace(event?.runnerUp) },
    { key: 'third', label: 'Third', ...normalisePlace(event?.third) },
  ].filter((place) => place.name)
}

/* ── live updates ────────────────────────────────────────────────────────────
 * The results pages read the results once and then keep asking, quietly. A
 * pull never clears what is on screen: the page keeps the data it has and only
 * swaps when a newer answer is actually different. The last good answer is
 * kept in localStorage, so a screen that comes back to a dead network still
 * shows the results it last had instead of an error.
 */
const LAST_GOOD_KEY = 'yk27.results.last'

function saveLastGood(payload) {
  try {
    localStorage.setItem(LAST_GOOD_KEY, JSON.stringify({ at: Date.now(), payload }))
  } catch {
    /* private mode: the page still works, it just cannot remember */
  }
}

/** The last results this browser read, or null. */
export function lastGoodResults() {
  try {
    const raw = localStorage.getItem(LAST_GOOD_KEY)
    if (!raw) return null
    const held = JSON.parse(raw)
    const payload = held && held.payload
    return payload && Array.isArray(payload.events) ? payload : null
  } catch {
    return null
  }
}

/** Cheap equality, so a pull that changed nothing does not touch the screen. */
export function sameResults(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  try {
    return JSON.stringify(a) === JSON.stringify(b)
  } catch {
    return false
  }
}

/**
 * Read the results now, then keep reading them in the background.
 *
 * Fires on a timer, when the window comes back into focus, and when the tab
 * becomes visible again, so a screen that was asleep catches up the moment it
 * is looked at. Never reports a failure as data: a pull that fails either
 * leaves the page alone or, on the very first read, hands back the last good
 * answer this browser held.
 */
/**
 * A cheap fingerprint of the two tables the desk writes: the newest posted
 * result and the newest schedule row. One small read, no bodies, and a pull
 * that changed nothing costs nothing else.
 */
async function readRevision() {
  try {
    const [results, schedule] = await Promise.all([
      fetch(`${SUPABASE_URL}/rest/v1/event_results?select=updated_at&edition_number=eq.${EDITION}&order=updated_at.desc&limit=1`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
        cache: 'no-store',
      }).then((res) => (res.ok ? res.json() : [])),
      fetch(`${SUPABASE_URL}/rest/v1/event_schedule?select=updated_at&edition_number=eq.${EDITION}&order=updated_at.desc&limit=1`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
        cache: 'no-store',
      }).then((res) => (res.ok ? res.json() : [])),
    ])
    const at = (rows) => (Array.isArray(rows) && rows[0] ? String(rows[0].updated_at || '') : '')
    return `${at(results)}|${at(schedule)}`
  } catch {
    return ''
  }
}

export function subscribeResults({ sample, intervalMs = 5000, onData } = {}) {
  sample = resolveSample(sample)
  let stopped = false
  let inFlight = false
  let revision = ''
  let first = true

  const pull = async (force = false) => {
    if (stopped || inFlight) return
    // A hidden tab costs nothing: the visibility handler pulls the moment it
    // comes back, so a wall screen that was asleep catches up when it is seen.
    if (typeof document !== 'undefined' && document.hidden && !force) return
    inFlight = true
    try {
      if (!sample) {
        const next = await readRevision()
        if (!first && !force && next && next === revision) return
        revision = next
        first = false
      }
      const next = await loadResults({ sample })
      if (stopped) return
      saveLastGood(next)
      onData?.(next)
    } catch {
      if (stopped) return
      const held = lastGoodResults()
      if (held) onData?.(held)
    } finally {
      inFlight = false
    }
  }

  pull()
  const timer = setInterval(pull, intervalMs)
  const onFocus = () => pull()
  const onVisible = () => {
    if (document.visibilityState === 'visible') pull()
  }
  window.addEventListener('focus', onFocus)
  document.addEventListener('visibilitychange', onVisible)

  return () => {
    stopped = true
    clearInterval(timer)
    window.removeEventListener('focus', onFocus)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

/* ── special announcements ───────────────────────────────────────────────────
 * A result the committee wants called out on the wall. The desk writes one row,
 * the deck picks it up within a few seconds - much faster than the results
 * themselves, because this one is meant to land while the room is watching -
 * and takes the screen for it, then goes back to the loop where it stopped.
 *
 * Nothing is marked played in the database: the deck remembers which rows it
 * has already shown, so a second screen reading the same list never replays one
 * and pressing the button twice does not stack.
 */
const ANNOUNCEMENTS_MS = 4000

export async function readAnnouncements() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/result_announcements?select=id,event_id,event_title,position,team_name,college,created_at&edition_number=eq.${EDITION}&order=created_at.asc&limit=20`,
      {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
        cache: 'no-store',
      },
    )
    if (!res.ok) return []
    const rows = await res.json()
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

/** Watch for announcements. Fast on purpose; it is the one thing that must not wait. */
export function subscribeAnnouncements({ intervalMs = ANNOUNCEMENTS_MS, onAnnouncement } = {}) {
  let stopped = false
  const pull = async () => {
    if (stopped) return
    const rows = await readAnnouncements()
    if (!stopped && rows.length > 0) onAnnouncement?.(rows)
  }
  pull()
  const timer = setInterval(pull, intervalMs)
  const onFocus = () => pull()
  window.addEventListener('focus', onFocus)
  return () => {
    stopped = true
    clearInterval(timer)
    window.removeEventListener('focus', onFocus)
  }
}
