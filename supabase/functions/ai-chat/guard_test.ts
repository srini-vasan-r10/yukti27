/**
 * Regression tests for the facts-or-nothing guard.
 *
 * Run: node --experimental-strip-types --test supabase/functions/ai-chat/guard_test.ts
 *
 * The case that started this: "abbreviation of YUKTI" was answered with an
 * invented expansion. It must now answer with the Sanskrit meaning, and no
 * question the facts do not cover may produce an answer at all.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { answerFromFacts, groundedReply, NAME_ANSWER } from './guard.ts'

const INVENTED = [
  /youth upliftment/i,
  /stands? for/i,
  /expands? to/i,
  /is an? acronym/i,
  /full form/i,
]

function assertNoInvention(text: string) {
  for (const re of INVENTED) {
    assert.ok(!re.test(text), `invented an expansion: ${JSON.stringify(text)}`)
  }
}

test('abbreviation of YUKTI answers with the Sanskrit meaning', () => {
  const answer = answerFromFacts('abbreviation of YUKTI')
  assert.ok(answer, 'expected an answer, got null')
  assert.match(answer!, /Sanskrit word for strategy/i)
  assert.match(answer!, /not an acronym/i)
  assertNoInvention(answer!)
})

test('the other ways of asking the same thing get the same answer', () => {
  for (const q of [
    'what does YUKTI stand for',
    'what is the full form of YUKTI?',
    'YUKTI acronym',
    'what is the meaning of YUKTI',
    'YUKTI meaning',
  ]) {
    const answer = answerFromFacts(q)
    assert.ok(answer, `expected an answer for ${JSON.stringify(q)}`)
    assert.match(answer!, /Sanskrit word for strategy/i, q)
    assertNoInvention(answer!)
  }
})

test('out-of-data questions decline and point to the committee', () => {
  const cases = [
    'who founded YUKTI',
    'who started YUKTI',
    'what were the past themes',
    'who was the chief guest last year',
    'tell me about the previous editions',
    'how is TSM ranked',
  ]
  for (const q of cases) {
    const answer = answerFromFacts(q)
    assert.ok(answer, `expected a decline for ${JSON.stringify(q)}`)
    assert.match(answer!, /don't have that here/i, q)
    assert.match(answer!, /yukti@tsm\.ac\.in/, q)
    assertNoInvention(answer!)
  }
})

test('how many editions answers only with the grounded 29th edition', () => {
  const answer = answerFromFacts('how many editions has YUKTI held')
  assert.ok(answer)
  assert.match(answer!, /29th edition/)
  assert.match(answer!, /yukti@tsm\.ac\.in/)
  assert.doesNotMatch(answer!, /28|30th|27th|2019|2020|2021|2022|2023|2024|2025/)
})

test('real fest questions are not intercepted', () => {
  for (const q of [
    'what is the theme of YUKTI 27',
    'what is the entry fee for Fintorum',
    'when is the hackathon',
    'who is the president of YUKTI',
    'how do I register',
    'what is the prize pool',
    'how many events are there',
    'what is the team size for Bizz-Quiz',
    'is the hackathon open to management students',
  ]) {
    assert.equal(answerFromFacts(q), null, `should reach the model: ${JSON.stringify(q)}`)
  }
})

test('a reply that invents an expansion is replaced by the true line', () => {
  const invented = [
    'YUKTI stands for Youth Upliftment through Knowledge, Talent, and Innovation.',
    'YUKTI is an acronym for Youth Upliftment Through Knowledge and Innovation.',
    'The full form of YUKTI is Youth Upliftment Through Knowledge and Innovation.',
    'YUKTI \u2014 Youth Upliftment Through Knowledge and Innovation',
  ]
  for (const reply of invented) {
    const out = groundedReply('abbreviation of YUKTI', reply)
    assert.equal(out, NAME_ANSWER, reply)
    assertNoInvention(out)
  }
})

test('an honest reply is left alone', () => {
  const honest = 'YUKTI is the Sanskrit word for strategy.'
  assert.equal(groundedReply('abbreviation of YUKTI', honest), honest)
  const fee = 'The management fee per participant is \u20b9350.'
  assert.equal(groundedReply('what is the fee', fee), fee)
})

test('Tamil and Hindi questions are covered too', () => {
  // Out of data: decline, never invent.
  for (const q of [
    'YUKTI யாரால் தொடங்கப்பட்டது?',
    'YUKTI की स्थापना किसने की?',
    'पिछले साल के विजेता',
    'கடந்த ஆண்டு',
  ]) {
    const answer = answerFromFacts(q)
    assert.ok(answer, `expected a decline for ${q}`)
    assert.match(answer!, /don't have that here/i, q)
    assert.match(answer!, /yukti@tsm\.ac\.in/, q)
  }
})

test('the meaning question is answered in the language it was asked in', () => {
  const ta = answerFromFacts('YUKTI என்றால் என்ன?')
  assert.ok(ta)
  assert.match(ta!, /युक्ति/) // the Devanagari name is in the answer
  assert.match(ta!, /மூலோபாயம்/) // "strategy" in Tamil

  const hi = answerFromFacts('YUKTI का मतलब क्या है?')
  assert.ok(hi)
  assert.match(hi!, /युक्ति/)
  assert.match(hi!, /रणनीति/) // "strategy" in Hindi
})

test('multilingual real questions still reach the model', () => {
  for (const q of [
    'FINTORUM की एंट्री फीस कितनी है?',
    'இவேண்ட் தேதிகள் என்ன?',
    'இவேண்ட் की तारीखें क्या हैं?',
  ]) {
    assert.equal(answerFromFacts(q), null, q)
  }
})
