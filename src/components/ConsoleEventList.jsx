import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { saveEventRow, setEventArchived, setEventEntryOpen, copyEditionEvents } from '../utils/eventAdminService'
import { loadEdition } from '../utils/editionStore'

/**
 * YUKTI — the event list as a table the console can change.
 *
 * Every field of a track is here: title, type, number, domain, description,
 * team size, fee, prize, POC, eligibility target and date. The site reads the
 * same rows, so an edit shows on the next page load. "Copy last edition" fills
 * a new edition's list from the current one, which is the whole point: next
 * year should be a form, not a rebuild.
 */

const GOLD = '#F5D77F'
const DIM = '#b9aecb'
const card = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '16px', marginBottom: '14px' }
const label = { display: 'block', fontSize: '0.7rem', letterSpacing: '0.12em', color: DIM, textTransform: 'uppercase', marginBottom: '4px' }
const field = { width: '100%', padding: '9px 11px', borderRadius: '9px', border: '1px solid rgba(197,155,60,0.28)', background: 'rgba(255,255,255,0.05)', color: '#f4eefb', fontSize: '0.9rem', fontFamily: 'inherit' }
const button = { padding: '9px 16px', borderRadius: '9px', border: '1px solid rgba(245,215,127,0.6)', background: 'rgba(197,155,60,0.18)', color: GOLD, fontWeight: 700, cursor: 'pointer' }
const ghost = { padding: '6px 12px', borderRadius: '8px', border: '1px solid rgba(197,155,60,0.35)', background: 'transparent', color: GOLD, cursor: 'pointer', fontSize: '0.82rem' }
const headCell = { textAlign: 'left', padding: '8px 10px', color: DIM, fontSize: '0.72rem', letterSpacing: '0.1em', textTransform: 'uppercase', borderBottom: '1px solid rgba(197,155,60,0.2)' }
const cell = { padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: '0.86rem' }

const BLANK = {
  id: '', type: 'man', num: '', title: '', domain: '', description: '', team_label: 'Team of 2',
  team_min: 2, team_max: 2, fee_amount: 350, prize: '', poc: '', event_date: '', archived: false, entry_open: true, sort_order: 99,
}

