import React, { useEffect, useMemo, useState } from 'react'
import { fetchRegistrations, fetchRegistrationItems } from '../utils/supabaseAuth'
import { sendVideoUploadMail } from '../utils/videoMailService'
import {
  VIDEO_EVENTS,
  VIDEO_DEADLINE_LABEL,
  formatBytes,
  formatWhen,
  fetchVideoSubmissions,
  driveLinkFor,
} from '../utils/videoUploadService'

/**
 * The committee's view of the round-1 videos.
 *
 * One line per team that entered Meltyrag or Riff Rumbles, sorted so the teams
 * still to send theirs sit on top. "Waiting" means the payment is verified and
 * the video has not arrived; "Not approved yet" means the payment is still in
 * the queue, which is why the delegate cannot upload.
 *
 * The Drive link is here, and only here. A delegate never sees one.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const card = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '16px', marginBottom: '14px' }
const button = { padding: '7px 14px', borderRadius: '9px', border: '1px solid rgba(245,215,127,0.6)', background: 'rgba(197,155,60,0.18)', color: GOLD, fontWeight: 700, cursor: 'pointer', fontSize: '0.82rem' }
const ghost = { padding: '7px 14px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.35)', background: 'transparent', color: GOLD, cursor: 'pointer', fontSize: '0.82rem' }
const headCell = { textAlign: 'left', padding: '8px 10px', color: DIM, fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', borderBottom: '1px solid rgba(197,155,60,0.2)', whiteSpace: 'nowrap' }
const cell = { padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '0.84rem', verticalAlign: 'top' }
const pill = (text, tone) => (
  <span
    style={{
      display: 'inline-block',
      padding: '2px 8px',
      borderRadius: '999px',
      fontSize: '0.66rem',
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      border: '1px solid',
      borderColor: tone === 'done' ? 'rgba(120,220,150,0.5)' : tone === 'wait' ? 'rgba(245,215,127,0.6)' : 'rgba(160,150,175,0.4)',
      color: tone === 'done' ? '#9be3a8' : tone === 'wait' ? GOLD : '#a99fba',
    }}
  >
    {text}
  </span>
)

export default function ConsoleVideoUploads({ session }) {
  const [rows, setRows] = useState([])
  const [subs, setSubs] = useState([])
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [eventId, setEventId] = useState('meltyrag')
  const [query, setQuery] = useState('')
  const [mailing, setMailing] = useState('')
  const [note, setNote] = useState('')

  const token = session?.access_token

  const load = async () => {
    if (!token) return
    setBusy(true)
    setError('')
    try {
      const [dockets, uploads] = await Promise.all([
        fetchRegistrations(token),
        fetchVideoSubmissions(token),
      ])
      const items = await fetchRegistrationItems(token, dockets.map((d) => d.reg_id))
      const lines = []
      dockets.forEach((docket) => {
        const list = items[docket.reg_id] || []
        const ids = new Set(list.map((item) => item.event_id))
        Object.keys(VIDEO_EVENTS).forEach((id) => {
          if (!ids.has(id)) return
          lines.push({ docket, event_id: id, items: list })
        })
      })
      setRows(lines)
      setSubs(uploads)
    } catch (err) {
      setError(err.message || 'Could not load the video list.')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token])

  const mailLink = async (line) => {
    setMailing(`${line.docket.reg_id}-${line.event_id}`)
    setNote('')
    try {
      const result = await sendVideoUploadMail({ row: line.docket, items: line.items, token })
      setNote(
        result.sent
          ? `Upload link sent to ${result.to}.`
          : `Could not send the link (${result.reason || 'unknown'}).`
      )
    } catch (err) {
      setNote(err.message || 'Could not send the link.')
    } finally {
      setMailing('')
    }
  }

  const submissionFor = (regId, id) =>
    subs.find((s) => s.reg_id === regId && s.event_id === id) || null

  const isVerified = (docket) => String(docket.status || '') === 'Payment Verified & Confirmed'

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows
      .filter((row) => row.event_id === eventId)
      .filter((row) => {
        if (!needle) return true
        return [row.docket.reg_id, row.docket.team_name, row.docket.lead_name, row.docket.email]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(needle))
      })
      .sort((a, b) => {
        const sa = submissionFor(a.docket.reg_id, a.event_id)
        const sb = submissionFor(b.docket.reg_id, b.event_id)
        const rank = (x, y) => (x && y ? 0 : x ? -1 : y ? 1 : 0)
        const byRank = rank(sa, sb)
        if (byRank !== 0) return byRank
        return String(a.docket.reg_id).localeCompare(String(b.docket.reg_id))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, subs, eventId, query])

  const totals = useMemo(() => {
    const entered = rows.filter((r) => r.event_id === eventId)
    const uploaded = entered.filter((r) => submissionFor(r.docket.reg_id, r.event_id)).length
    const ready = entered.filter((r) => isVerified(r.docket) && !submissionFor(r.docket.reg_id, r.event_id)).length
    const waitingPayment = entered.filter((r) => !isVerified(r.docket)).length
    const bytes = subs.filter((s) => s.event_id === eventId).reduce((sum, s) => sum + Number(s.size_bytes || 0), 0)
    return { entered: entered.length, uploaded, ready, waitingPayment, bytes }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, subs, eventId])

  return (
    <div>
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '14px' }}>
        {Object.values(VIDEO_EVENTS).map((event) => (
          <button
            key={event.id}
            type="button"
            style={eventId === event.id ? button : ghost}
            onClick={() => setEventId(event.id)}
          >
            {event.title}
          </button>
        ))}
        <button type="button" style={ghost} onClick={load} disabled={busy}>
          {busy ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      {error && <p style={{ color: '#ff9b9b', fontSize: '0.86rem' }}>{error}</p>}
      {note && <p style={{ color: '#9be3a8', fontSize: '0.82rem' }}>{note}</p>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: '10px', marginBottom: '14px' }}>
        {[
          { label: 'Entered', value: totals.entered },
          { label: 'Video received', value: totals.uploaded, tone: 'done' },
          { label: 'Waiting on the team', value: totals.ready, tone: 'wait' },
          { label: 'Payment not approved', value: totals.waitingPayment },
          { label: 'Space used', value: formatBytes(totals.bytes) },
        ].map((item) => (
          <div key={item.label} style={{ ...card, marginBottom: 0, padding: '12px 14px' }}>
            <div style={{ color: DIM, fontSize: '0.66rem', letterSpacing: '0.1em', textTransform: 'uppercase' }}>{item.label}</div>
            <div style={{ color: item.tone === 'done' ? '#9be3a8' : item.tone === 'wait' ? GOLD : '#f4eefb', fontSize: '1.25rem', marginTop: '4px' }}>{item.value}</div>
          </div>
        ))}
      </div>

      <div style={{ marginBottom: '12px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search team, name or reference"
          style={{ flex: '1 1 260px', padding: '9px 12px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.3)', background: 'rgba(255,255,255,0.05)', color: '#f4eefb', fontSize: '0.88rem' }}
        />
        <span style={{ color: '#8d81a0', fontSize: '0.74rem' }}>Uploads close {VIDEO_DEADLINE_LABEL}</span>
      </div>

      <div style={{ overflowX: 'auto', ...card }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '760px' }}>
          <thead>
            <tr>
              <th style={headCell}>Reference</th>
              <th style={headCell}>Team</th>
              <th style={headCell}>Lead</th>
              <th style={headCell}>Payment</th>
              <th style={headCell}>Video</th>
              <th style={headCell}>Size</th>
              <th style={headCell}>Received</th>
              <th style={headCell}>File</th>
              <th style={headCell}>Mail</th>
            </tr>
          </thead>
          <tbody>
            {visible.map(({ docket, event_id, items }) => {
              const sub = submissionFor(docket.reg_id, event_id)
              const verified = isVerified(docket)
              return (
                <tr key={`${docket.reg_id}-${event_id}`}>
                  <td style={{ ...cell, fontFamily: "'JetBrains Mono',monospace", color: GOLD, fontSize: '0.76rem' }}>{docket.reg_id}</td>
                  <td style={cell}>{docket.team_name || '—'}</td>
                  <td style={cell}>{docket.lead_name || '—'}</td>
                  <td style={cell}>{verified ? pill('Approved', 'done') : pill(docket.status || 'Pending', 'lock')}</td>
                  <td style={cell}>{sub ? pill('Received', 'done') : verified ? pill('Waiting', 'wait') : pill('Not open', 'lock')}</td>
                  <td style={cell}>{sub ? formatBytes(sub.size_bytes) : '—'}</td>
                  <td style={cell}>{sub ? formatWhen(sub.uploaded_at) : '—'}</td>
                  <td style={cell}>
                    {sub ? (
                      <a
                        href={driveLinkFor(sub.drive_file_id)}
                        target="_blank"
                        rel="noreferrer"
                        style={{ color: GOLD, fontSize: '0.8rem' }}
                      >
                        Open in Drive
                      </a>
                    ) : (
                      <span style={{ color: '#8d81a0', fontSize: '0.78rem' }}>—</span>
                    )}
                  </td>
                  <td style={cell}>
                    {verified && !sub ? (
                      <button
                        type="button"
                        style={{ ...ghost, padding: '4px 10px', fontSize: '0.76rem' }}
                        disabled={mailing === `${docket.reg_id}-${event_id}`}
                        onClick={() => mailLink({ docket, event_id, items })}
                      >
                        {mailing === `${docket.reg_id}-${event_id}` ? 'Sending…' : 'Mail the link'}
                      </button>
                    ) : (
                      <span style={{ color: '#8d81a0', fontSize: '0.78rem' }}>—</span>
                    )}
                  </td>
                </tr>
              )
            })}
            {!visible.length && (
              <tr>
                <td style={{ ...cell, color: DIM }} colSpan={8}>
                  {busy ? 'Loading…' : 'No teams on this event yet.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <p style={{ color: '#8d81a0', fontSize: '0.74rem', marginTop: '12px' }}>
        Files land in the Drive folder in a subfolder per event, named team name and reference number.
        A team that replaces its video leaves one file behind: the new one.
      </p>
    </div>
  )
}
