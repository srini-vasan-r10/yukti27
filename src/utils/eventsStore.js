/**
 * YUKTI '27 — events as the site shows them.
 *
 * The static dataset is the baseline. The events team edits fees, team sizes,
 * prize money and POC contacts from the console, and those edits live in the
 * database; this module folds them into the same objects the whole site already
 * imports, so a change shows up on the next page load without a deploy.
 */
import base from '../../public/events.json'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS } from './confluenceData'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export const EVENTS = base

const rupees = (n) => `\u20b9${Number(n || 0).toLocaleString('en-IN')}`

/** Fold one override row into the event it names, in place. */
export function applyOverride(event, row) {
  if (!event || !row) return event
  if (row.fee_amount !== null && row.fee_amount !== undefined && Number(row.fee_amount) > 0) {
    const amount = Number(row.fee_amount)
    event.feeStructure = { ...(event.feeStructure || {}), amount, displayFee: `${rupees(amount)} (per participant)` }
    event.fee = `${rupees(amount)} (per participant)`
  }
  if (row.team_label) event.teamSize = row.team_label
  if (row.team_min !== null && row.team_min !== undefined) {
    event.teamConstraints = { ...(event.teamConstraints || {}), minMembers: Number(row.team_min) }
  }
  if (row.team_max !== null && row.team_max !== undefined) {
    event.teamConstraints = { ...(event.teamConstraints || {}), maxMembers: Number(row.team_max) }
  }
  if (row.prize) event.prizes = row.prize
  if (row.poc) event.poc = row.poc
  // Rounds come back as the same {name, desc} array the dataset uses, so the
  // detail panel renders an override with no other change.
  if (Array.isArray(row.rounds) && row.rounds.length) event.rounds = row.rounds
  event.__edited = { by: row.updated_by || '', at: row.updated_at || '' }
  return event
}

export function applyOverrides(rows) {
  const byId = new Map((Array.isArray(rows) ? rows : []).map((r) => [r.event_id, r]))
  EVENTS.forEach((event) => {
    const row = byId.get(event.id)
    if (row) applyOverride(event, row)
  })
  return EVENTS
}

/** Read the overrides and fold them in. Safe to call on every page load. */
export async function loadEventOverrides() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/event_overrides?select=*`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    })
    if (!res.ok) return []
    const rows = await res.json()
    applyOverrides(rows)
    return rows
  } catch {
    return []
  }
}

/* ── the table, which is the real list now ─────────────────────
   public.events holds every field of every track. The JSON above is the
   fallback for a page that cannot reach the database, so a visitor never
   sees an empty events page. */
function rupeesText(n) {
  return `\u20b9${Number(n || 0).toLocaleString('en-IN')}`
}

export function applyEventRow(event, row) {
  if (!event || !row) return event
  event.type = row.type || event.type
  event.num = row.num ?? event.num
  event.title = row.title || event.title
  event.domain = row.domain || event.domain
  if (row.description) event.shortDesc = row.description
  if (Array.isArray(row.rounds)) event.rounds = row.rounds
  if (row.team_label) event.teamSize = row.team_label
  if (row.team_min != null) event.teamConstraints = { ...(event.teamConstraints || {}), minMembers: Number(row.team_min) }
  if (row.team_max != null) event.teamConstraints = { ...(event.teamConstraints || {}), maxMembers: Number(row.team_max) }
  if (row.fee_amount != null && Number(row.fee_amount) > 0) {
    const amount = Number(row.fee_amount)
    event.feeStructure = { ...(event.feeStructure || {}), amount, displayFee: `${rupeesText(amount)} (per participant)` }
    event.fee = `${rupeesText(amount)} (per participant)`
  }
  if (row.prize) event.prizes = row.prize
  if (row.poc) event.poc = row.poc
  if (row.eligibility && typeof row.eligibility === 'object') {
    event.eligibility = { ...(event.eligibility || {}), ...row.eligibility }
  }
  if (row.event_date) event.scheduleMeta = { ...(event.scheduleMeta || {}), date: row.event_date }
  // The console's entry switch. A row written before the column existed has no
  // value, and that arena is open, so only an explicit false closes it.
  event.entryOpen = row.entry_open !== false
  event.__row = row
  return event
}

function blankEvent(row) {
  return {
    id: row.id,
    type: row.type || 'man',
    num: row.num || '',
    title: row.title || '',
    domain: row.domain || '',
    club: '',
    shortDesc: row.description || '',
    rounds: [],
    teamSize: row.team_label || '',
    prizes: row.prize || '',
    fee: '',
    participationType: 'individual',
    paymentModel: 'individual',
    feeStructure: {},
    teamConstraints: {},
    eligibility: {},
    scheduleMeta: {},
    entryOpen: true,
  }
}

/** Read the event table and make EVENTS match it, in place. */
export async function loadEvents() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/events?select=*&order=sort_order.asc`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    })
    if (!res.ok) return []
    const rows = await res.json()
    if (!Array.isArray(rows) || rows.length === 0) return []
    const live = rows.filter((row) => !row.archived)
    const byId = new Map(live.map((row) => [row.id, row]))

    // A track archived in the console leaves the site; one added joins it.
    for (let i = EVENTS.length - 1; i >= 0; i -= 1) {
      if (!byId.has(EVENTS[i].id)) EVENTS.splice(i, 1)
    }
    live.forEach((row) => {
      const found = EVENTS.find((event) => event.id === row.id)
      const event = found || blankEvent(row)
      applyEventRow(event, row)
      if (!found) EVENTS.push(event)
    })

    // The two event pages keep their own arrays, built from the same objects.
    // Prune and extend them here so an archived track leaves those pages too.
    const keep = (list) => {
      for (let i = list.length - 1; i >= 0; i -= 1) if (!byId.has(list[i].id)) list.splice(i, 1)
    }
    keep(MANAGEMENT_EVENTS)
    keep(CULTURAL_EVENTS)
    live.forEach((row) => {
      const list = row.type === 'cul' ? CULTURAL_EVENTS : MANAGEMENT_EVENTS
      if (row.id === 'hackathon-nexus') return
      if (!list.some((event) => event.id === row.id)) {
        const added = EVENTS.find((event) => event.id === row.id)
        if (added) list.push(added)
      }
    })
    EVENTS.sort((a, b) => {
      const ra = a.__row?.sort_order ?? 0
      const rb = b.__row?.sort_order ?? 0
      return ra - rb
    })
    return live
  } catch {
    return []
  }
}
