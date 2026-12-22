/**
 * The Christmas and New Year easter egg in the chat.
 *
 * A greeting is the only thing that triggers it, and the answer is scripted
 * here, in the function, so it costs no model call and cannot drift into an
 * invented fact. A question that merely mentions Christmas is not a greeting:
 * it goes on to the facts guard and the model exactly as before.
 *
 * It lives on the same window as the site's Christmas edition, checked here on
 * the server rather than trusted from the page, so on 1 January the greeting
 * goes back to the normal assistant even for a client holding an old bundle.
 */

export type Holiday = 'christmas' | 'newyear'

export type HolidayAnswer = { kind: Holiday; reply: string }

/** 22 December 2026, 00:00 IST, to 1 January 2027, 00:00 IST: the edition window. */
const WINDOW_START = Date.parse('2026-12-22T00:00:00+05:30')
const WINDOW_END = Date.parse('2027-01-01T00:00:00+05:30')

/** Ten characters wide: fits a 320px bubble in a monospace face without wrapping. */
const CHRISTMAS_TREE = [
  '      \u2605',
  '     / \\',
  '    / . \\',
  '   /_____\\',
  '    / . \\',
  '   /_____\\',
  '      |||',
].join('\n')

const NEW_YEAR = [
  '  \u2726   \u2726   \u2726',
  '    \u2726   \u2726',
  '  \u2726  2027 \u2726',
  '    \u2726   \u2726',
  '  \u2726   \u2726   \u2726',
].join('\n')

const CHRISTMAS_LINE = 'The tree is up. I am still on duty if you need a fee, a date or a rule.'
const NEW_YEAR_LINE = 'Happy new year. Same desk, same answers: ask me about YUKTI \u201927.'

const CHRISTMAS_GREETING =
  /\b(merry christmas|happy christmas|christmas|xmas|christmas wishes|christmas greetings|season'?s greetings|season greetings|festive greetings|happy holidays|happy holiday|holiday greetings)\b/i

const NEW_YEAR_GREETING =
  /\b(happy new year|new year|newyear|new year'?s|new years|pudhu varusham|puthu varusham|puthiya varusham|naya saal|naya varsh|nav varsh)\b/i

/** Words that may sit around a greeting without making it a question. */
const FILLERS = new Set([
  'a', 'all', 'and', 'advance', 'bot', 'bro', 'da', 'dear', 'everyone', 'for', 'friends', 'good',
  'greetings', 'have', 'hello', 'hi', 'hey', 'in', 'ma', 'machan', 'many', 'merry', 'na', 'of', 'on',
  'one', 'please', 'returns', 'sir', 'sumukha', 'team', 'the', 'this', 'times', 'to', 'us', 'very',
  'wish', 'wishes', 'wishing', 'you', 'your', 'yukti', 'anna', 'thala', 'vanakkam',
])

function leftoverWords(text: string, pattern: RegExp): string[] {
  const stripped = text.toLowerCase().replace(new RegExp(pattern.source, 'gi'), ' ')
  return stripped
    .replace(/[^a-z\u00c0-\u024f\s']/g, ' ')
    .split(/\s+/)
    .filter((word) => word.length > 0 && !/^\d+$/.test(word))
}

function isGreetingOnly(text: string, pattern: RegExp): boolean {
  const words = leftoverWords(text, pattern)
  if (!words.length) return true
  return words.every((word) => FILLERS.has(word))
}

function inWindow(now: number): boolean {
  return now >= WINDOW_START && now < WINDOW_END
}

/**
 * The scripted greeting, or null when the message is not a pure greeting or the
 * edition window has closed.
 */
export function holidayReply(text: string, now: number = Date.now()): HolidayAnswer | null {
  // Typographic apostrophes people actually type, and the ones phones insert.
  const message = String(text || '').trim().replace(/[\u2018\u2019\u02bc]/g, "'")
  if (!message || message.length > 120) return null
  if (!inWindow(now)) return null

  // New Year first: "happy new year" also contains "year", and the Christmas
  // pattern must not claim it.
  if (NEW_YEAR_GREETING.test(message) && isGreetingOnly(message, NEW_YEAR_GREETING)) {
    return { kind: 'newyear', reply: `${NEW_YEAR}\n${NEW_YEAR_LINE}` }
  }
  if (CHRISTMAS_GREETING.test(message) && isGreetingOnly(message, CHRISTMAS_GREETING)) {
    return { kind: 'christmas', reply: `${CHRISTMAS_TREE}\n${CHRISTMAS_LINE}` }
  }
  return null
}
