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

async function failMessage(res, fallback) {
  let detail = ''
  try {
    const body = await res.json()
    detail = body.error_description || body.msg || body.message || body.error || ''
  } catch {
    detail = ''
  }
  return detail || `${fallback} (HTTP ${res.status})`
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

const toSession = (data, fallbackEmail) => ({
  access_token: data.access_token,
  refresh_token: data.refresh_token,
  expires_at: Date.now() + (Number(data.expires_in) || 3600) * 1000,
  email: (data.user && data.user.email) || fallbackEmail || '',
})

/* ── auth ────────────────────────────────────────────────────── */

export async function signIn(email, password) {
  const res = await fetch(`${AUTH}/token?grant_type=password`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase(), password }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Sign-in failed'))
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

/** Returns a session with a usable token, refreshing it when it is close to expiry. */
export async function signUp({ email, password, fullName, phone, college }) {
  const res = await fetch(`${AUTH}/signup`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({
      email: String(email || '').trim().toLowerCase(),
      password,
      data: { full_name: fullName || '', phone: phone || '', college: college || '' },
    }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not create the account'))
  const data = await res.json()
  // A project with email confirmation on returns the user but no token yet.
  if (!data.access_token) return null
  const session = toSession(data, email)
  saveSession(session)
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
    `${SUPABASE_URL}/rest/v1/registrations?select=reg_id,event_title,event_count,total_amount,payable_amount,status,created_at,team_name,participants&order=created_at.desc`,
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
      `${SUPABASE_URL}/rest/v1/registration_items?select=reg_id,event_id,event_title,fee_amount,quantity&reg_id=in.(${list})`,
      { headers },
    )
    if (res2.ok) {
      const data = await res2.json()
      if (Array.isArray(data)) items = data
    }
  }
  return rows.map((row) => ({ ...row, items: items.filter((i) => i.reg_id === row.reg_id) }))
}

export async function requestPasswordReset(email) {
  const redirectTo = `${window.location.origin}${adminConsolePath()}`
  const res = await fetch(`${AUTH}/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: 'POST',
    headers: baseHeaders(),
    body: JSON.stringify({ email: String(email || '').trim().toLowerCase() }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not send the reset mail'))
}

export async function setNewPassword(accessToken, password) {
  const res = await fetch(`${AUTH}/user`, {
    method: 'PUT',
    headers: authHeaders(accessToken),
    body: JSON.stringify({ password }),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not change the password'))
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
  if (!res.ok) throw new Error(await failMessage(res, 'Could not read your console role'))
  const rows = await res.json()
  return Array.isArray(rows) && rows.length ? rows[0] : null
}

export async function fetchRegistrations(accessToken) {
  // The console reads the view, not the table: it hides the money columns from
  // anyone who is not the treasurer, the joint treasurer or the super admin.
  const res = await fetch(`${REST}/console_dockets?select=*&order=created_at.desc&limit=1000`, {
    headers: authHeaders(accessToken),
  })
  if (!res.ok) throw new Error(await failMessage(res, 'Could not load registrations'))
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
    `${REST}/registration_items?select=reg_id,event_id,event_title,fee_amount,quantity,team_members&reg_id=in.(${filter})`,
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
