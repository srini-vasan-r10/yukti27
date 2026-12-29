/**
 * The committee's test delegate.
 *
 * test@test.com is the only address that accepts a fixed sign-in code, and it
 * exists for one thing: to prove the delegate flow works, any day, whatever the
 * payment state or the deadline. Its login address stays test@test.com; when a
 * test docket should mail somewhere a person can read, put yukti@tsm.ac.in on the
 * docket, not on this account. It has no docket, no console role, no money
 * view and no way to touch a real delegate's reference. The committee removes it
 * before the fest.
 *
 * The password below is what the fixed code trades for a session. It is public
 * by design (the code is public too), and it opens nothing but this account.
 */
export const TEST_ACCOUNT_EMAIL = 'test@test.com'
export const TEST_ACCOUNT_PASSWORD = 'mD3eZjwAgiLmLJHN1WTXrRpRoVlTMZBCTC5kuidB'

export function isTestAccount(email) {
  return String(email || '').trim().toLowerCase() === TEST_ACCOUNT_EMAIL
}

/**
 * The committee's test account answers to a code built from the current hour,
 * in 12-hour form, repeated to eight digits (owner's rule, 29 Dec 2026):
 *
 *   7:05 PM -> 77777777      10:xx -> 10101010
 *   11:xx   -> 11111111      12:xx -> 12121212
 *   1:xx    -> 11111111
 *
 * It is worked out when the code is checked, not stored, so it rolls over on
 * the hour by itself. Real delegates are unaffected: their code is the one
 * mailed to them. The hour is IST, the fest's own clock, whatever the phone or
 * the build machine is set to.
 */
export function testAccountCode(now = new Date()) {
  const hour = istHour12(now)
  const base = String(hour)
  // xyxyxyxy: the tens digit and the units digit alternating, four times.
  return base.repeat(Math.ceil(8 / base.length)).slice(0, 8)
}

function istParts(now) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: 'numeric',
    hour12: true,
  }).formatToParts(now)
  const get = (type) => Number((parts.find((part) => part.type === type) || {}).value)
  const hour = get('hour')
  return { hour: hour === 0 ? 12 : hour, minute: get('minute') || 0 }
}

function istHour12(now) {
  return istParts(now).hour
}

/**
 * The codes the test account accepts right now.
 *
 * The hour is read when the check runs, so the code rolls over on the hour by
 * itself. A request typed at 11:59:59 that lands at 12:00:00 is still accepted:
 * during the first two minutes of a new hour the previous hour's code stays
 * valid. Test account only, so the grace costs nothing.
 */
export function testAccountCodes(now = new Date()) {
  const codes = new Set([testAccountCode(now)])
  const { minute } = istParts(now)
  if (minute < 2) codes.add(testAccountCode(new Date(now.getTime() - 60 * 60 * 1000)))
  return codes
}
