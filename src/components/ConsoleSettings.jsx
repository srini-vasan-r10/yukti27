import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { loadEdition, clearEditionCache, EDITION_DEFAULTS } from '../utils/editionStore'

/**
 * YUKTI — the edition the site points at, as a form.
 *
 * One row in public.edition drives the hero, the dates on every pass and
 * ticket, the prize figure, the meta descriptions and the assistant's facts.
 * Saving here changes all of them on the next page load, with no deploy.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'

const field = {
  display: 'block',
  width: '100%',
  marginTop: '6px',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.28)',
  background: 'rgba(255,255,255,0.05)',
  color: '#f4eefb',
  fontSize: '0.92rem',
  fontFamily: 'inherit',
}

const label = { display: 'block', fontSize: '0.74rem', letterSpacing: '0.12em', color: DIM, textTransform: 'uppercase' }

const button = {
  padding: '10px 18px',
  borderRadius: '10px',
  border: '1px solid rgba(245,215,127,0.6)',
  background: 'rgba(197,155,60,0.18)',
  color: GOLD,
  fontWeight: 700,
  cursor: 'pointer',
}

const FIELDS = [
  ['number', 'Edition number', 'number', '29'],
  ['start_date', 'First day', 'date', ''],
  ['end_date', 'Last day', 'date', ''],
  ['theme', 'Theme', 'text', 'INTANGIBLES'],
  ['tagline', 'Tagline', 'text', 'INFINITE POSSIBILITIES'],
  ['prize_pool', 'Prize pool (rupees, no commas)', 'number', '350000'],
  ['venue', 'Venue', 'text', 'TSM Campus, Thiruparankundram, Madurai'],
  ['cta_primary', 'Main button label', 'text', "Register for YUKTI '27"],
  ['cta_secondary', 'Second button label', 'text', 'Management Tracks'],
]

export default function ConsoleSettings({ session }) {
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    loadEdition().then((row) => {
      if (alive) setForm({ ...EDITION_DEFAULTS, ...row })
    })
    return () => {
      alive = false
    }
  }, [])

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))

  const save = async () => {
    if (!form) return
    setBusy(true)
    setNotice('')
    setError('')
    try {
      const token = session?.access_token
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/save_edition`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p: {
            number: String(form.number || ''),
            start_date: form.start_date || '',
            end_date: form.end_date || '',
            theme: form.theme || '',
            tagline: form.tagline || '',
            hero_sub: form.hero_sub || '',
            prize_pool: String(form.prize_pool || ''),
            venue: form.venue || '',
            cta_primary: form.cta_primary || '',
            cta_secondary: form.cta_secondary || '',
            updated_by: session?.user?.email || '',
          },
        }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        throw new Error((body && (body.message || body.error || body.hint)) || `Could not save (HTTP ${res.status})`)
      }
      clearEditionCache()
      if (body) setForm({ ...EDITION_DEFAULTS, ...body })
      setNotice('Saved. The site picks it up on the next page load.')
    } catch (err) {
      setError(err.message || 'Could not save the edition')
    } finally {
      setBusy(false)
    }
  }

  if (!form) return <p style={{ color: DIM }}>{'Loading the edition\u2026'}</p>

  return (
    <div style={{ maxWidth: '640px' }}>
      <p style={{ color: DIM, fontSize: '0.86rem', marginBottom: '18px' }}>
        Everything that belongs to one edition. The hero, the dates on every pass and ticket, the
        prize figure, the meta descriptions and the assistant all read from here. The arena counts
        are worked out from the event list, not typed.
      </p>

      {FIELDS.map(([key, text, type, placeholder]) => (
        <label key={key} style={{ ...label, marginBottom: '14px' }}>
          {text}
          <input
            style={field}
            type={type}
            value={form[key] ?? ''}
            placeholder={placeholder}
            onChange={set(key)}
          />
        </label>
      ))}

      <label style={{ ...label, marginBottom: '14px' }}>
        Hero paragraph
        <textarea
          style={{ ...field, minHeight: '86px', resize: 'vertical' }}
          value={form.hero_sub ?? ''}
          onChange={set('hero_sub')}
        />
      </label>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginTop: '6px' }}>
        <button type="button" style={button} disabled={busy} onClick={save}>
          {busy ? 'Saving\u2026' : 'Save the edition'}
        </button>
        {form.updated_by ? (
          <span style={{ color: DIM, fontSize: '0.78rem' }}>
            Last saved by {form.updated_by}
          </span>
        ) : null}
      </div>

      {notice && <p style={{ color: '#9be3a8', fontSize: '0.86rem', marginTop: '12px' }}>{notice}</p>}
      {error && <p style={{ color: '#ff9d9d', fontSize: '0.86rem', marginTop: '12px' }}>{error}</p>}
    </div>
  )
}
