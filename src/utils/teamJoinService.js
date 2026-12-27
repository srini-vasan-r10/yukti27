import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

/** The token is random and belongs to the docket and arena, never to a person. */
export async function createTeamInvite(session, regId, eventId) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/create_team_invite`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${(session && session.access_token) || SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_reg_id: regId, p_event_id: eventId }),
  })
  if (!res.ok) throw new Error('Could not make a team link right now.')
  const token = await res.json()
  return typeof token === 'string' ? token : null
}

/** What the member sees before typing anything: the arena and who is already in. */
export async function fetchInvite(token) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/team_invite_info`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token }),
  })
  if (!res.ok) return null
  return res.json()
}

export async function submitJoin(token, { name, phone, college }) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/join_team`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token, p_name: name, p_phone: phone, p_college: college }),
  })
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.message || 'Could not add you to the team.')
  return body
}

export const inviteUrl = (token) => `${window.location.origin}/join/${token}`
