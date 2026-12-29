import { fetchTakenTeamNames } from './supabaseAuth'

/**
 * Team Name SUGGESTIONS for YUKTI '27
 *
 * Nothing in this file is ever applied on its own. A delegate entering a team
 * arena must type their own team name; the only thing these lists feed is the
 * "Suggest" button beside the field, which fills a name the delegate can then
 * accept or change before submitting (his rule, 29 Dec 2026).
 *
 * Combines 100 executive/strategic power adjectives (Set 1) with 100 arena/conclave nouns (Set 2)
 * Yielding 10,000 distinct thematic team names.
 */

export const TEAM_NAME_PREFIXES = [
  "Apex", "Quantum", "Nexus", "Vanguard", "Stratos", "Synergy", "Alpha", "Hyperion", "Titan", "Zenith",
  "Aether", "Velocity", "Prism", "Sovereign", "Omni", "Solaris", "Vertex", "Imperium", "Kinetic", "Orion",
  "Vector", "Catalyst", "Pinnacle", "Cyber", "Echelon", "Maverick", "Radiant", "Eclipse", "Matrix", "Phoenix",
  "Aura", "Ironclad", "Axiom", "Starlight", "Obsidian", "Sentinel", "Horizon", "Ascendant", "Pulsar", "Frontier",
  "Nova", "Genesis", "Spectra", "Echo", "Valiant", "Cosmos", "Infinity", "Stratum", "Ignite", "Enigma",
  "Cipher", "Optima", "Paragon", "Helix", "Cobalt", "Platinum", "Vortex", "Titanium", "Crimson", "Aegis",
  "Meridian", "Zenon", "Prodigy", "Dynamo", "Astral", "Summit", "Prime", "Synapse", "Flux", "Core",
  "Sterling", "Olympus", "Vivid", "Noble", "Empirical", "Strategic", "Polaris", "Tectonic", "Monarch", "Resolute",
  "Foresight", "Celestial", "Infinite", "Stellar", "Tactical", "Exemplar", "Beacon", "Crest", "Algorithmic", "Elevate",
  "Dominion", "Imperial", "Venture", "Prestige", "Pioneer", "Lumina", "Paramount", "Equinox", "Archon", "Veritas"
];

export const TEAM_NAME_SUFFIXES = [
  "Syndicate", "Mavericks", "Titans", "Dynasty", "Consultants", "Strategists", "Vanguard", "Ventures", "Brigade", "Alliance",
  "Imperium", "Knights", "Architects", "Cohort", "Collective", "Consortium", "Pioneers", "Captains", "Squadron", "Enclave",
  "Oracles", "Forces", "Warriors", "Pinnacle", "Innovators", "Legends", "Executives", "Matrix", "Frontier", "Guild",
  "Crusaders", "Alchemists", "Navigators", "Catalysts", "Sentinels", "Champions", "Scholars", "Conclave", "Legion", "Pathfinders",
  "Division", "Commanders", "Thinkers", "Challengers", "Council", "Apex", "Disruptors", "Fellowship", "Network", "Regime",
  "Tacticians", "Visionaries", "Analysts", "Founders", "Masters", "Guildsmen", "Explorers", "Pacesetters", "Contenders", "Jury",
  "Operators", "Leaders", "Minds", "Creators", "Engineers", "Directors", "Agents", "Builders", "Guardians", "Vigilantes",
  "Arbiters", "Marshals", "Custodians", "Tribunal", "Artisans", "Diplomats", "Ambassadors", "Prodigies", "Scholars", "Strategos",
  "Dominators", "Innovators", "Gladiators", "Achievers", "Voyagers", "Strategists", "Chieftains", "Barons", "Pacesetters", "Centurions",
  "Vanguardians", "Advisors", "Sovereigns", "Synergists", "Logicians", "Illuminati", "Navigators", "Pioneers", "Titans", "Squad"
];

/**
 * Generates a memorable, unique 2-word team name from Set 1 and Set 2.
 */
export const generateRandomTeamName = () => {
  const prefix = TEAM_NAME_PREFIXES[Math.floor(Math.random() * TEAM_NAME_PREFIXES.length)];
  const suffix = TEAM_NAME_SUFFIXES[Math.floor(Math.random() * TEAM_NAME_SUFFIXES.length)];
  return `${prefix} ${suffix}`;
};

/** Names this browser has already offered, so the same one is never shown twice. */
const offeredThisSession = new Set()

/** The taken set, fetched once per page, so picking a name costs no round trips. */
let takenCache = null
let takenAt = 0
const TAKEN_TTL_MS = 60 * 1000

async function takenSet(alsoTaken) {
  if (!takenCache || Date.now() - takenAt > TAKEN_TTL_MS) {
    takenCache = await fetchTakenTeamNames()
    takenAt = Date.now()
  }
  const merged = new Set(alsoTaken || [])
  if (takenCache) takenCache.forEach((n) => merged.add(n))
  return merged
}

/**
 * A suggestion nobody else is using.
 *
 * The whole taken set arrives in one query, so the draws below are local and
 * the save never waits on the network per candidate. If that query cannot be
 * reached the generated name is taken as-is: a duplicate is refused by the
 * database's own team-name trigger with a message the delegate can act on,
 * which is a far better outcome than a button that appears to hang.
 */
export async function suggestUniqueTeamName(alsoTaken = new Set()) {
  const taken = await takenSet(alsoTaken)
  for (let i = 0; i < 40; i += 1) {
    const name = generateRandomTeamName()
    if (offeredThisSession.has(name) || taken.has(name.toLowerCase())) continue
    offeredThisSession.add(name)
    return name
  }
  // The pool is 10,000 names, so this is only reachable once most of it is used.
  const fallback = `${generateRandomTeamName()} ${Math.floor(Math.random() * 900) + 100}`
  offeredThisSession.add(fallback)
  return fallback
}
