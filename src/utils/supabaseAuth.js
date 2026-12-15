/**
 * YUKTI '27 — Supabase auth and admin reads over plain fetch.
 *
 * No SDK: the site talks to Supabase's REST and Auth endpoints directly, so the
 * bundle gains no dependency. Every call is scoped by row level security in the
 * database; nothing here can read a registration unless the signed-in account
 * has a row in public.roles.
 */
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
    }
    saveSession(next)
    return next
  } catch {
    return session
  }
}

/**
 * Mails a six-digit sign-in code. Our own function sends it, so the mail says
 * what we want it to say; Supabase's own magic link stays as the fallback when
 * the function is unreachable, because that path is known to work.
 */
export async function requestEmailCode(email) {
  const target = String(email || '').trim().toLowerCase()
  try {
    const res = await fetch(FUNCTIONS, {
      method: 'POST',
      headers: baseHeaders(),
      body: JSON.stringify({ action: 'send', email: target }),
    })
    if (res.ok) return { channel: 'code' }
    const body = await res.json().catch(() => ({}))
    if (body && body.error === 'wait') {
      const err = new Error('A code went out moments ago. Wait a minute, then ask for another.')
      err.code = 'over_email_send_rate_limit'
      throw err
    }
  } catch (err) {
    if (err && err.code === 'over_email_send_rate_limit') throw err
    /* fall through to the link */
  }
  const res = await fetch(`${AUTH}/otp?redirect_to=${encodeURIComponent(`${window.location.origin}/register`)}`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ email: target, create_user: true }),
  })
  if (!res.ok) throw await authError(res, 'Could not send the sign-in code')
  return { channel: 'link' }
}

/**
 * Exchanges the mailed code for a session. Our function mints it; if the
 * function cannot be reached, Supabase's own verify does the same job with the
 * code its mailer sent.
 */
export async function verifyEmailCode(email, code) {
  const target = String(email || '').trim().toLowerCase()
  const clean = String(code || '').replace(/\D/g, '')
  try {
    const res = await fetch(FUNCTIONS, {
      method: 'POST',
      headers: baseHeaders(),
      body: JSON.stringify({ action: 'verify', email: target, code: clean }),
    })
    if (res.ok) {
      const data = await res.json()
      const session = toSession(data, target)
      saveSession(session)
      return hydrateProfile(session)
    }
  } catch {
    /* fall through to Supabase's verify */
  }
  const res = await fetch(`${AUTH}/verify`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ type: 'email', email: target, token: clean }),
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    const err = new Error(body.msg || 'That code did not work')
    err.code = body.error_code || 'bad_code'
    throw err
  }
  const data = await res.json()
  const session = toSession(data, target)
  saveSession(session)
  return hydrateProfile(session)
}

/** Writes the name, phone and college a delegate gives on first sign-in. */
export async function updateProfile(session, { fullName, phone, college }) {
  const res = await fetch(`${AUTH}/user`, {
    method: 'PUT',
    headers: authHeaders(session.access_token),
    body: JSON.stringify({ data: { full_name: fullName || '', phone: phone || '', college: college || '' } }),
  })
  if (!res.ok) throw await authError(res, 'Could not save your details')
  const next = { ...session, fullName: fullName || '', phone: phone || '', college: college || '' }
  saveSession(next)
  return next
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

function jwtEmail(token) {
  try {
    const part = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(part)).email || ''
  } catch {
    return ''
  }
}

/**
 * The mail carries both a six-digit code and a one-click link. This reads the
 * session out of the link when someone taps it instead of typing the code.
 * Returns the session, or null when the URL has no sign-in tokens in it.
 */
export function readEmailLink() {
  if (typeof window === 'undefined') return null
  const hash = new URLSearchParams((window.location.hash || '').replace(/^#/, ''))
  const token = hash.get('access_token')
  const type = hash.get('type') || ''
  if (!token || !['magiclink', 'signup', 'invite', 'email_change'].includes(type)) return null
  const email = jwtEmail(token)
  const session = toSession(
    {
      access_token: token,
      refresh_token: hash.get('refresh_token') || '',
      expires_in: hash.get('expires_in'),
      user: { email, user_metadata: {} },
    },
    email,
  )
  saveSession(session)
  window.history.replaceState(null, '', window.location.pathname)
  return session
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
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,root_reg_id,payment_code,event_title,event_count,total_amount,payable_amount,status,created_at,team_name,participants&order=created_at.desc`,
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
  const redirectTo = `${window.location.origin}${adminConsolePath()}`
  const res = await fetch(`${AUTH}/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase() }),
  })
  if (!res.ok) throw await authError(res, 'Could not send the reset mail')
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
