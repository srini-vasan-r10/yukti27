/**
 * YUKTI '27 — Supabase auth and admin reads over plain fetch.
 *
 * No SDK: the site talks to Supabase's REST and Auth endpoints directly, so the
 * bundle gains no dependency. Every call is scoped by row level security in the
 * database; nothing here can read a registration unless the signed-in account
 * has a row in public.roles.
 */
import { isTestAccount, testAccountCodes, TEST_ACCOUNT_EMAIL, TEST_ACCOUNT_PASSWORD } from './testAccount'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'
import { adminConsolePath } from './siteConfig'

const AUTH = `${SUPABASE_URL}/auth/v1`
const REST = `${SUPABASE_URL}/rest/v1`
const SESSION_KEY = 'yukti_console_session'

const baseHeaders = () => ({
  apikey: SUPABASE_ANON_KEY,
  'Content-Type': 'application/json',
})

const authHeaders = (token) => ({
  ...baseHeaders(),
  Authorization: `Bearer ${token}`,
})

/**
 * An error the screens can act on. It carries the sentence Supabase sent and
 * its error code, so a screen can tell "that password is wrong" apart from
 * "that address was never confirmed" instead of showing one message for both.
 */
async function authError(res, fallback) {
  let detail = ''
  let code = ''
  try {
    const body = await res.json()
    detail = body.error_description || body.msg || body.message || body.error || ''
    code = body.error_code || body.code || ''
  } catch {
    detail = ''
  }
  const error = new Error(detail || `${fallback} (HTTP ${res.status})`)
  error.code = String(code || '')
  error.status = res.status
  return error
}

/* ── session storage ─────────────────────────────────────────── */

export function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && parsed.access_token ? parsed : null
  } catch {
    return null
  }
}

function saveSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  } catch {
    /* private mode: the session simply lasts this page view */
  }
}

function clearStoredSession() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    /* nothing to clear */
  }
}

const meta = (user) => (user && user.user_metadata) || {}

const toSession = (data, fallbackEmail) => ({
  access_token: data.access_token,
  refresh_token: data.refresh_token,
  expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  email: (data.user && data.user.email) || fallbackEmail || '',
  fullName: meta(data.user).full_name || '',
  phone: meta(data.user).phone || '',
  college: meta(data.user).college || '',
})

const FUNCTIONS = `${SUPABASE_URL}/functions/v1/signin-code`
const CONSOLE_RESET = `${SUPABASE_URL}/functions/v1/console-reset`

/**
 * The name, phone and college saved on the account. The code function answers
 * with tokens only, so a session built from it used to arrive with no profile:
 * the page then asked a returning delegate for their details all over again.
 * This reads them back off the account.
 */
export async function hydrateProfile(session) {
  if (!session || !session.access_token) return session
  try {
    const res = await fetch(`${AUTH}/user`, { headers: authHeaders(session.access_token) })
    if (!res.ok) return session
    const user = await res.json()
    const profile = meta(user)
    const next = {
      ...session,
      fullName: profile.full_name || session.fullName || '',
      phone: profile.phone || session.phone || '',
      college: profile.college || session.college || '',
      contactConsent: profile.marketing_consent === true,
      contactConsentAt: profile.marketing_consent_at || null,
    }
    saveSession(next)
    return next
  } catch {
    return session
  }
}

/**
 * Mails an eight-digit sign-in code. Supabase Auth sends it: the mail template
 * carries {{ .Token }}, so the delegate types the code rather than clicking a
 * link. A failure is reported as a failure - we never quietly send a different
 * kind of mail, because the page would then promise a code that never came.
 */
export async function requestEmailCode(email) {
  const target = String(email || '').trim().toLowerCase()
  const redirectTo = encodeURIComponent(`${window.location.origin}/register`)
  let res
  try {
    res = await fetch(`${AUTH}/otp?redirect_to=${redirectTo}`, {
      method: 'POST',
      headers: baseHeaders(),
      body: JSON.stringify({ email: target, create_user: true }),
    })
  } catch {
    throw new Error('Could not reach the mail service. Check your connection and try again.')
  }
  if (res.ok) return { channel: 'code' }
  const body = await res.json().catch(() => ({}))
  const code = (body && (body.error_code || body.code)) || ''
  if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
    const err = new Error('A code went out moments ago. Wait a minute, then ask for another.')
    err.code = 'over_email_send_rate_limit'
    throw err
  }
  throw new Error('Could not send the code. Try again in a moment.')
}

/**
 * Exchanges the mailed eight-digit code for a session.
 */
export async function verifyEmailCode(email, code) {
  const target = String(email || '').trim().toLowerCase()
  const clean = String(code || '').replace(/\D/g, '')
  // The test delegate's fixed code. Only that address, only that code; every
  // other address still has to produce the code we mailed it.
  if (isTestAccount(target) && testAccountCodes().has(clean)) {
    return signIn(TEST_ACCOUNT_EMAIL, TEST_ACCOUNT_PASSWORD)
  }
  const res = await fetch(`${AUTH}/verify`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ type: 'email', email: target, token: clean }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const err = new Error(body.msg || body.message || 'That code did not work')
    err.code = body.error_code || 'bad_code'
    throw err
  }
  const data = await res.json()
  const session = toSession(data, target)
  saveSession(session)
  return hydrateProfile(session)
}

