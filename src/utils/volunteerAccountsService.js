/**
 * Volunteer logins the committee hands to the desk.
 *
 * The super admin creates one: a username, a password he chooses, and one of
 * four roles. The password stays readable to him (and only to him) so he can
 * pass it on again, which is why it is stored as typed rather than hashed; see
 * supabase/migrations/20261254_volunteer_logins.sql for that trade.
 *
 * Each login is also a real Supabase auth account, username@volunteers.yuktitsm.com,
 * so the desk keeps its session, role checks and row level security. Signing in
 * mints a session id on the row, and a second sign-in replaces it: the older
 * token stops being accepted on its next call.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const REST = `${SUPABASE_URL}/rest/v1`

const headers = (token) => ({
  apikey: SUPABASE_ANON_KEY,
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
})

async function rpc(name, body, token) {
  const res = await fetch(`${REST}/rpc/${name}`, {
    method: 'POST',
    headers: headers(token),
    body: JSON.stringify(body || {}),
  })
  if (!res.ok) {
    const detail = await res.text()
    let message = ''
    try {
      const parsed = JSON.parse(detail)
      message = parsed.message || parsed.hint || ''
    } catch {
      message = ''
    }
    throw new Error(message || `Could not ${name.replace(/_/g, ' ')}.`)
  }
  return res.json()
}

export const VOLUNTEER_ROLES = [
  { id: 'gate', label: 'Gate entry' },
  { id: 'food', label: 'Food token' },
  { id: 'arena', label: 'Arena' },
  { id: 'spot', label: 'Spot registration' },
]

export const roleLabel = (id) => (VOLUNTEER_ROLES.find((r) => r.id === id) || {}).label || id || ''

export const volunteerEmail = (username) =>
  `${String(username || '').trim().toLowerCase()}@volunteers.yuktitsm.com`

/** Every login, with the passwords only when the caller is the super admin. */
export const listVolunteerLogins = (token) => rpc('volunteer_logins_list', {}, token)

export const createVolunteerLogin = (token, { username, password, role }) =>
  rpc('create_volunteer_login', { p_username: username, p_password: password, p_role: role }, token)

export const setVolunteerRole = (token, username, role) =>
  rpc('set_volunteer_role', { p_username: username, p_role: role }, token)

export const setVolunteerPassword = (token, username, password) =>
  rpc('set_volunteer_password', { p_username: username, p_password: password }, token)

/** Called once the volunteer is signed in: the id their desk must send back. */
export const startVolunteerSession = (token, username) =>
  rpc('volunteer_start_session', { p_username: username }, token)

/** Does this token still hold the only live session for that login? */
export const volunteerSessionOk = (token, username, session) =>
  rpc('volunteer_session_ok', { p_username: username, p_session: session }, token)
