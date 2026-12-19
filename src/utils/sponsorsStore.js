/**
 * YUKTI — sponsors, with their logos.
 *
 * Rows in public.sponsors point at files in the public site-assets bucket.
 * The home page reads this module; the shipped array stays as the fallback so
 * a project with an empty table still shows its partners.
 */
import { SPONSORS_DATA } from './confluenceData'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

export const SPONSORS = SPONSORS_DATA

export async function loadSponsors() {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sponsors?select=*&archived=eq.false&order=sort_order.asc`,
      { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
    )
    if (!res.ok) return []
    const rows = await res.json()
    if (!Array.isArray(rows) || rows.length === 0) return []
    const next = rows.map((row) => ({
      id: row.id,
      name: row.name,
      type: row.partner_type || '',
      logoImg: row.logo_url || '',
      color: row.tint || '#F5D77F',
      bg: 'rgba(255,255,255,0.06)',
    }))
    // Replace in place: the home page holds this same array.
    SPONSORS.splice(0, SPONSORS.length, ...next)
    return next
  } catch {
    return []
  }
}

/** Upload a logo or the share image and return its public URL. */
export async function uploadAsset(file, path, token) {
  const clean = path.replace(/[^a-zA-Z0-9._/-]/g, '-')
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/site-assets/${clean}`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
      'Content-Type': file.type || 'application/octet-stream',
      'x-upsert': 'true',
    },
    body: file,
  })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      detail = body.message || body.error || ''
    } catch {
      detail = ''
    }
    throw new Error(detail || `Upload failed (HTTP ${res.status})`)
  }
  return `${SUPABASE_URL}/storage/v1/object/public/site-assets/${clean}`
}
