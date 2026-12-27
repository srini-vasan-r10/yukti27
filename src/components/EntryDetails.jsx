import React, { useEffect, useMemo, useState } from 'react'
import ConsoleSponsors from './ConsoleSponsors'
import { loadResults } from '../utils/resultsStore'
import { saveScheduleRow } from '../utils/scheduleStore'

/**
 * YUKTI — the fest details, as data.
 *
 * Two things live here, both of which used to need a commit: the day, time and
 * venue printed beside every arena on the winners deck and on the delegate
 * results page, and the partners strip on the home page.
 *
 * A saved row wins over public/results.json field by field, so moving one arena
 * to another room is one save. The file stays as the fallback for an arena
 * nobody has touched, which is why an untouched arena still shows its schedule.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const card = {
  background: 'rgba(255,255,255,0.04)',
  border: '1px solid rgba(197,155,60,0.22)',
  borderRadius: '14px',
  padding: '14px',
  marginBottom: '12px',
}
const label = {
  display: 'block',
  fontSize: '0.68rem',
  letterSpacing: '0.12em',
  color: DIM,
  textTransform: 'uppercase',
  marginBottom: '4px',
}
const field = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: '9px',
  border: '1px solid rgba(197,155,60,0.28)',
  background: 'rgba(255,255,255,0.05)',
  color: '#f4eefb',
  fontSize: '0.88rem',
  fontFamily: 'inherit',
  boxSizing: 'border-box',
}
const button = {
  padding: '8px 14px',
  borderRadius: '9px',
  border: '1px solid rgba(245,215,127,0.6)',
  background: 'rgba(197,155,60,0.18)',
  color: GOLD,
  fontWeight: 700,
  cursor: 'pointer',
}
const ghost = {
  padding: '6px 12px',
  borderRadius: '8px',
  border: '1px solid rgba(197,155,60,0.35)',
  background: 'transparent',
  color: GOLD,
  cursor: 'pointer',
  fontSize: '0.82rem',
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const dayLabel = (iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : ''
}

const draftOf = (event) => ({
  day: String(event.date || '').slice(0, 10),
  time: String(event.time || ''),
  venue: String(event.venue || ''),
})

const changed = (draft, base) =>
  Boolean(draft && base) &&
  (draft.day !== base.day || draft.time !== base.time || draft.venue !== base.venue)

export default function EntryDetails({ session }) {
  const [events, setEvents] = useState([])
  const [drafts, setDrafts] = useState({})
  const [saved, setSaved] = useState({})
  const [busy, setBusy] = useState('')
  const [notes, setNotes] = useState({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    loadResults({ sample: false })
      .then((data) => {
        if (cancelled) return
        const list = data?.events || []
        setEvents(list)
        setDrafts(Object.fromEntries(list.map((event) => [event.id, draftOf(event)])))
        setSaved(Object.fromEntries(list.map((event) => [event.id, draftOf(event)])))
        // A note appears when a save happens, not before.
        setNotes({})
      })
      .catch(() => {
        if (!cancelled) setError('The arenas could not be read just now.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const dirtyIds = useMemo(
    () => events.filter((event) => changed(drafts[event.id], saved[event.id])).map((event) => event.id),
    [events, drafts, saved],
  )

  const setField = (id, key, value) =>
    setDrafts((current) => ({ ...current, [id]: { ...current[id], [key]: value } }))

  const saveOne = async (id) => {
    setBusy(id)
    setError('')
    try {
      await saveScheduleRow(session, { eventId: id, ...drafts[id] })
      setSaved((current) => ({ ...current, [id]: { ...drafts[id] } }))
      setNotes((current) => ({ ...current, [id]: 'Saved' }))
    } catch (err) {
      setNotes((current) => ({ ...current, [id]: (err && err.message) || 'Could not save' }))
      setError((err && err.message) || 'Could not save that row.')
    } finally {
      setBusy('')
    }
  }

  const saveAll = async () => {
    if (dirtyIds.length === 0) return
    setBusy('all')
    setError('')
    const failed = []
    for (const id of dirtyIds) {
      try {
        await saveScheduleRow(session, { eventId: id, ...drafts[id] })
        setSaved((current) => ({ ...current, [id]: { ...drafts[id] } }))
        setNotes((current) => ({ ...current, [id]: 'Saved' }))
      } catch (err) {
        failed.push(id)
        setNotes((current) => ({ ...current, [id]: (err && err.message) || 'Could not save' }))
      }
    }
    if (failed.length > 0) setError(`${failed.length} row${failed.length === 1 ? '' : 's'} did not save. Try again.`)
    setBusy('')
  }

  return (
    <div>
      <section>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '12px' }}>
          <div style={{ flex: '1 1 260px' }}>
            <h2 style={{ fontSize: '1.05rem', margin: 0 }}>Day, time and venue</h2>
            <p style={{ color: DIM, fontSize: '0.84rem', margin: '4px 0 0' }}>
              What the winners deck and the results page print beside each arena. A venue you leave
              empty reads &ldquo;Venue awaited&rdquo; on the deck.
            </p>
          </div>
          <button
            type="button"
            style={button}
            onClick={saveAll}
            disabled={busy !== '' || dirtyIds.length === 0}
          >
            {busy === 'all' ? 'Saving…' : `Save all${dirtyIds.length ? ` (${dirtyIds.length})` : ''}`}
          </button>
        </div>

        {error && <p style={{ color: '#ff9d9d', fontSize: '0.86rem', marginBottom: '10px' }}>{error}</p>}
        {loading && <p style={{ color: DIM }}>Reading the arenas…</p>}

        {events.map((event) => {
          const draft = drafts[event.id] || draftOf(event)
          const isDirty = changed(draft, saved[event.id])
          return (
            <div
              key={event.id}
              data-arena={event.id}
              style={{ ...card, borderColor: isDirty ? 'rgba(245,215,127,0.5)' : undefined }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                  <div style={{ color: GOLD, fontWeight: 700 }}>{event.title}</div>
                  <div style={{ color: DIM, fontSize: '0.8rem', marginTop: '2px' }}>
                    {event.type === 'cul' ? 'Cultural' : event.type === 'hack' ? 'Hackathon' : 'Management'}
                    {draft.day ? ` · ${dayLabel(draft.day)}` : ''}
                    {notes[event.id] ? ` · ${notes[event.id]}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  style={ghost}
                  disabled={busy !== '' || !isDirty}
                  onClick={() => saveOne(event.id)}
                >
                  {busy === event.id ? 'Saving…' : isDirty ? 'Save' : 'No change'}
                </button>
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '10px',
                  marginTop: '10px',
                }}
              >
                <label style={label}>
                  Day
                  <input
                    style={field}
                    type="date"
                    value={draft.day}
                    onChange={(e) => setField(event.id, 'day', e.target.value)}
                  />
                </label>
                <label style={label}>
                  Time
                  <input
                    style={field}
                    placeholder="09:00 AM IST"
                    value={draft.time}
                    onChange={(e) => setField(event.id, 'time', e.target.value)}
                  />
                </label>
                <label style={label}>
                  Venue
                  <input
                    style={field}
                    placeholder="Main Auditorium"
                    value={draft.venue}
                    onChange={(e) => setField(event.id, 'venue', e.target.value)}
                  />
                </label>
              </div>
            </div>
          )
        })}
      </section>

      <section style={{ marginTop: '26px' }}>
        <h2 style={{ fontSize: '1.05rem', margin: '0 0 12px' }}>Partners</h2>
        <ConsoleSponsors session={session} />
      </section>
    </div>
  )
}
