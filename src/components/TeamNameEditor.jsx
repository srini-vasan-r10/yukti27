import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { suggestUniqueTeamName } from '../utils/teamNameGenerator'
import { setTeamName } from '../utils/supabaseAuth'
import { formatDay, teamNameWindow } from '../utils/teamNameWindow'

/**
 * Change a team's name from the delegate's own docket.
 *
 * Same rule as the registration form: the delegate may type the name, or ask
 * for one and then keep it, reroll it, or type their own. Nothing generated is
 * saved without that explicit keep. The window closes at 23:59 the night
 * before the team's first event day; after that the docket shows the name as
 * locked instead of offering this.
 */
export default function TeamNameEditor({ session, row, onClose, onSaved }) {
  const [name, setName] = useState(row.team_name || '')
  const [source, setSource] = useState('typed')
  const [confirmed, setConfirmed] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const { day } = teamNameWindow(row.items)

  const type = (value) => {
    setName(value)
    setSource('typed')
    setConfirmed(true)
  }

  const generate = async () => {
    setBusy(true)
    try {
      const suggestion = await suggestUniqueTeamName()
      setName(suggestion)
      setSource('generated')
      setConfirmed(false)
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    const clean = name.trim()
    if (clean.length < 2) {
      setError('A team name needs at least two characters.')
      return
    }
    if (source === 'generated' && !confirmed) {
      setError('Say whether the generated name is the one you want, or type your own.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await setTeamName(session, row.reg_id, clean)
      if (onSaved) onSaved(clean)
    } catch (err) {
      setError(err && err.message ? err.message : 'Could not change the team name.')
    } finally {
      setBusy(false)
    }
  }

  const field = {
    width: '100%',
    padding: '12px 14px',
    borderRadius: '10px',
    background: 'rgba(15,7,32,0.85)',
    border: '1px solid rgba(245,215,127,0.28)',
    color: '#fff',
    fontSize: '0.92rem',
    outline: 'none',
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Change team name"
      onClick={(event) => { if (event.target === event.currentTarget && onClose) onClose() }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1200, display: 'flex', alignItems: 'center',
        justifyContent: 'center', padding: '18px', background: 'rgba(6,3,12,0.76)', backdropFilter: 'blur(3px)',
      }}
    >
      <div
        style={{
          width: 'min(460px, 100%)',
          border: '1px solid rgba(245,215,127,0.38)',
          borderRadius: '16px',
          padding: '20px',
          background: 'radial-gradient(ellipse at 20% 0%, rgba(77,29,100,0.55), transparent 60%), #120a1e',
          boxShadow: '0 26px 70px rgba(0,0,0,0.6)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
          <div>
            <span className="mono gold" style={{ fontSize: '0.68rem', letterSpacing: '0.14em', textTransform: 'uppercase' }}>Team name</span>
            <h3 style={{ fontFamily: "'Cinzel', serif", fontSize: '1.25rem', margin: '6px 0 0', color: '#f8fafc' }}>
              {row.team_name ? 'Change it' : 'Name your team'}
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{ flex: '0 0 32px', height: '32px', borderRadius: '8px', border: '1px solid rgba(245,215,127,0.28)', background: 'transparent', color: '#b9aecb', cursor: 'pointer' }}
          >
            &#10005;
          </button>
        </div>

        <p style={{ color: '#b9aecb', fontSize: '0.84rem', lineHeight: 1.6, margin: '12px 0 0' }}>
          Open until 11:59 PM on {formatDay(day)}, the night before your first event day. After that
          it locks, and the gate reads whatever name is on the pass.
        </p>

        <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
          <input
            value={name}
            onChange={(event) => type(event.target.value)}
            maxLength={40}
            placeholder="Type your team name"
            style={field}
          />
          <button
            type="button"
            onClick={generate}
            disabled={busy}
            style={{ flex: '0 0 auto', padding: '0 14px', borderRadius: '10px', border: '1px solid rgba(245,215,127,0.28)', background: 'rgba(77,29,100,0.4)', color: '#f5d77f', fontSize: '0.82rem', cursor: 'pointer' }}
          >
            {name.trim() ? 'Reroll' : 'Generate a name'}
          </button>
        </div>

        {source === 'generated' && !confirmed && (
          <div style={{ marginTop: '10px', padding: '10px 12px', border: '1px solid rgba(245,215,127,0.38)', borderRadius: '10px', background: 'rgba(197,155,60,0.08)', fontSize: '0.8rem', color: '#e7dcc8' }}>
            Is this name okay, or would you rather set your own?
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
              <button type="button" className="btn" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => setConfirmed(true)}>Keep this name</button>
              <button type="button" className="btn ghost" style={{ padding: '6px 12px', fontSize: '0.78rem' }} onClick={generate} disabled={busy}>Try another</button>
              <button type="button" className="delegate-link" onClick={() => type('')}>I&rsquo;ll type my own</button>
            </div>
          </div>
        )}

        {error && <p style={{ color: '#f3a1a1', fontSize: '0.82rem', margin: '10px 0 0' }}>{error}</p>}

        <div style={{ display: 'flex', gap: '10px', marginTop: '16px' }}>
          <button type="button" className="btn" onClick={save} disabled={busy} style={{ flex: 1 }}>
            {busy ? 'Saving\u2026' : 'Save the name'}
          </button>
          <button type="button" className="btn ghost" onClick={onClose} disabled={busy}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
