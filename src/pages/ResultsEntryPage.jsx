import React, { useEffect, useMemo, useState } from 'react'
import { loadResults } from '../utils/resultsStore'
import { loadSession, ensureFreshSession } from '../utils/supabaseAuth'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'

/**
 * YUKTI '27 — posting results, for the committee.
 *
 * The one place a result is written. It writes public.event_results, which is
 * the table both results pages read, so a result posted here shows on the wall
 * screen and on a delegate's phone on the next load, with no deploy and no
 * developer. The row is written against the arena's id and the edition, so
 * posting the same arena twice updates it rather than duplicating it.
 *
 * Only a console account can write: the table's policy asks for
 * is_console_member(), so the gate on this page and the database agree.
 */

const EDITION = 29
const PLACES = [
  { position: 'winner', label: 'First' },
  { position: 'runner_up', label: 'Second' },
  { position: 'third', label: 'Third' },
]

const blank = () => ({ team_name: '', college: '', members: '' })

/** A posted place comes back from the store as {name, college, members}. */
const seed = (place) => ({
  team_name: place?.name || '',
  college: place?.college || '',
  members: place?.members || '',
})

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : ''
}

function Row({ event, places, token, onSaved }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => ({
    winner: seed(places.winner),
    runner_up: seed(places.runner_up),
    third: seed(places.third),
  }))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [announcing, setAnnouncing] = useState('')

  const set = (position, field, value) =>
    setDraft((current) => ({ ...current, [position]: { ...current[position], [field]: value } }))

  const save = async () => {
    setBusy(true)
    setNote('')
    try {
      const session = (await ensureFreshSession(loadSession())) || loadSession()
      // A place with no team name is a place with nothing posted: the college
      // and the members go with it, so a cleared place cannot leave a stale
      // college line behind.
      const body = PLACES.map(({ position }) => {
        const team = draft[position].team_name.trim()
        return {
          event_id: event.id,
          edition_number: EDITION,
          position,
          team_name: team,
          college: team ? draft[position].college.trim() : '',
          members: team ? draft[position].members.trim() : '',
          updated_by: session?.email || '',
          updated_at: new Date().toISOString(),
        }
      })
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/event_results?on_conflict=event_id,edition_number,position`,
        {
          method: 'POST',
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${session?.access_token || ''}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates,return=minimal',
          },
          body: JSON.stringify(body),
        },
      )
      if (!res.ok) {
        const text = await res.text()
        throw new Error(text.slice(0, 200) || `Save failed (${res.status})`)
      }
      setNote('Saved')
      onSaved?.()
    } catch (err) {
      setNote((err && err.message) || 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  // A special announcement: it does not touch the result, it just asks the deck
  // to take the wall for it. Only a place that is already saved can be called
  // out, because the deck shows what the committee has posted.
  const announce = async (position) => {
    const place = places[position]
    if (!place?.name) return
    setAnnouncing(position)
    setNote('')
    try {
      const session = (await ensureFreshSession(loadSession())) || loadSession()
      const res = await fetch(`${SUPABASE_URL}/rest/v1/result_announcements`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${session?.access_token || ''}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({
          edition_number: 29,
          event_id: event.id,
          event_title: event.title,
          position,
          team_name: place.name,
          college: place.college || '',
          created_by: session?.email || '',
        }),
      })
      setNote(res.ok ? `Queued: ${place.name} - it lands after the mark card` : 'Could not announce')
    } catch (err) {
      setNote('Could not announce')
    } finally {
      setTimeout(() => setAnnouncing(''), 5000)
    }
  }

  const posted = PLACES.some(({ position }) => places[position]?.name)

  return (
    <article className={`re-card${posted ? ' is-posted' : ''}`} id={event.id}>
      <button type="button" className="re-head" onClick={() => setOpen((v) => !v)}>
        <span className="re-title">
          {event.title}
          <span className="re-meta">
            {event.type === 'cul' ? 'Cultural' : event.type === 'hack' ? 'Hackathon' : 'Management'}
            {event.date ? ` · ${dayLabel(event.date)}` : ''}
            {posted ? ' · posted' : ' · awaited'}
          </span>
        </span>
        <span className="re-toggle">{open ? 'Close' : 'Edit'}</span>
      </button>

      {open && (
        <div className="re-body">
          {PLACES.map(({ position, label }) => (
            <div className="re-place" key={position}>
              <span className="re-place-label">{label}</span>
              <input
                className="re-input"
                placeholder="Team or winner name"
                value={draft[position].team_name}
                onChange={(e) => set(position, 'team_name', e.target.value)}
              />
              <input
                className="re-input"
                placeholder="College"
                value={draft[position].college}
                onChange={(e) => set(position, 'college', e.target.value)}
              />
              <input
                className="re-input"
                placeholder="Members (optional)"
                value={draft[position].members}
                onChange={(e) => set(position, 'members', e.target.value)}
              />
              <button
                type="button"
                className="re-announce"
                onClick={() => announce(position)}
                disabled={!places[position]?.name || announcing === position}
                title={
                  places[position]?.name
                    ? `Announce ${places[position].name} on the deck`
                    : 'Save this place first'
                }
              >
                {announcing === position ? 'Queued' : 'Announce'}
              </button>
            </div>
          ))}
          <div className="re-foot">
            <button type="button" className="re-save" onClick={save} disabled={busy || !token}>
              {busy ? 'Saving…' : 'Save this arena'}
            </button>
            {note && <span className="re-note">{note}</span>}
          </div>
        </div>
      )}
    </article>
  )
}

export default function ResultsEntryPage({ embedded = false }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tick, setTick] = useState(0)
  const token = loadSession()?.access_token || ''

  // The site header would sit on top of this page's own heading.
  useEffect(() => {
    document.body.classList.add('re-open')
    return () => document.body.classList.remove('re-open')
  }, [])

  useEffect(() => {
    let cancelled = false
    loadResults({ sample: false })
      .then((next) => {
        if (!cancelled) setData(next)
      })
      .catch(() => {
        if (!cancelled) setError('The arenas could not be read just now.')
      })
    return () => {
      cancelled = true
    }
  }, [tick])

  const events = useMemo(() => data?.events || [], [data])

  return (
    <div className={embedded ? 're-page re-page-embedded' : 're-page'}>
      {!embedded && (
        <header className="re-page-head">
          <span className="re-kicker">YUKTI ’27 · Results desk</span>
          <h1 className="re-page-title">Post a result</h1>
          <p className="re-page-sub">
            What you save here appears on the wall screen and on the delegate page on the next load.
            Leave a place empty and the page leaves it out.
          </p>
        </header>
      )}
      {error && <p className="re-note">{error}</p>}
      {!data && !error && <p className="re-note">Loading the arenas…</p>}
      <div className="re-list">
        {events.map((event) => (
          <Row
            key={event.id}
            event={event}
            places={{ winner: event.winner, runner_up: event.runnerUp, third: event.third }}
            token={token}
            onSaved={() => setTick((n) => n + 1)}
          />
        ))}
      </div>
    </div>
  )
}
