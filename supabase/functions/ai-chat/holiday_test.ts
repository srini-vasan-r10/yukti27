/**
 * Tests for the Christmas / New Year greeting in the chat.
 *
 * Run: npm run test:holiday
 * The rule that must not break: a greeting is the only trigger. A question
 * that merely mentions Christmas still goes to the facts guard and the model.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { holidayReply } from './holiday.ts'

const IN_WINDOW = Date.parse('2026-12-25T10:00:00+05:30')
const AFTER_WINDOW = Date.parse('2027-01-02T10:00:00+05:30')

test('merry christmas gets the tree', () => {
  const answer = holidayReply('merry christmas', IN_WINDOW)
  assert.ok(answer)
  assert.equal(answer!.kind, 'christmas')
  assert.match(answer!.reply, /\u2605/)
  assert.match(answer!.reply, /still on duty/i)
})

test('the obvious spellings all work', () => {
  for (const text of [
    'Merry Christmas!',
    'happy christmas',
    'christmas',
    'xmas',
    'season\u2019s greetings',
    'happy holidays',
    'merry christmas da',
    'wish you a merry christmas',
    'Merry Xmas Sumukha',
  ]) {
    const answer = holidayReply(text, IN_WINDOW)
    assert.ok(answer, text)
    assert.equal(answer!.kind, 'christmas', text)
  }
})

test('the new year gets its own reply, not the tree', () => {
  const answer = holidayReply('happy new year', IN_WINDOW)
  assert.ok(answer)
  assert.equal(answer!.kind, 'newyear')
  assert.match(answer!.reply, /2027/)
  assert.doesNotMatch(answer!.reply, /\u2605/)
  for (const text of ['Happy New Year!', 'new year wishes', 'pudhu varusham', 'naya saal']) {
    assert.equal(holidayReply(text, IN_WINDOW)?.kind, 'newyear', text)
  }
})

test('the two replies are different', () => {
  const xmas = holidayReply('merry christmas', IN_WINDOW)!
  const ny = holidayReply('happy new year', IN_WINDOW)!
  assert.notEqual(xmas.reply, ny.reply)
})

test('the art never wraps: every line fits a 320px bubble', () => {
  for (const text of ['merry christmas', 'happy new year']) {
    const answer = holidayReply(text, IN_WINDOW)!
    const lines = answer.reply.split('\n').slice(0, -1) // the art, not the line under it
    for (const line of lines) {
      assert.ok(line.length <= 24, `line too wide (${line.length}): ${JSON.stringify(line)}`)
    }
  }
})

test('a question that mentions christmas is not a greeting', () => {
  for (const text of [
    'merry christmas, what is the entry fee for Fintorum',
    'is the fest open on christmas day',
    'do you have a christmas offer on the management fee',
    'what time does the hackathon start on christmas',
    'happy new year, how do I register',
    'is there a new year discount',
  ]) {
    assert.equal(holidayReply(text, IN_WINDOW), null, text)
  }
})

test('nothing happens outside the edition window', () => {
  assert.equal(holidayReply('merry christmas', AFTER_WINDOW), null)
  assert.equal(holidayReply('happy new year', AFTER_WINDOW), null)
  assert.equal(holidayReply('merry christmas', Date.parse('2026-12-01T10:00:00+05:30')), null)
})

test('ordinary questions are untouched', () => {
  for (const text of ['what is the entry fee for Fintorum', 'who founded YUKTI', 'abbreviation of YUKTI']) {
    assert.equal(holidayReply(text, IN_WINDOW), null, text)
  }
})
