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
export const TEST_ACCOUNT_CODE = '11111111'
export const TEST_ACCOUNT_PASSWORD = 'vrTtrVMsxvE3ojVVC05DaMHpwjJ7u4Vsr0IwbTWv'

export function isTestAccount(email) {
  return String(email || '').trim().toLowerCase() === TEST_ACCOUNT_EMAIL
}