export async function updateProfile(session, { fullName, phone, college, contactConsent = false }) {
  // Contact consent is optional and never blocks the save: the account is
  // written either way, and the timestamp only exists when he ticked the box.
  const givenAt = contactConsent ? new Date().toISOString() : null
  const res = await fetch(`${AUTH}/user`, {
    method: 'PUT',
    headers: authHeaders(session.access_token),
    body: JSON.stringify({
      data: {
        full_name: fullName || '',
        phone: phone || '',
        college: college || '',
        marketing_consent: !!contactConsent,
        marketing_consent_at: givenAt,
      },
    }),
  })
  if (!res.ok) throw await authError(res, 'Could not save your details')
  const next = {
    ...session,
    fullName: fullName || '',
    phone: phone || '',
    college: college || '',
    contactConsent: !!contactConsent,
    contactConsentAt: givenAt,
  }
  saveSession(next)
  return next
}

/**
 * Copies the account's contact consent onto the dockets that carry its email,
 * so the console CSV can show who opted in. Best effort on purpose: the signup
 * has already succeeded by the time this runs, so a failure here never blocks
 * account creation.
 */
export async function saveContactConsent(session, contactConsent) {
  const email = String((session && session.email) || '').trim().toLowerCase()
  if (!email) return false
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/set_contact_consent`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${(session && session.access_token) || SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_email: email, p_consent: !!contactConsent }),
    })
    return res.ok
  } catch {
    return false
  }
}

/* ── auth ────────────────────────────────────────────────────── */

export async function signIn(email, password) {
  const res = await fetch(`${AUTH}/token?grant_type=password`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase(), password }),
  })
  if (!res.ok) throw await authError(res, 'Sign-in failed')
  const data = await res.json()
  const session = toSession(data, email)
  saveSession(session)
  return session
}

async function refreshSession(session) {
  if (!session || !session.refresh_token) return null
  const res = await fetch(`${AUTH}/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  })
  if (!res.ok) return null
  const data = await res.json()
  const next = toSession(data, session.email)
  saveSession(next)
  return next
}

export async function ensureFreshSession(session) {
  if (!session) return null
  if (Number(session.expires_at || 0) - 60000 > Date.now()) return session
  return refreshSession(session)
}

export async function signOut(session) {
  try {
    if (session && session.access_token) {
      await fetch(`${AUTH}/logout`, { method: 'POST', headers: authHeaders(session.access_token) })
    }
  } catch {
    /* the local session is cleared either way */
  }
  clearStoredSession()
}

/**
 * The docket this signed-in delegate booked earlier, in this or any session.
 * Row level security on the two tables decides what comes back: the JWT's own
 * email only, so this call can never reach anyone else's registration.
 */
export async function fetchMyDocket(session) {
  if (!session || !session.access_token) return []
  const headers = authHeaders(session.access_token)
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,root_reg_id,payment_code,event_title,event_count,total_amount,payable_amount,status,created_at,team_name,participants,email&order=created_at.desc`,
    { headers },
  )
  if (!res.ok) return []
  const rows = await res.json()
  if (!Array.isArray(rows) || rows.length === 0) return []
  const ids = rows.map((r) => r.reg_id).filter(Boolean)
  let items = []
  if (ids.length) {
    const list = ids.map((id) => `"${String(id).replace(/"/g, '')}"`).join(',')
    const res2 = await fetch(
      `${SUPABASE_URL}/rest/v1/registration_items?select=reg_id,event_id,event_title,fee_amount,quantity,team_members&reg_id=in.(${list})`,
      { headers },
    )
    if (res2.ok) {
      const data = await res2.json()
      if (Array.isArray(data)) items = data
    }
  }
  return rows.map((row) => ({ ...row, items: items.filter((i) => i.reg_id === row.reg_id) }))
}

/** Marks the caller's own unverified docket cancelled. */
export async function cancelDocket(regId, session) {
  if (!session || !session.access_token) throw new Error('Sign in again to cancel this docket.')
  const res = await fetch(`${REST}/rpc/cancel_pending_docket`, {
    method: 'POST',
    headers: authHeaders(session.access_token),
    body: JSON.stringify({ p_reg_id: regId }),
  })
  if (!res.ok) throw await authError(res, 'Could not cancel this docket')
  return res.json()
}

/**
 * Every team name already in use, in one round trip.
 *
 * The generator used to ask about one candidate at a time; on a slow link that
 * was tens of seconds before a blank-name save could finish. One call, then the
 * picking happens locally.
 */
