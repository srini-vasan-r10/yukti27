/**
 * Facts-or-nothing guard for the YUKTI '27 assistant.
 *
 * Why this file exists: a small model was asked "abbreviation of YUKTI" and
 * answered "Youth Upliftment through Knowledge, Talent, and Innovation". YUKTI
 * is not an acronym; it is the Sanskrit word for strategy. The model filled a
 * gap in the facts with general knowledge, and general knowledge was wrong.
 *
 * So the questions where a model is most likely to invent - the name, the
 * founding, earlier editions, earlier themes, chief guests, rankings - are
 * answered here, from the facts, or declined here. The model never sees them.
 * And whatever the model does answer is checked once more before it leaves:
 * an invented expansion of the name is replaced with the true line.
 *
 * Every answer below is either in site-context.ts or a refusal. Nothing is
 * added from outside the site.
 */

export const NAME_ANSWER =
  'YUKTI is the Sanskrit word for strategy, written \u092F\u0941\u0915\u094D\u0924\u093F. It is the name of TSM Madurai\u2019s annual business school summit, and it is not an acronym, so it has no expansion.'

/** "abbreviation of YUKTI", "what does YUKTI stand for", "full form", "meaning". */
const NAME_WORD = /\b(abbreviat\w*|acronym|acronyms|full form|expansion|expand|stands? for|stand for|meaning|means?|short for)\b/i
const NAME_SUBJECT = /\byukti\b/i

/** Questions the facts do not cover. Each one gets a decline, never a guess. */
const UNCOVERED: { topic: string; test: RegExp }[] = [
  {
    topic: 'the number of past editions',
    test: /\bhow many editions\b|\bnumber of editions\b|\beditions (so far|to date|held|completed)\b|\btotal editions\b/i,
  },
  {
    topic: 'earlier themes',
    test: /\bthemes?\b[^?]{0,40}\b(past|previous|last year|earlier|before|20(1|2)\d)\b|\b(past|previous|last year'?s?|earlier) themes?\b/i,
  },
  {
    topic: 'the chief guests and speakers',
    test: /\b(chief guest|guest of honour|guest of honor|inaugurat\w*|who (came|spoke|attended|visited)|speaker|keynote)\b/i,
  },
  {
    topic: 'the founding',
    test: /\b(founder|founded|co-?founded|started by|began in|established by|who (started|began|created|invented) (it|yukti))\b/i,
  },
  {
    topic: 'the rankings',
    test: /\b(rank|ranked|ranking|rankings|award|awards|trophy cabinet|medals?)\b[^?]{0,30}\b(tsm|yukti|fest|college|school|b-?school)\b|\bhow (is|was) (tsm|the college|the school) ranked\b/i,
  },
  {
    topic: 'earlier editions',
    test: /\b(past|previous|earlier|last year'?s?|historically|history|first edition|inception|back in)\b/i,
  },
]

function decline(topic: string): string {
  return `I don't have that here. This page covers YUKTI \u201927 itself. For ${topic}, ask the committee: yukti@tsm.ac.in.`
}

/** The one grounded line about how many editions: the facts say 29th. */
const EDITIONS_ANSWER =
  'YUKTI \u201927 is the 29th edition. That is the only edition this site covers; for the earlier ones, ask the committee at yukti@tsm.ac.in.'

/**
 * Answer the question from the facts, or decline it, without a model.
 * Returns null when the question is not one of these.
 */
export function answerFromFacts(question: string): string | null {
  const q = String(question || '')

  if (NAME_SUBJECT.test(q) && NAME_WORD.test(q)) return NAME_ANSWER

  for (const rule of UNCOVERED) {
    if (!rule.test.test(q)) continue
    if (rule.topic === 'the number of past editions') return EDITIONS_ANSWER
    return decline(rule.topic)
  }

  return null
}

/** Ways a reply can claim an expansion of the name. */
const CLAIMED_EXPANSION = [
  /\byukti\b[^.!?\n]{0,70}\b(stands? for|is (?:an? )?(?:acronym|abbreviation)|expands? to|is short for|full form)\b/i,
  /\b(stands? for|full form of yukti is|yukti (?:stands|expands))\b[^.!?\n]{0,70}\b(stands? for|is)\b/i,
  /\byukti\b\s*(?:[-\u2013\u2014:]\s*|\()\s*(?:[A-Z][A-Za-z]+\s+){2,}/,
  /\byouth upliftment\b/i,
]

/**
 * The last check before a reply leaves the function: a reply that claims an
 * expansion of the name, when the true answer is that there is none, is
 * replaced by the true line.
 */
export function groundedReply(question: string, reply: string): string {
  const text = String(reply || '')
  if (/\bsanskrit\b/i.test(text)) return text
  if (CLAIMED_EXPANSION.some((re) => re.test(text))) return NAME_ANSWER
  return text
}
