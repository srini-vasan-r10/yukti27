/**
 * YUKTI '27 — the registration catalogue and the fee arithmetic.
 *
 * The registration section offers every arena the fest prints: all 12
 * management events (the hackathon included, it is a management track)
 * and all 10 cultural events. src/utils/confluenceData.js keeps its own
 * split for the event pages, where the hackathon has its own section.
 */
import { EVENTS as eventsDataset } from './eventsStore'
import { getTeamSizeRange } from './teamSizeHelper'

export const MANAGEMENT_REGISTRATION_EVENTS = eventsDataset.filter((ev) => ev.type === 'man')
export const CULTURAL_REGISTRATION_EVENTS = eventsDataset.filter((ev) => ev.type === 'cul')
export const REGISTRATION_EVENTS = [...MANAGEMENT_REGISTRATION_EVENTS, ...CULTURAL_REGISTRATION_EVENTS]

/**
 * Which arenas are for sale right now.
 *
 * Every arena is open unless the console has closed its entry. The switch is
 * the "Entry open / Entry closed" toggle on the console's events tab, stored as
 * public.events.entry_open and read here off the event row. A closed arena
 * stays listed and explained, but it cannot be ticked, never becomes a docket
 * line, and so can never be paid for - by Razorpay, by UPI, or by a hand
 * written docket. It is closed, not hidden.
 */
export const HACKATHON_EVENT_ID = 'hackathon-nexus'
export const isBookable = (event) => Boolean(event) && event.entryOpen !== false

const byId = new Map(REGISTRATION_EVENTS.map((ev) => [ev.id, ev]))

export const eventById = (id) => byId.get(id) || null

/** { min, max, isTeam } for one arena, from its printed team size. */
export const teamRange = (event) => getTeamSizeRange(event)

/** The printed fee for one unit of the event, in whole rupees. */
export const eventFee = (event) => {
  const fromStructure = Number(event?.feeStructure?.amount)
  if (Number.isFinite(fromStructure) && fromStructure > 0) return fromStructure
  const parsed = Number.parseFloat(String(event?.fee || '').replace(/[^0-9.]/g, ''))
  return Number.isFinite(parsed) ? parsed : 0
}

/** Cultural events charge every participant; management events charge the team once. */
export const chargesPerParticipant = (event) => event?.feeStructure?.chargedPer === 'individual'

/**
 * How many fee units a docket line covers. A solo event is always one
 * person. A team event that charges per participant covers the whole
 * registered roster; a team event that charges per team covers one unit.
 */
export const lineQuantity = (event, rosterSize) => {
  const size = Math.max(1, Number(rosterSize) || 1)
  if (event?.participationType === 'team' && chargesPerParticipant(event)) return size
  return 1
}

export const lineTotal = (event, rosterSize) => eventFee(event) * lineQuantity(event, rosterSize)

export const docketTotal = (events, rosterSize) =>
  events.reduce((sum, event) => sum + lineTotal(event, rosterSize), 0)

export const formatRupees = (amount) => `\u20b9${Number(amount || 0).toLocaleString('en-IN')}`

/** "₹300 × 5 participants" or "₹800 per team". */
export const feeBreakdown = (event, rosterSize) => {
  const quantity = lineQuantity(event, rosterSize)
  if (event?.participationType === 'team' && chargesPerParticipant(event)) {
    return `${formatRupees(eventFee(event))} \u00d7 ${quantity} ${quantity === 1 ? 'participant' : 'participants'}`
  }
  if (event?.participationType === 'team') return `${formatRupees(eventFee(event))} per team`
  return `${formatRupees(eventFee(event))} per participant`
}