export async function fetchTakenTeamNames() {
  try {
    const res = await fetch(`${REST}/rpc/taken_team_names`, {
      method: 'POST',
      headers: baseHeaders(),
      body: JSON.stringify({}),
    })
    if (!res.ok) return null
    const rows = await res.json()
    const list = Array.isArray(rows) ? rows : []
    return new Set(list.map((n) => String(n || '').trim().toLowerCase()).filter(Boolean))
  } catch {
    return null
  }
}

/**
 * Renames the team on one of the delegate's own dockets. The server checks that
 * the caller's email owns the docket and that the name is still inside the
 * window (23:59 the night before the team's first event day); its refusal
 * sentence is what the delegate sees.
 */
export async function setTeamName(session, regId, name) {
  if (!session || !session.access_token) throw new Error('Sign in first.')
  const res = await fetch(`${REST}/rpc/set_team_name`, {
    method: 'POST',
    headers: authHeaders(session.access_token),
    body: JSON.stringify({ p_reg_id: regId, p_name: name }),
  })
  if (!res.ok) throw await authError(res, 'Could not change the team name.')
  return res.json()
}

/** Whether another docket already carries this team name. */
export async function teamNameTaken(name) {
  const clean = String(name || '').trim()
  if (!clean) return false
  try {
    const res = await fetch(`${REST}/rpc/team_name_taken`, {
      method: 'POST',
      headers: baseHeaders(),
      body: JSON.stringify({ p_name: clean }),
    })
    if (!res.ok) return false
    return (await res.json()) === true
  } catch {
    return false
  }
}

export async function requestPasswordReset(email) {
  // Our own function makes the recovery link and mails it from
  // noreply@yuktitsm.com. Supabase's built-in mailer is rate limited and lands
  // in spam exactly when someone is standing at the desk.
  const redirectTo = `${window.location.origin}${adminConsolePath()}`
  const res = await fetch(CONSOLE_RESET, {
    method: 'POST',
    headers: { ...baseHeaders(), Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase(), redirectTo }),
  })
  if (!res.ok) throw await authError(res, 'Could not send the reset mail')
  const body = await res.json().catch(() => ({}))
  if (body && body.ok === false) throw new Error(body.error || 'Could not send the reset mail')
  return body
}

export async function setNewPassword(accessToken, password) {
  const res = await fetch(`${AUTH}/user`, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ password }),
  })
  if (!res.ok) throw await authError(res, 'Could not change the password')
}

/** Reads the access token Supabase puts in the URL after a reset mail link. */
export function readRecoveryToken() {
  if (typeof window === 'undefined' || !window.location.hash) return null
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  if (params.get('type') !== 'recovery') return null
  return params.get('access_token')
}

export function clearRecoveryHash() {
  if (typeof window !== 'undefined' && window.location.hash) {
    window.history.replaceState(null, '', window.location.pathname)
  }
}

/* ── data ────────────────────────────────────────────────────── */

export async function fetchMyRole(accessToken) {
  const res = await fetch(`${REST}/roles?select=email,display_name,role,is_active&limit=1`, {
    headers: authHeaders(accessToken),
  })
  if (!res.ok) throw await authError(res, 'Could not read your console role')
  const rows = await res.json()
  return Array.isArray(rows) && rows.length ? rows[0] : null
}

export async function fetchRegistrations(accessToken) {
  // The console reads the view, not the table: it hides the money columns from
  // anyone who is not the treasurer, the joint treasurer or the super admin.
  const res = await fetch(`${REST}/console_dockets?select=*&order=created_at.desc&limit=1000`, {
    headers: authHeaders(accessToken),
  })
  if (!res.ok) throw await authError(res, 'Could not load registrations')
  const rows = await res.json()
  return Array.isArray(rows) ? rows : []
}

/**
 * Line items of the given dockets, grouped by reg_id. A docket without rows
 * (one written before the multi-event flow) comes back missing, and the
 * console falls back to the docket's own event_title.
 */
export async function fetchRegistrationItems(accessToken, regIds) {
  const ids = (Array.isArray(regIds) ? regIds : [])
    .map((id) => String(id || '').replace(/[^A-Za-z0-9_-]/g, ''))
    .filter(Boolean)
  if (!ids.length) return {}
  const filter = ids.map((id) => `"${id}"`).join(',')
  const res = await fetch(
    `${REST}/console_items?select=reg_id,event_id,event_title,fee_amount,quantity,team_members&reg_id=in.(${filter})`,
    { headers: authHeaders(accessToken) },
  )
  if (!res.ok) return {}
  const rows = await res.json()
  const grouped = {}
  ;(Array.isArray(rows) ? rows : []).forEach((row) => {
    if (!grouped[row.reg_id]) grouped[row.reg_id] = []
    grouped[row.reg_id].push(row)
  })
  return grouped
}

export async function fetchRoles(accessToken) {
  const res = await fetch(`${REST}/roles?select=email,display_name,role,is_active,created_at&order=role`, {
    headers: authHeaders(accessToken),
  })
  if (!res.ok) return []
  const rows = await res.json()
  return Array.isArray(rows) ? rows : []
}
