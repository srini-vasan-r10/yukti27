/**
 * YUKTI '27 — events as the site shows them.
 *
 * The static dataset is the baseline. The events team edits fees, team sizes,
 * prize money and POC contacts from the console, and those edits live in the
 * database; this module folds them into the same objects the whole site already
 * imports, so a change shows up on the next page load without a deploy.
 */
import base from '../../public/events.json'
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
