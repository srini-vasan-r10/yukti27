import { teamNameTaken } from './supabaseAuth'

/**
 * Team Name Generator for YUKTI '27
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

/**
 * A suggestion nobody else is using. The pool is large but not unique by itself,
 * so each draw is checked against the dockets already in the database and
 * against the names this session has offered. When the draws keep landing on
 * taken names, a numbered variant is returned rather than a duplicate.
 */
export async function suggestUniqueTeamName(alsoTaken = new Set()) {
  for (let i = 0; i < 24; i += 1) {
    const name = generateRandomTeamName()
    if (offeredThisSession.has(name) || alsoTaken.has(name)) continue
    // eslint-disable-next-line no-await-in-loop
    const taken = await teamNameTaken(name)
    if (taken) continue
    offeredThisSession.add(name)
    return name
  }
  const fallback = `${generateRandomTeamName()} ${Math.floor(Math.random() * 900) + 100}`
  offeredThisSession.add(fallback)
  return fallback
}
