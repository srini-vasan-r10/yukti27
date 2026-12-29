/**
 * YUKTI '27 — one live session per volunteer login.
 *
 * A volunteer login is handed to one person, and only one desk may work at a
 * time. Signing in mints a session id on the login row; a second sign-in
 * replaces it, and the first device's next call is refused with a sentence that
 * says so. The check runs in the database (volunteer_session_ok), so a stale tab
 * cannot keep scanning just because it still holds a valid token.
 *
 * The shared Volunteer_N logins that predate this have no row in volunteer_logins
 * and no session; they keep working exactly as before, unchecked.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const KEY = 'yk27.volunteer.session'

export const SESSION_ENDED =
  'This volunteer login was used to sign in somewhere else, so this desk has stopped. Sign in again if you are taking the counter back.'

function read() {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function write(value) {
  try {
    if (value) localStorage.setItem(KEY, JSON.stringify(value))
    else localStorage.removeItem(KEY)
  } catch {
    /* private mode: the check then simply has nothing to verify */
  }
}

export const forgetVolunteerSession = () => write(null)

export const rememberedVolunteerSession = () => read()

async function rpc(name, body, token) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body || {}),
  })
  if (!res.ok) {
    let message = ''
    try {
      const parsed = await res.json()
      message = parsed.message || parsed.hint || ''
    } catch {
      message = ''
    }
    throw new Error(message || `Could not ${name.replace(/_/g, ' ')}.`)
  }
  return res.json()
}

/** The volunteer row behind this token, or null for the old shared logins. */
export async function myVolunteerLogin(token) {
  try {
    return await rpc('volunteer_my_login', {}, token)
  } catch {
    return null
  }
}

/**
 * Mint this device's session. Returns the volunteer's role, or null when the
 * login is one of the old shared ones.
 */
export async function startVolunteerDeskSession(token, username) {
  try {
    const out = await rpc('volunteer_start_session', { p_username: username }, token)
    if (out?.ok && out?.session) {
      write({ username: out.username || username, session: out.session, role: out.role || '' })
      return out
    }
    return null
  } catch {
    // Not a volunteer_login (the shared Volunteer_N accounts): nothing to mint.
    write(null)
    return null
  }
}

/**
 * Called before every desk call. Throws SESSION_ENDED when this device has been
 * replaced, and stays quiet for logins that have no session at all.
 */
export async function assertVolunteerSession(token) {
  const held = read()
  if (!held?.username || !held?.session) return true
  const ok = await rpc('volunteer_session_ok', { p_username: held.username, p_session: held.session }, token)
  if (ok === true) return true
  write(null)
  // The page listens for this and returns to the sign-in screen with the reason,
  // so the desk does not just go quiet on the volunteer.
  try {
    window.dispatchEvent(new CustomEvent('yk27:session-ended'))
  } catch {
    /* no window (tests): the throw below is still the stop */
  }
  throw new Error(SESSION_ENDED)
}