export default function ConsoleEventList({ session }) {
  const [rows, setRows] = useState([])
  const [edition, setEdition] = useState(29)
  const [form, setForm] = useState(null)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [target, setTarget] = useState('30')

  const token = session?.access_token

  const load = async () => {
    setBusy('load')
    setError('')
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/events?select=*&order=sort_order.asc`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token || SUPABASE_ANON_KEY}` },
      })
      if (!res.ok) throw new Error(`Could not read the event list (HTTP ${res.status})`)
      setRows(await res.json())
      const ed = await loadEdition()
      setEdition(Number(ed.number) || 29)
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
      await saveEventRow(
        {
          ...form,
          edition_number: edition,
          id: form.id || `event-${Date.now().toString(36)}`,
          updated_by: session?.user?.email || '',
        },
        token,
      )
      setNotice(`${form.title || 'The event'} saved.`)
      setForm(null)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const toggleArchive = async (row) => {
    setBusy(row.id)
    setError('')
    try {
      await setEventArchived(row.id, !row.archived, session?.user?.email || '', token)
      setNotice(`${row.title} ${row.archived ? 'restored' : 'archived'}.`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const toggleEntry = async (row) => {
    setBusy(row.id)
    setError('')
    setNotice('')
    const open = row.entry_open === false
    try {
      await setEventEntryOpen(row.id, open, session?.user?.email || '', token)
      setNotice(`${row.title}: entry ${open ? 'open' : 'closed'}. ${open ? 'Delegates can register for it now.' : 'It stays on the site, but cannot be picked or paid for.'}`)
      await load()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const copyList = async () => {
    setBusy('copy')
    setError('')
    setNotice('')
    try {
      const result = await copyEditionEvents(edition, Number(target), session?.user?.email || '', token)
      setNotice(`${result.copied} events copied into edition ${result.edition}.`)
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
        Every track, with every field. The site reads these rows, so a change is live on the next
        page load. Archiving a track takes it off the site without deleting it. Closing a track&rsquo;s
        entry keeps it on the site but stops delegates picking it or paying for it.
      </p>

      <div style={{ ...card, display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div>
          <span style={label}>Copy this edition&rsquo;s list into</span>
          <input style={{ ...field, width: '120px' }} value={target} onChange={(e) => setTarget(e.target.value)} />
        </div>
        <button type="button" style={button} disabled={busy === 'copy'} onClick={copyList}>
          {busy === 'copy' ? 'Copying\u2026' : `Copy edition ${edition} into ${target}`}
        </button>
        <button type="button" style={ghost} onClick={() => setForm({ ...BLANK })}>Add an event</button>
        <button type="button" style={ghost} onClick={load} disabled={busy === 'load'}>
          {busy === 'load' ? 'Refreshing\u2026' : 'Refresh'}
        </button>
      </div>

      {notice && <p style={{ color: '#9be3a8', fontSize: '0.86rem', marginBottom: '10px' }}>{notice}</p>}
      {error && <p style={{ color: '#ff9d9d', fontSize: '0.86rem', marginBottom: '10px' }}>{error}</p>}

      {form && (
        <div style={{ ...card, borderColor: 'rgba(245,215,127,0.45)' }}>
          <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>{form.id ? `Editing ${form.title}` : 'A new event'}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px' }}>
            {[
              ['title', 'Title', 'text'],
              ['id', 'Id (letters, dashes)', 'text'],
              ['type', 'Type (man or cul)', 'text'],
              ['num', 'Number (01)', 'text'],
              ['domain', 'Domain', 'text'],
              ['team_label', 'Team label', 'text'],
              ['team_min', 'Team min', 'number'],
              ['team_max', 'Team max', 'number'],
              ['fee_amount', 'Fee per participant', 'number'],
              ['prize', 'Prize', 'text'],
              ['poc', 'POC', 'text'],
              ['event_date', 'Date', 'date'],
              ['sort_order', 'Order', 'number'],
            ].map(([key, text, type]) => (
              <label key={key} style={{ ...label, marginBottom: 0 }}>
                {text}
                <input style={field} type={type} value={form[key] ?? ''} onChange={set(key)} />
              </label>
            ))}
          </div>
          <label style={{ ...label, marginTop: '12px' }}>
            Description
            <textarea style={{ ...field, minHeight: '70px' }} value={form.description ?? ''} onChange={set('description')} />
          </label>
          <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
            <button type="button" style={button} disabled={busy === 'save'} onClick={save}>
              {busy === 'save' ? 'Saving\u2026' : 'Save the event'}
            </button>
            <button type="button" style={ghost} onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{ ...card, overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={headCell}>#</th>
              <th style={headCell}>Title</th>
              <th style={headCell}>Type</th>
              <th style={headCell}>Date</th>
              <th style={headCell}>Fee</th>
              <th style={headCell}>Prize</th>
              <th style={headCell}>State</th>
              <th style={headCell}>Entry</th>
              <th style={headCell} />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} style={{ opacity: row.archived ? 0.45 : 1 }}>
                <td style={cell}>{row.num}</td>
                <td style={cell}>{row.title}</td>
                <td style={cell}>{row.type === 'cul' ? 'Cultural' : 'Management'}</td>
                <td style={cell}>{row.event_date || '\u2014'}</td>
                <td style={cell}>{row.fee_amount ? `\u20b9${Number(row.fee_amount).toLocaleString('en-IN')}` : '\u2014'}</td>
                <td style={cell}>{row.prize || '\u2014'}</td>
                <td style={cell}>{row.archived ? 'Archived' : 'Live'}</td>
                <td style={{ ...cell, color: row.entry_open === false ? '#ffb3b3' : '#9be3a8' }}>
                  {row.entry_open === false ? 'Closed' : 'Open'}
                </td>
                <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                  <button type="button" style={ghost} onClick={() => setForm({ ...BLANK, ...row })}>Edit</button>{' '}
                  <button type="button" style={ghost} disabled={busy === row.id} onClick={() => toggleEntry(row)}>
                    {row.entry_open === false ? 'Open entry' : 'Close entry'}
                  </button>{' '}
                  <button type="button" style={ghost} disabled={busy === row.id} onClick={() => toggleArchive(row)}>
                    {row.archived ? 'Restore' : 'Archive'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p style={{ color: DIM, padding: '12px' }}>{busy === 'load' ? 'Loading\u2026' : 'No events in the table yet.'}</p>}
      </div>
    </div>
  )
}
