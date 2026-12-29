import React, { useEffect, useRef, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { uploadAsset } from '../utils/sponsorsStore'
import { shrinkImageForWeb } from '../utils/imageResize'
import { SPONSOR_TIERS, DEFAULT_SPONSOR_TIER, CURRENT_SPONSOR_EDITION } from '../config/sponsorTiers'

/**
 * YUKTI — the partners, in two sets.
 *
 * This year's partners (the edition the site is selling for) are the working
 * set: add, edit, reorder, archive. Previous editions are the record: they are
 * shown, and they cannot be changed from here at all, so last year's page can
 * never be altered by accident while adding this year's names.
 *
 * A logo comes straight from a phone camera, so it is shrunk in the browser
 * before it is uploaded; a file that is not a picture, or is absurdly large, is
 * refused at the picker with a sentence that says what to do instead.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const card = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '14px', marginBottom: '12px' }
const label = { display: 'block', fontSize: '0.7rem', letterSpacing: '0.12em', color: DIM, textTransform: 'uppercase', marginBottom: '4px' }
const field = { width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.28)', background: 'rgba(255,255,255,0.05)', color: '#f4eefb', fontSize: '0.9rem', fontFamily: 'inherit' }
const button = { padding: '9px 16px', borderRadius: '9px', border: '1px solid rgba(245,215,127,0.6)', background: 'rgba(197,155,60,0.18)', color: GOLD, fontWeight: 700, cursor: 'pointer' }
const ghost = { padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(197,155,60,0.35)', background: 'transparent', color: GOLD, cursor: 'pointer', fontSize: '0.82rem' }

const BLANK = { id: '', name: '', partner_type: '', tier: DEFAULT_SPONSOR_TIER, logo_url: '', tint: '#F5D77F', sort_order: 99, archived: false }

export default function ConsoleSponsors({ session }) {
  const [rows, setRows] = useState([])
  const [edition, setEdition] = useState(CURRENT_SPONSOR_EDITION)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [uploadNote, setUploadNote] = useState('')
  const [uploadError, setUploadError] = useState('')
  const fileRef = useRef(null)
  const token = session?.access_token

  const headers = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token || SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  }

  const load = async () => {
    setBusy('load')
    try {
      const ed = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_edition`, {
        method: 'POST',
        headers,
        body: '{}',
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
      const current = Number(ed?.number) || CURRENT_SPONSOR_EDITION
      setEdition(current)

      const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors?select=*&order=edition_number.desc,sort_order.asc`, { headers })
      if (!res.ok) throw new Error(`Could not read the partners (HTTP ${res.status})`)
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

  const thisYear = rows.filter((r) => Number(r.edition_number) === edition)
  const pastYears = rows.filter((r) => Number(r.edition_number) !== edition)

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))

  const save = async () => {
    if (!form) return
    if (!String(form.name || '').trim()) {
      setError('A partner needs a name.')
      return
    }
    setBusy('save')
    setError('')
    setNotice('')
    try {
      const id = form.id || form.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
      const tier = form.tier || DEFAULT_SPONSOR_TIER
      const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates' },
        body: JSON.stringify({
          id,
          name: form.name,
          tier,
          // Kept in step so any view that still reads partner_type shows the tier.
          partner_type: tier,
          logo_url: form.logo_url || '',
          tint: form.tint || '',
          sort_order: Number(form.sort_order) || 0,
          archived: Boolean(form.archived),
          edition_number: Number(form.edition_number) || edition,
          updated_by: session?.user?.email || '',
        }),
      })
      if (!res.ok) {
        const detail = await res.json().catch(() => null)
        throw new Error((detail && (detail.message || detail.hint)) || `Could not save (HTTP ${res.status})`)
      }
      setNotice(`${form.name} saved for this year.`)
      setForm(null)
      setUploadNote('')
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
    setUploadError('')
    setUploadNote('')
    try {
      // Shrink first: the phone's 6 MB picture becomes a few hundred KB.
      const { file: ready, note } = await shrinkImageForWeb(file, { maxEdge: 900 })
      const safe = (form.name || 'sponsor').toLowerCase().replace(/[^a-z0-9]+/g, '-')
      const ext = (ready.name.split('.').pop() || 'webp').toLowerCase()
      const url = await uploadAsset(ready, `sponsors/${safe}-${Date.now()}.${ext}`, token)
      setForm((prev) => ({ ...prev, logo_url: url }))
      setUploadNote(`Logo ready. ${note} Save the partner to put it on the site.`)
    } catch (err) {
      setUploadError(err.message)
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const toggle = async (row) => {
    setBusy(row.id)
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/sponsors?id=eq.${encodeURIComponent(row.id)}`, {
        method: 'PATCH',
        headers,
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
        headers,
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

  const rowLine = (row, editable) => (
    <div
      key={row.id}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '8px 0',
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        opacity: row.archived ? 0.45 : 1,
        flexWrap: 'wrap',
      }}
    >
      {row.logo_url ? (
        <img src={row.logo_url} alt="" style={{ height: '34px', width: '86px', objectFit: 'contain' }} />
      ) : (
        <span style={{ width: '86px', color: DIM, fontSize: '0.75rem' }}>no logo</span>
      )}
      <div style={{ flex: 1, minWidth: '120px' }}>
        <div>{row.name}</div>
        <div style={{ color: DIM, fontSize: '0.78rem' }}>
          {row.tier || row.partner_type || 'no tier'} {'\u00b7'} order {row.sort_order}
          {row.archived ? ' \u00b7 archived' : ''}
        </div>
      </div>
      {editable && (
        <>
          <button type="button" style={ghost} onClick={() => { setForm({ ...BLANK, ...row, tier: row.tier || row.partner_type || DEFAULT_SPONSOR_TIER, edition_number: edition }); setUploadError(''); setUploadNote('') }}>
            Edit
          </button>
          <button type="button" style={ghost} disabled={busy === row.id} onClick={() => toggle(row)}>
            {row.archived ? 'Restore' : 'Archive'}
          </button>
          {String(row.logo_url || '').includes('/site-assets/') && (
            <button type="button" style={ghost} disabled={busy === `file-${row.id}`} onClick={() => removeLogoFile(row)}>
              {busy === `file-${row.id}` ? 'Deleting\u2026' : 'Delete logo file'}
            </button>
          )}
        </>
      )}
    </div>
  )

  return (
    <div>
      <p style={{ color: DIM, fontSize: '0.86rem', marginBottom: '14px' }}>
        Two sets. This year's partners are the ones you add and change. Previous years are the
        record: they are listed here, and they cannot be edited from this page.
      </p>

      {notice && <p style={{ color: '#9be3a8', fontSize: '0.86rem', marginBottom: '10px' }}>{notice}</p>}
      {error && <p style={{ color: '#ff9d9d', fontSize: '0.86rem', marginBottom: '10px' }}>{error}</p>}

      <div style={card}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '10px' }}>
          <h2 style={{ fontSize: '1rem', margin: 0, flex: 1 }}>
            This year {'\u00b7'} edition {edition}
          </h2>
          <button type="button" style={button} onClick={() => { setForm({ ...BLANK, edition_number: edition }); setUploadError(''); setUploadNote('') }}>
            Add a partner
          </button>
          <button type="button" style={ghost} onClick={load} disabled={busy === 'load'}>
            {busy === 'load' ? 'Refreshing\u2026' : 'Refresh'}
          </button>
        </div>

        {form && (
          <div style={{ ...card, borderColor: 'rgba(245,215,127,0.45)', background: 'rgba(255,255,255,0.03)' }}>
            <h3 style={{ fontSize: '0.95rem', marginBottom: '12px' }}>{form.id ? `Editing ${form.name}` : 'A new partner'}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
              <label style={label}>
                Name
                <input style={field} value={form.name} onChange={set('name')} />
              </label>
              <label style={label}>
                Tier
                <select style={field} value={form.tier || DEFAULT_SPONSOR_TIER} onChange={set('tier')}>
                  {SPONSOR_TIERS.map((t) => (
                    <option key={t} value={t} style={{ background: '#1b1226', color: '#f4eefb' }}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>
              <label style={label}>
                Order
                <input style={field} type="number" value={form.sort_order} onChange={set('sort_order')} />
              </label>
            </div>

            <div style={{ marginTop: '12px', display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              {form.logo_url ? (
                <img src={form.logo_url} alt="" style={{ height: '44px', maxWidth: '140px', objectFit: 'contain', background: 'rgba(255,255,255,0.06)', padding: '6px', borderRadius: '8px' }} />
              ) : (
                <span style={{ color: DIM, fontSize: '0.8rem' }}>No logo yet</span>
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                onChange={uploadLogo}
                style={{ padding: '8px', border: '1px dashed rgba(197,155,60,0.45)', borderRadius: '9px', color: '#b9aecb', fontSize: '0.82rem', background: 'rgba(255,255,255,0.04)', maxWidth: '100%' }}
              />
              <button type="button" style={ghost} onClick={() => fileRef.current?.click()} disabled={busy === 'upload'}>
                {busy === 'upload' ? 'Preparing\u2026' : 'Upload a logo'}
              </button>
            </div>
            <p style={{ color: DIM, fontSize: '0.76rem', marginTop: '6px' }}>
              A phone photo is fine. It is shrunk to 900px on the long side before upload.
            </p>
            {uploadNote && <p style={{ color: '#9be3a8', fontSize: '0.8rem', marginTop: '4px' }}>{uploadNote}</p>}
            {uploadError && <p style={{ color: '#ff9d9d', fontSize: '0.8rem', marginTop: '4px' }}>{uploadError}</p>}

            <div style={{ display: 'flex', gap: '10px', marginTop: '14px', flexWrap: 'wrap' }}>
              <button type="button" style={button} onClick={save} disabled={busy === 'save'}>
                {busy === 'save' ? 'Saving\u2026' : 'Save the partner'}
              </button>
              <button type="button" style={ghost} onClick={() => { setForm(null); setUploadError(''); setUploadNote('') }}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {thisYear.length === 0 && !form && (
          <p style={{ color: DIM, fontSize: '0.86rem' }}>
            {busy === 'load' ? 'Loading\u2026' : 'No partners for this year yet. Add the first one.'}
          </p>
        )}
        {thisYear.map((row) => rowLine(row, true))}
      </div>

      <div style={card}>
        <h2 style={{ fontSize: '1rem', margin: '0 0 4px' }}>Previous years</h2>
        <p style={{ color: DIM, fontSize: '0.8rem', marginBottom: '8px' }}>
          Fixed, as the record of those editions. Nothing here can be changed from this page.
        </p>
        {pastYears.length === 0 && <p style={{ color: DIM, fontSize: '0.84rem' }}>Nothing recorded from earlier editions.</p>}
        {pastYears.map((row) => rowLine(row, false))}
      </div>
    </div>
  )
}
