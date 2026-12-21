/**
 * YUKTI '27 — values the site reads at runtime.
 *
 * The console path lives in the database (public.site_config) instead of the
 * bundle, so moving the console is one UPDATE and survives every deploy. The
 * browser asks for it once on load through get_config(), which hands back a
 * single named value and nothing else, then keeps it for the session.
 */
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

const CACHE_KEY = 'yk27.admin_console_path'

export function cachedAdminConsolePath() {
  try {
    // localStorage first: a returning browser then routes to the console before
    // its first paint instead of waiting for the database answer.
    const value = localStorage.getItem(CACHE_KEY) || sessionStorage.getItem(CACHE_KEY)
    return value && value.startsWith('/') ? value : null
  } catch {
    return null
  }
}

export async function loadAdminConsolePath() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_config`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ config_key: 'admin_console_path' }),
    })
    if (res.ok) {
      const value = await res.json()
      if (typeof value === 'string' && value.startsWith('/')) {
        try {
          localStorage.setItem(CACHE_KEY, value)
          sessionStorage.setItem(CACHE_KEY, value)
        } catch {
          /* private mode: the value still works for this page */
        }
        return value
      }
    }
  } catch {
    /* offline or blocked: fall through to the session copy */
  }
  return cachedAdminConsolePath()
}

/** Where a console link should send someone: the known path, else where they are. */
export function adminConsolePath() {
  return cachedAdminConsolePath() || window.location.pathname
}

const VOLUNTEER_CACHE = 'yk27.volunteer_path'

export function cachedVolunteerPath() {
  try {
    const value = localStorage.getItem(VOLUNTEER_CACHE) || sessionStorage.getItem(VOLUNTEER_CACHE)
    return value && value.startsWith('/') ? value : null
  } catch {
    return null
  }
}

export async function loadVolunteerPath() {
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_config`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ config_key: 'volunteer_path' }),
    })
    if (res.ok) {
      const value = await res.json()
      if (typeof value === 'string' && value.startsWith('/')) {
        try {
          localStorage.setItem(VOLUNTEER_CACHE, value)
          sessionStorage.setItem(VOLUNTEER_CACHE, value)
        } catch {
          /* private mode: the value still works for this page */
        }
        return value
      }
    }
  } catch {
    /* offline or blocked: fall through to the session copy */
  }
  return cachedVolunteerPath()
}
