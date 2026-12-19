import React, { useEffect, useState } from 'react'

/**
 * YUKTI — winners, runners-up, timings and venues.
 *
 * Desktop only, and hidden: no nav link, no sitemap entry. The data lives in
 * public/results.json so the committee can edit it as a file; the page reads it
 * on load. An empty field reads as "To be announced", never as a guess.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''))
  if (!m) return iso || 'To be announced'
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`
}

const dash = (value) => (value && String(value).trim() ? value : 'To be announced')

export default function WinnersPage({ onBackToHome }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  // Desktop only, as asked: the table needs the width, and the phone view of the
  // rest of the site is not touched by this page at all.
  const [wide, setWide] = useState(() =>
    typeof window === 'undefined' ? true : window.matchMedia('(min-width: 821px)').matches,
  )

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 821px)')
    const onChange = (event) => setWide(event.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    fetch('/results.json')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('no results file'))))
      .then((json) => setData(json))
      .catch(() => setError('The results file could not be read.'))
  }, [])

  const events = Array.isArray(data?.events) ? data.events : []
  const days = Array.isArray(data?.days) && data.days.length
    ? data.days
    : [...new Set(events.map((e) => e.date).filter(Boolean))].map((date) => ({ date, label: dayLabel(date) }))

  return (
    <div className="subpage-wrapper" style={{ background: 'var(--bg)', position: 'relative' }}>
      <div className="blueprint-top-bar">
        <button className="back-breadcrumb-btn" onClick={onBackToHome}>
          ← Return to YUKTI ’27 Confluence
        </button>
      </div>

      {!wide && (
        <div className="blueprint-container" style={{ maxWidth: '560px' }}>
          <h1 style={{ fontSize: '1.5rem', margin: '6px 0 8px' }}>Results &amp; schedule</h1>
          <p style={{ color: '#b6a8cb' }}>
            This page is built for the desktop view. Open it on a computer to see the full table.
          </p>
        </div>
      )}

      {wide && (
      <div className="blueprint-container" style={{ maxWidth: '1080px' }}>
        <h1 style={{ fontSize: '2.2rem', margin: '6px 0 4px' }}>Results &amp; Schedule</h1>
        <p style={{ color: '#b6a8cb', marginBottom: '22px' }}>
          Winners and runners-up, with each event’s timing and venue{data?.edition ? ` · ${data.edition} edition` : ''}.
        </p>

        {error && <p style={{ color: '#ff9d9d' }}>{error}</p>}
        {!data && !error && <p style={{ color: '#b6a8cb' }}>Loading…</p>}

        {days.map((day) => {
          const list = events.filter((e) => e.date === day.date)
          if (list.length === 0) return null
          return (
            <section key={day.date} style={{ marginBottom: '30px' }}>
              <h2 style={{ fontSize: '1.05rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#F5D77F', marginBottom: '10px' }}>
                {day.label} · {dayLabel(day.date)}
              </h2>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
                  <thead>
                    <tr>
                      {['Event', 'Time', 'Venue', 'Winner', 'Runner-up'].map((h) => (
                        <th key={h} style={{ textAlign: 'left', padding: '8px 10px', color: '#b6a8cb', fontSize: '0.72rem', letterSpacing: '0.1em', textTransform: 'uppercase', borderBottom: '1px solid rgba(197,155,60,0.28)' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((e) => (
                      <tr key={e.id}>
                        <td style={{ padding: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                          <strong>{e.title}</strong>
                          <span style={{ color: '#8d81a0', marginLeft: '8px', fontSize: '0.78rem' }}>{e.type === 'cul' ? 'Cultural' : 'Management'}</span>
                        </td>
                        <td style={{ padding: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>{dash(e.time)}</td>
                        <td style={{ padding: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>{dash(e.venue)}</td>
                        <td style={{ padding: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                          {e.winner?.name ? <><strong>{e.winner.name}</strong>{e.winner.college ? <span style={{ color: '#8d81a0' }}> · {e.winner.college}</span> : null}</> : <span style={{ color: '#8d81a0' }}>To be announced</span>}
                        </td>
                        <td style={{ padding: '10px', borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                          {e.runnerUp?.name ? <><strong>{e.runnerUp.name}</strong>{e.runnerUp.college ? <span style={{ color: '#8d81a0' }}> · {e.runnerUp.college}</span> : null}</> : <span style={{ color: '#8d81a0' }}>To be announced</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )
        })}

        {data && events.length === 0 && <p style={{ color: '#b6a8cb' }}>Nothing in the results file yet.</p>}
      </div>
      )}
    </div>
  )
}
