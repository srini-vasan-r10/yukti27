/**
 * Helper to determine required team size constraints from event dataset.
 *
 * The event's own teamConstraints (minMembers / maxMembers) are the truth: they
 * are what the committee prints on the poster and what the card shows. The
 * wording is only parsed as a fallback, for an event that carries no bounds yet.
 * Reading the wording alone got CINEVERSE wrong: "Team of 3" matched nothing and
 * fell through to a default of 1 to 4 members, so the form let a team of one or
 * four enter a competition that is exactly three.
 *
 * Handles formats like:
 * - "Solo (1 Member)" -> min: 1, max: 1
 * - "Individual or up to 3 members" -> min: 1, max: 3
 * - "Team of 3" -> min: 3, max: 3
 * - "Team of 2 to 3" -> min: 2, max: 3
 * - "Team of 5 to 10" -> min: 5, max: 10
 */
const rangeLabel = (min, max) => {
  if (min === 1 && max === 1) return 'Individual Contender (1 Participant)'
  if (min === max) return `${min} Members Required`
  if (min === 1) return `1 to ${max} Members Allowed`
  return `${min} to ${max} Members Required`
}

export const getTeamSizeRange = (event) => {
  if (!event) return { min: 1, max: 1, isTeam: false }

  const bounds = event.teamConstraints || {}
  const hasMin = Number.isFinite(Number(bounds.minMembers))
  const hasMax = Number.isFinite(Number(bounds.maxMembers))

  if (hasMin || hasMax) {
    const min = hasMin ? Math.max(1, Number(bounds.minMembers)) : 1
    const max = hasMax ? Math.max(min, Number(bounds.maxMembers)) : Math.max(min, 1)
    return {
      min,
      max,
      isTeam: max > 1,
      label: event.teamSize || rangeLabel(min, max),
    }
  }

  const str = `${event.teamSize || ''} ${event.format || ''}`.toLowerCase()

  // "Individual or up to 3 members": one person, or a squad of at most three.
  const upTo = str.match(/(?:up to|max(?:imum)?(?: of)?)\s*(\d+)/)
  if ((str.includes('individual') || str.includes('solo')) && upTo) {
    const max = parseInt(upTo[1], 10)
    if (max > 1) return { min: 1, max, isTeam: true, label: `1 to ${max} Members Allowed` }
  }

  if (str.includes('individual') || str.includes('solo')) {
    return { min: 1, max: 1, isTeam: false, label: 'Individual Contender (1 Participant)' }
  }

  // "Team of 2 to 3", "2 - 3", "5 to 8"
  const rangeMatch = str.match(/(\d+)\s*(?:-|–|to)\s*(\d+)/)
  if (rangeMatch) {
    const min = parseInt(rangeMatch[1], 10)
    const max = parseInt(rangeMatch[2], 10)
    return { min, max, isTeam: true, label: `${min} to ${max} Members Required` }
  }

  // "Team of 3" — one number after "of", or "3 members"
  const exactMatch = str.match(/(?:team of|of)\s*(\d+)/) || str.match(/(\d+)\s*(?:members?|players?|performers?)/)
  if (exactMatch) {
    const num = parseInt(exactMatch[1], 10)
    return { min: num, max: num, isTeam: num > 1, label: `${num} Members Required` }
  }

  return { min: 1, max: 4, isTeam: true, label: 'Team Entry' }
}
