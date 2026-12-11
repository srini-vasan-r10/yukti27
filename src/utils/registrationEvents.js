/**
 * YUKTI '27 — the registration catalogue and the fee arithmetic.
 *
 * The registration section offers every arena the fest prints: all 12
 * management events (the hackathon included, it is a management track)
 * and all 10 cultural events. src/utils/confluenceData.js keeps its own
 * split for the event pages, where the hackathon has its own section.
 */
import eventsDataset from '../../public/events.json'
import { getTeamSizeRange } from './teamSizeHelper'

export const MANAGEMENT_REGISTRATION_EVENTS = eventsDataset.filter((ev) => ev.type === 'man')
export const CULTURAL_REGISTRATION_EVENTS = eventsDataset.filter((ev) => ev.type === 'cul')
export const REGISTRATION_EVENTS = [...MANAGEMENT_REGISTRATION_EVENTS, ...CULTURAL_REGISTRATION_EVENTS]

const byId = new Map(REGISTRATION_EVENTS.map((ev) => [ev.id, ev]))

export const eventById = (id) => byId.get(id) || null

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
  if (quantity > 1) return `${formatRupees(eventFee(event))} \u00d7 ${quantity} participants`
  if (event?.participationType === 'team') return `${formatRupees(eventFee(event))} per team`
  return `${formatRupees(eventFee(event))} per participant`
}

/**
 * One roster has to satisfy every team event in the docket at once, so the
 * allowed size is the highest minimum and the lowest maximum of the team
 * events selected. Solo events do not constrain the roster.
 */
export const rosterRule = (events) => {
  const teamEvents = events.filter((event) => getTeamSizeRange(event).isTeam)
  if (!teamEvents.length) return null
  const ranges = teamEvents.map((event) => ({ event, ...getTeamSizeRange(event) }))
  const min = Math.max(...ranges.map((r) => r.min || 1))
  const max = Math.min(...ranges.map((r) => r.max || 99))
  return {
    min,
    max,
    events: ranges,
    // e.g. an exact team of 2 plus an exact team of 3 cannot share a roster
    conflicts: min > max,
  }
}
