import React, { useEffect, useRef, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { uploadAsset } from '../utils/sponsorsStore'

/**
 * YUKTI — the partners strip, as data with uploads.
 *
 * Each row is a name, a partner type, an order and a logo in the public
 * site-assets bucket. Upload a logo here and the home page shows it on the
 * next load. Archiving a row takes a partner off the strip without deleting
 * the record.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const card = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '14px', marginBottom: '12px' }
const label = { display: 'block', fontSize: '0.7rem', letterSpacing: '0.12em', color: DIM, textTransform: 'uppercase', marginBottom: '4px' }
const field = { width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.28)', background: 'rgba(255,255,255,0.05)', color: '#f4eefb', fontSize: '0.9rem', fontFamily: 'inherit' }
const button = { padding: '9px 16px', borderRadius: '9px', border: '1px solid rgba(245,215,127,0.6)', background: 'rgba(197,155,60,0.18)', color: GOLD, fontWeight: 700, cursor: 'pointer' }
const ghost = { padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(197,155,60,0.35)', background: 'transparent', color: GOLD, cursor: 'pointer', fontSize: '0.82rem' }

const BLANK = { id: '', name: '', partner_type: '', logo_url: '', tint: '#F5D77F', sort_order: 99, archived: false }

export default function ConsoleSponsors({ session }) {
  const [rows, setRows] = useState([])
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const fileRef = useRef(null)
  const token = session?.access_token

  const load = async () => {
    setBusy('load')
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors?select=*&order=sort_order.asc`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token || SUPABASE_ANON_KEY}` },
      })
      if (!res.ok) throw new Error(`Could not read the sponsors (HTTP ${res.status})`)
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

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))

  const save = async () => {
    if (!form) return
    setBusy('save')
    setError('')
    setNotice('')
    try {
      const id = form.id || form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates',
        },
        body: JSON.stringify({
          id,
          name: form.name,
          partner_type: form.partner_type || '',
          logo_url: form.logo_url || '',
          tint: form.tint || '',
          sort_order: Number(form.sort_order) || 0,
          archived: Boolean(form.archived),
          updated_by: session?.user?.email || '',
        }),
      })
      if (!res.ok) {
        const detail = await res.json().catch(() => null)
        throw new Error((detail && (detail.message || detail.hint)) || `Could not save (HTTP ${res.status})`)
      }
      setNotice(`${form.name} saved.`)
      setForm(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const uploadLogo = async (event) => {
    const file = event.target.files?.[0]
    if (!file || !form) return
    setBusy('upload')
    setError('')
    try {
      const safe = (form.name || 'sponsor').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const ext = (file.name.split('.').pop() || 'png').toLowerCase()
      const url = await uploadAsset(file, `sponsors/${safe}-${Date.now()}.${ext}`, token)
      setForm((prev) => ({ ...prev, logo_url: url }))
      setNotice('Logo uploaded. Save the row to put it on the site.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const toggle = async (row) => {
    setBusy(row.id)
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ archived: !row.archived, updated_by: session?.user?.email || '' }),
      })
      if (!res.ok) throw new Error(`Could not change it (HTTP ${res.status})`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  /** Remove the uploaded file behind a row, then clear the row's logo. */
  const removeLogoFile = async (row) => {
    const marker = '/site-assets/'
    const at = String(row.logo_url || '').indexOf(marker)
    if (at === -1) {
      setError('That logo is not one of ours to delete.')
      return
    }
    const path = row.logo_url.slice(at + marker.length)
    setBusy(`file-${row.id}`)
    setError('')
    setNotice('')
    try {
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/site-assets/${path}`, {
        method: 'DELETE',
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token || SUPABASE_ANON_KEY}` },
      })
      if (!res.ok) throw new Error(`Could not delete the file (HTTP ${res.status})`)
      await fetch(`${SUPABASE_URL}/rest/v1/sponsors?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ logo_url: '', updated_by: session?.user?.email || '' }),
      })
      setNotice(`Removed the logo file for ${row.name}.`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  return (
    <div>
      <p style={{ color: DIM, fontSize: '0.86rem', marginBottom: '14px' }}>
        The partners strip on the home page. Upload a logo, set the partner type and the order, and
        it is live on the next page load.
      </p>

      <div style={{ ...card, display: 'flex', gap: '10px' }}>
        <button type="button" style={button} onClick={() => setForm({ ...BLANK })}>Add a partner</button>
        <button type="button" style={ghost} onClick={load} disabled={busy === 'load'}>
          {busy === 'load' ? 'Refreshing\u2026' : 'Refresh'}
        </button>
      </div>

      {notice && <p style={{ color: '#9be3a8', fontSize: '0.86rem', marginBottom: '10px' }}>{notice}</p>}
      {error && <p style={{ color: '#ff9d9d', fontSize: '0.86rem', marginBottom: '10px' }}>{error}</p>}

      {form && (
        <div style={{ ...card, borderColor: 'rgba(245,215,127,0.45)' }}>
          <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>{form.id ? `Editing ${form.name}` : 'A new partner'}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
            <label style={label}>Name<input style={field} value={form.name} onChange={set('name')} /></label>
            <label style={label}>Partner type<input style={field} value={form.partner_type} onChange={set('partner_type')} /></label>
            <label style={label}>Order<input style={field} type="number" value={form.sort_order} onChange={set('sort_order')} /></label>
          </div>
          <div style={{ marginTop: '10px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            {form.logo_url ? <img src={form.logo_url} alt="" style={{ height: '44px', objectFit: 'contain', background: 'rgba(255,255,255,0.06)', padding: '6px', borderRadius: '8px' }} /> : <span style={{ color: DIM, fontSize: '0.8rem' }}>No logo yet</span>}
            <input ref={fileRef} type="file" accept="image/*" onChange={uploadLogo} style={{ padding: '8px', border: '1px dashed rgba(197,155,60,0.45)', borderRadius: '9px', color: '#b9aecb', fontSize: '0.82rem', background: 'rgba(255,255,255,0.04)' }} />
            <button type="button" style={ghost} onClick={() => fileRef.current?.click()} disabled={busy === 'upload'}>
              {busy === 'upload' ? 'Uploading\u2026' : 'Upload a logo'}
            </button>
          </div>
          <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
            <button type="button" style={button} onClick={save} disabled={busy === 'save'}>
              {busy === 'save' ? 'Saving\u2026' : 'Save the partner'}
            </button>
            <button type="button" style={ghost} onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ ...card }}>
        {rows.map((row) => (
          <div key={row.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', opacity: row.archived ? 0.45 : 1 }}>
            {row.logo_url ? <img src={row.logo_url} alt="" style={{ height: '34px', width: '86px', objectFit: 'contain' }} /> : <span style={{ width: '86px', color: DIM, fontSize: '0.75rem' }}>no logo</span>}
            <div style={{ flex: 1 }}>
              <div>{row.name}</div>
              <div style={{ color: DIM, fontSize: '0.78rem' }}>{row.partner_type} {'\u00b7'} order {row.sort_order}{row.archived ? ' \u00b7 archived' : ''}</div>
            </div>
            <button type="button" style={ghost} onClick={() => setForm({ ...BLANK, ...row })}>Edit</button>
            <button type="button" style={ghost} disabled={busy === row.id} onClick={() => toggle(row)}>
              {row.archived ? 'Restore' : 'Archive'}
            </button>
            {String(row.logo_url || '').includes('/site-assets/') && (
              <button type="button" style={ghost} disabled={busy === `file-${row.id}`} onClick={() => removeLogoFile(row)}>
                {busy === `file-${row.id}` ? 'Deleting\u2026' : 'Delete logo file'}
              </button>
            )}
          </div>
        ))}
        {rows.length === 0 && <p style={{ color: DIM }}>{busy === 'load' ? 'Loading\u2026' : 'No partners yet.'}</p>}
      </div>
    </div>
  )
}
