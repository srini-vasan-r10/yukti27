/**
 * The committee's test delegate.
 *
 * test@test.com is the only address that accepts a fixed sign-in code, and it
 * exists for one thing: to prove a video upload works, any day, whatever the
 * payment state or the deadline. It has no docket, no console role, no money
 * view and no way to touch a real delegate's reference. The committee removes it
 * before the fest.
 *
 * The password below is what the fixed code trades for a session. It is public
 * by design (the code is public too), and it opens nothing but this account.
 */
export const TEST_ACCOUNT_EMAIL = 'test@test.com'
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
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: true,
  }).formatToParts(now)
  const hour = Number((parts.find((part) => part.type === 'hour') || {}).value) || 12
  const base = String(hour === 0 ? 12 : hour)
  return base.repeat(Math.ceil(8 / base.length)).slice(0, 8)
}
export const TEST_ACCOUNT_PASSWORD = 'mD3eZjwAgiLmLJHN1WTXrRpRoVlTMZBCTC5kuidB'

export function isTestAccount(email) {
  return String(email || '').trim().toLowerCase() === TEST_ACCOUNT_EMAIL
}
