import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'

/**
 * YUKTI — the bell, as a composer.
 *
 * A notification is a row: title, message, date line, type, optional link,
 * order and whether it is highlighted. Posting it here puts it on the site
 * within a minute, on tabs that are already open, and one action mails the
 * same words to every delegate. Nothing to deploy.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const card = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '16px', marginBottom: '14px' }
const label = { display: 'block', fontSize: '0.7rem', letterSpacing: '0.12em', color: DIM, textTransform: 'uppercase', marginBottom: '4px' }
const field = { width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.28)', background: 'rgba(255,255,255,0.05)', color: '#f4eefb', fontSize: '0.9rem', fontFamily: 'inherit' }
const button = { padding: '9px 16px', borderRadius: '9px', border: '1px solid rgba(245,215,127,0.6)', background: 'rgba(197,155,60,0.18)', color: GOLD, fontWeight: 700, cursor: 'pointer' }
const ghost = { padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(197,155,60,0.35)', background: 'transparent', color: GOLD, cursor: 'pointer', fontSize: '0.82rem' }

const today = () => {
  const d = new Date()
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`
}

const BLANK = () => ({
  id: '', title: '', message: '', date_label: today(), type: 'info',
  link_label: '', link_href: '', sort_order: 0, highlight: false, published: true,
})

export default function ConsoleBell({ session }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const token = session?.access_token

  const load = async () => {
    setBusy('load')
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notifications?select=*&order=sort_order.asc`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token || SUPABASE_ANON_KEY}` },
      })
      if (!res.ok) throw new Error(`Could not read the bell (HTTP ${res.status})`)
      setRows(await res.json())
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const set = (key) => (event) =>
    setForm((prev) => ({ ...prev, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value }))

  const save = async () => {
    if (!form) return
    setBusy('save')
    setError('')
    setNotice('')
    try {
      const id = form.id || `notif-${Date.now().toString(36)}`
      const body = {
        id,
        title: form.title,
        message: form.message,
        date_label: form.date_label,
        type: form.type || 'info',
        links: form.link_href ? [{ label: form.link_label || 'Read more', href: form.link_href }] : [],
        sort_order: Number(form.sort_order) || 0,
        highlight: Boolean(form.highlight),
        published: form.published !== false,
        created_by: session?.user?.email || '',
      }
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notifications`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify(body),
      })
      if (!res.ok) {
        const detail = await res.json().catch(() => null)
        throw new Error((detail && (detail.message || detail.hint)) || `Could not post it (HTTP ${res.status})`)
      }
      setNotice(`Posted: ${form.title}`)
      setForm(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const remove = async (row) => {
    setBusy(row.id)
    setError('')
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notifications?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'DELETE',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token || SUPABASE_ANON_KEY}` },
      })
      if (!res.ok) throw new Error(`Could not remove it (HTTP ${res.status})`)
      setNotice(`Removed: ${row.title}`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  /**
   * Take a notice off the bell, or put it back.
   *
   * Unpublishing keeps the row: the words stay in the list, the site stops
   * showing them, and one press brings them back. The read policy only hands
   * out published rows, so this is all a delegate's browser ever sees.
   */
  const setPublished = async (row, published) => {
    setBusy(row.id)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/notifications?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify({ published }),
      })
      if (!res.ok) throw new Error(`Could not ${published ? 'publish' : 'unpublish'} it (HTTP ${res.status})`)
      setNotice(published ? `Published: ${row.title}` : `Unpublished: ${row.title}`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  /** Mail the same words to every delegate who holds a docket. One press, one mail each. */
  const blast = async (row) => {
    if (!window.confirm(`Mail "${row.title}" to every delegate? Each address gets it once.`)) return
    setBusy(row.id)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/announce`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ notification_id: row.id }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error === 'committee_only' ? 'Only committee accounts can mail a blast.' : `Could not mail it (HTTP ${res.status})`)
      setNotice(`Mailed ${row.title}: ${body.sent} sent, ${body.skipped || 0} already had it${body.failed ? `, ${body.failed} failed` : ''}.`)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <p style={{ color: DIM, fontSize: '0.86rem', marginBottom: '14px' }}>
        What the bell shows, newest first by order number. A notification posted here is on open tabs
        within a minute, and "Mail to all" sends the same words to every delegate who holds a docket.
      </p>

      <div style={{ ...card, display: 'flex', gap: '10px', alignItems: 'center' }}>
        <button type="button" style={button} onClick={() => setForm(BLANK())}>Write a notification</button>
        <button type="button" style={ghost} onClick={load} disabled={busy === 'load'}>
          {busy === 'load' ? 'Refreshing\u2026' : 'Refresh'}
        </button>
      </div>

      {notice && <p style={{ color: '#9be3a8', fontSize: '0.86rem', marginBottom: '10px' }}>{notice}</p>}
      {error && <p style={{ color: '#ff9d9d', fontSize: '0.86rem', marginBottom: '10px' }}>{error}</p>}

      {form && (
        <div style={{ ...card, borderColor: 'rgba(245,215,127,0.45)' }}>
          <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>{form.id ? 'Editing a notification' : 'A new notification'}</h2>
          <label style={label}>Title<input style={field} value={form.title} onChange={set('title')} /></label>
          <label style={{ ...label, marginTop: '10px' }}>Message<textarea style={{ ...field, minHeight: '70px' }} value={form.message} onChange={set('message')} /></label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', marginTop: '10px' }}>
            <label style={label}>Date line<input style={field} value={form.date_label} onChange={set('date_label')} /></label>
            <label style={label}>Type<input style={field} value={form.type} onChange={set('type')} /></label>
            <label style={label}>Order<input style={field} type="number" value={form.sort_order} onChange={set('sort_order')} /></label>
            <label style={label}>Link label<input style={field} value={form.link_label} onChange={set('link_label')} /></label>
            <label style={label}>Link (a path, or "assistant")<input style={field} value={form.link_href} onChange={set('link_href')} /></label>
          </div>
          <label style={{ ...label, marginTop: '10px', display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input type="checkbox" checked={form.highlight} onChange={set('highlight')} /> Highlight this one
          </label>
          <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
            <button type="button" style={button} disabled={busy === 'save'} onClick={save}>
              {busy === 'save' ? 'Posting\u2026' : 'Post it'}
            </button>
            <button type="button" style={ghost} onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}

      {rows.map((row) => (
        <div key={row.id} style={{ ...card, display: 'flex', gap: '12px', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div>
            <div style={{ color: GOLD, fontWeight: 700 }}>{row.title}</div>
            <div style={{ color: DIM, fontSize: '0.82rem', marginTop: '2px' }}>
              {row.date_label} {'\u00b7'} order {row.sort_order}
              {row.published === false ? ' \u00b7 draft, not on the site' : ''}
            </div>
            <p style={{ fontSize: '0.86rem', marginTop: '6px', maxWidth: '60ch' }}>{row.message}</p>
            {Array.isArray(row.links) && row.links.length > 0 && (
              <div style={{ color: DIM, fontSize: '0.78rem', marginTop: '4px' }}>
                Link: {row.links[0].label} {'\u2192'} {row.links[0].href}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', whiteSpace: 'nowrap' }}>
            <button
              type="button"
              style={ghost}
              onClick={() => setForm({
                ...row,
                link_label: row.links?.[0]?.label || '',
                link_href: row.links?.[0]?.href || '',
              })}
            >
              Edit
            </button>
            <button type="button" style={ghost} disabled={busy === row.id} onClick={() => blast(row)}>
              {busy === row.id ? 'Mailing\u2026' : 'Mail to all'}
            </button>
            <button
              type="button"
              style={ghost}
              disabled={busy === row.id}
              onClick={() => setPublished(row, row.published === false)}
            >
              {row.published === false ? 'Publish' : 'Unpublish'}
            </button>
            <button type="button" style={ghost} disabled={busy === row.id} onClick={() => remove(row)}>Remove</button>
          </div>
        </div>
      ))}
      {rows.length === 0 && <p style={{ color: DIM }}>{busy === 'load' ? 'Loading\u2026' : 'The bell is empty.'}</p>}
    </div>
  )
}
