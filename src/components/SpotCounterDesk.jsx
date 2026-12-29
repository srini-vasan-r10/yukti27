import React, { useEffect, useMemo, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { sendPass } from '../utils/passService'

/**
 * YUKTI '27 — the spot registration counter.
 *
 * On the day a walk-in fills a printed form and pays at the counter; only then
 * does the team enter them. So this screen does the whole thing in one step: it
 * looks the person up first (the counter's most common mistake is entering
 * someone who is already registered), takes the arenas, records the money it
 * actually took, and files the docket as paid with this login on it. The pass is
 * issued here and mailed to the walk-in, which is their receipt as well.
 *
 * Nothing here decides money by itself: the amount is what the volunteer typed
 * after counting it, and the database records that login against it.
 */

const GOLD = '#F5D77F'
const LINE = 'rgba(197,155,60,0.35)'
const DIM = '#b9aecb'
const CARD = { background: 'linear-gradient(160deg, #1F0E2C 0%, #150A21 100%)', border: `1px solid ${LINE}`, borderRadius: '16px', padding: '16px' }
const input = {
  width: '100%',
  padding: '11px 13px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.35)',
  background: 'rgba(255,255,255,0.04)',
  color: '#EDE6F5',
  fontSize: '0.92rem',
  outline: 'none',
  boxSizing: 'border-box',
}
const label = { display: 'block', fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', margin: '10px 0 4px' }
const button = { padding: '12px 18px', borderRadius: '10px', border: 'none', background: 'linear-gradient(180deg,#F5D77F,#C59B3C)', color: '#1b1226', fontWeight: 800, fontSize: '0.92rem', cursor: 'pointer' }
const ghost = { padding: '9px 14px', borderRadius: '9px', border: `1px solid ${LINE}`, background: 'transparent', color: GOLD, fontWeight: 700, cursor: 'pointer', fontSize: '0.84rem' }
const money = (n) => `\u20b9${Number(n || 0).toLocaleString('en-IN')}`

const BLANK = { lead_name: '', phone: '', email: '', college: '', amount: '', method: 'UPI', utr: '', note: '', receipt_ref: '' }

export default function SpotCounterDesk({ session }) {
  const token = session?.access_token
  const [arenas, setArenas] = useState([])
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState(null)
  const [picked, setPicked] = useState({})
  const [form, setForm] = useState(BLANK)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [done, setDone] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const res = await fetch(
          `${SUPABASE_URL}/rest/v1/events?select=id,title,fee_amount,team_min,team_max,type,entry_open&archived=eq.false&order=sort_order.asc`,
          { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` } },
        )
        const rows = res.ok ? await res.json() : []
        if (alive && Array.isArray(rows)) setArenas(rows.filter((r) => r.entry_open !== false))
      } catch {
        if (alive) setArenas([])
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }))

  const chosen = useMemo(
    () => arenas.filter((a) => picked[a.id]),
    [arenas, picked],
  )
  const suggested = chosen.reduce((sum, a) => sum + Number(a.fee_amount || 0) * (Number(picked[a.id]) || 1), 0)
  // How many people the docket carries is the largest team the picked arenas ask
  // for; the counter is not asked to think about it.
  const people = chosen.reduce((max, a) => Math.max(max, Number(a.team_min) || 1), 1)

  const rpc = async (name, body) => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
    })
    const text = await res.text()
    let parsed = null
    try {
      parsed = text ? JSON.parse(text) : null
    } catch {
      parsed = null
    }
    if (!res.ok) throw new Error((parsed && (parsed.message || parsed.hint)) || `Could not ${name.replace(/_/g, ' ')} (HTTP ${res.status})`)
    return parsed
  }

  const lookUp = async () => {
    const q = query.trim()
    if (q.length < 3) {
      setError('Type at least three characters of the name, phone or email.')
      return
    }
    setBusy('lookup')
    setError('')
    setMatches(null)
    try {
      setMatches(await rpc('spot_lookup', { p_query: q }))
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  const toggleArena = (arena) => {
    setPicked((prev) => {
      const next = { ...prev }
      if (next[arena.id]) delete next[arena.id]
      else next[arena.id] = Math.max(1, Number(arena.team_min) || 1)
      return next
    })
  }

  const setQuantity = (arena, value) => {
    setPicked((prev) => ({ ...prev, [arena.id]: Math.max(1, Number(value) || 1) }))
  }

  const submit = async () => {
    setError('')
    setNotice('')
    if (!form.lead_name.trim()) return setError('The walk-in needs a name.')
    if (!form.phone.trim() && !form.email.trim()) return setError('A phone number or an email is needed for the receipt.')
    if (chosen.length === 0) return setError('Pick at least one arena.')
    const amount = Number(form.amount || suggested)
    if (!(amount > 0)) return setError('Enter the amount you took.')
    if (form.method === 'UPI' && String(form.utr).replace(/\D/g, '').length < 6) {
      return setError('A UPI payment needs its UTR from the payer.')
    }

    setBusy('save')
    try {
      const items = chosen.map((a) => ({
        event_id: a.id,
        event_title: a.title,
        fee_amount: Number(a.fee_amount || 0),
        quantity: Number(picked[a.id]) || 1,
      }))
      const out = await rpc('spot_register', {
        p: {
          lead_name: form.lead_name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          college: form.college.trim(),
          participants: people,
          amount,
          receipt_ref: form.receipt_ref.trim(),
          method: form.method,
          utr: form.utr.trim(),
          note: form.note.trim(),
          items,
        },
      })
      if (!out || out.ok !== true) throw new Error('The counter could not file that docket.')

      // The pass is the receipt: drawn here, mailed to the walk-in's address.
      let mail = { sent: false, reason: 'no_address' }
      if (form.email.trim()) {
        setBusy('mail')
        mail = await sendPass(out.reg_id, token, form.email.trim())
      }
      setDone({
        ...out,
        mail,
        email: form.email.trim(),
        arenas: chosen.map((a) => a.title).join(', '),
        people,
      })
      setForm(BLANK)
      setPicked({})
      setQuery('')
      setMatches(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy('')
    }
  }

  if (done) {
    return (
      <div style={{ ...CARD, marginTop: '18px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C' }}>Registered and paid</div>
        <h2 style={{ margin: '6px 0 10px', color: GOLD, fontSize: '1.2rem' }}>{done.reg_id}</h2>
        <div style={{ color: '#cbb9a0', fontSize: '0.9rem', lineHeight: 1.7 }}>
          <div>Receipt <strong style={{ color: '#EDE6F5' }}>{done.receipt_no}</strong></div>
          <div>Pass code <strong style={{ color: '#EDE6F5', letterSpacing: '0.06em' }}>{done.code}</strong></div>
          <div>{money(done.amount)} taken by {done.method === 'Cash' ? 'cash' : 'UPI'}, {done.people} {done.people === 1 ? 'person' : 'people'}</div>
          <div>{done.arenas}</div>
          <div style={{ marginTop: '8px', color: done.mail && done.mail.sent ? '#9be3a8' : '#ffb4a2' }}>
            {done.mail && done.mail.sent
              ? `Receipt and pass mailed to ${done.mail.to || done.email}.`
              : done.email
                ? `The docket is paid and the pass exists, but the mail did not go${done.mail && done.mail.reason ? ` (${done.mail.reason})` : ''}. Give them the pass code above.`
                : 'No email was given, so nothing was mailed. Give them the pass code above.'}
          </div>
        </div>
        <button type="button" style={{ ...button, marginTop: '14px' }} onClick={() => setDone(null)}>
          Next walk-in
        </button>
      </div>
    )
  }

  return (
    <div style={{ marginTop: '18px' }}>
      <div style={CARD}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C' }}>First, look them up</div>
        <p style={{ color: DIM, fontSize: '0.84rem', margin: '6px 0 10px' }}>
          The counter's usual mistake is entering someone who is already in. Phone, email or the start of the name.
        </p>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <input
            style={{ ...input, flex: '1 1 200px', width: 'auto' }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Phone, email or name"
            autoComplete="off"
          />
          <button type="button" style={ghost} onClick={lookUp} disabled={busy === 'lookup'}>
            {busy === 'lookup' ? 'Looking\u2026' : 'Look up'}
          </button>
        </div>
        {matches && matches.length === 0 && (
          <p style={{ color: '#9be3a8', fontSize: '0.84rem', marginTop: '10px' }}>Nobody on file matches. Go ahead.</p>
        )}
        {matches && matches.length > 0 && (
          <div style={{ marginTop: '10px' }}>
            {matches.map((m) => (
              <div key={m.reg_id} style={{ borderTop: '1px solid rgba(255,255,255,0.08)', padding: '8px 0', fontSize: '0.85rem' }}>
                <div style={{ color: '#EDE6F5' }}>{m.name} <span style={{ color: DIM }}>{m.phone || m.email}</span></div>
                <div style={{ color: m.paid ? '#9be3a8' : '#ffb4a2', fontSize: '0.78rem' }}>
                  {m.reg_id} {'\u00b7'} {m.status} {'\u00b7'} {m.arenas || 'no arenas'}
                </div>
              </div>
            ))}
            <p style={{ color: '#ffb4a2', fontSize: '0.8rem', marginTop: '6px' }}>
              If this is the same person and the arena is already there, do not enter them again. Send them to the console if something needs changing.
            </p>
          </div>
        )}
      </div>

      <div style={{ ...CARD, marginTop: '12px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C' }}>The walk-in</div>
        <p style={{ color: DIM, fontSize: '0.8rem', margin: '6px 0 0' }}>
          Only what a pass needs. The rest can be filled in from the console after the queue moves.
        </p>
        <label style={label}>Name</label>
        <input style={input} value={form.lead_name} onChange={set('lead_name')} autoComplete="off" />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          <div>
            <label style={label}>Phone</label>
            <input style={input} value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="off" />
          </div>
          <div>
            <label style={label}>Email (for the receipt)</label>
            <input style={input} value={form.email} onChange={set('email')} inputMode="email" autoComplete="off" />
          </div>
        </div>

        <label style={label}>Arenas</label>
        <div style={{ maxHeight: '220px', overflowY: 'auto', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '10px' }}>
          {arenas.length === 0 && <p style={{ color: DIM, fontSize: '0.84rem', padding: '10px' }}>No arena is open for entry right now.</p>}
          {arenas.map((a) => (
            <div key={a.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 10px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
              <input
                type="checkbox"
                checked={Boolean(picked[a.id])}
                onChange={() => toggleArena(a)}
                style={{ width: '18px', height: '18px', accentColor: '#C59B3C' }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.88rem', color: '#EDE6F5' }}>{a.title}</div>
                <div style={{ color: DIM, fontSize: '0.76rem' }}>{money(a.fee_amount)} {a.team_min && Number(a.team_min) > 1 ? `\u00b7 team of ${a.team_min}${a.team_max ? `\u2013${a.team_max}` : '+'}` : '\u00b7 solo'}</div>
              </div>
              {picked[a.id] && (
                <input
                  type="number"
                  min="1"
                  value={picked[a.id]}
                  onChange={(e) => setQuantity(a, e.target.value)}
                  style={{ ...input, width: '70px', padding: '6px 8px' }}
                />
              )}
            </div>
          ))}
        </div>

        <label style={label}>Money taken</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px' }}>
          <input
            style={input}
            type="number"
            min="0"
            value={form.amount}
            onChange={set('amount')}
            placeholder={suggested ? String(suggested) : '0'}
          />
          <select style={input} value={form.method} onChange={set('method')}>
            <option value="UPI" style={{ background: '#1b1226' }}>UPI</option>
            <option value="Cash" style={{ background: '#1b1226' }}>Cash</option>
          </select>
        </div>
        <p style={{ color: DIM, fontSize: '0.76rem', margin: '6px 0 0' }}>
          The arena fees come to {money(suggested)}. Leave the box empty to use that, or type what you actually took.
        </p>

        {form.method === 'UPI' && (
          <>
            <label style={label}>UTR from the payer</label>
            <input style={input} value={form.utr} onChange={set('utr')} inputMode="numeric" autoComplete="off" />
          </>
        )}

        <label style={label}>Receipt reference on the slip (optional)</label>
        <input
          style={input}
          value={form.receipt_ref}
          onChange={set('receipt_ref')}
          placeholder="Leave empty and one is made"
          autoComplete="off"
        />

        <details style={{ marginTop: '12px' }}>
          <summary style={{ color: GOLD, fontSize: '0.84rem', cursor: 'pointer' }}>More details, if they are to hand (optional)</summary>
          <label style={label}>College</label>
          <input style={input} value={form.college} onChange={set('college')} autoComplete="off" />
          <label style={label}>Note for the console</label>
          <input style={input} value={form.note} onChange={set('note')} autoComplete="off" />
        </details>

        {error && <div style={{ color: '#ffb4a2', fontSize: '0.85rem', marginTop: '12px' }}>{error}</div>}
        {notice && <div style={{ color: '#9be3a8', fontSize: '0.85rem', marginTop: '12px' }}>{notice}</div>}

        <button type="button" style={{ ...button, width: '100%', marginTop: '14px' }} onClick={submit} disabled={busy === 'save' || busy === 'mail'}>
          {busy === 'save' ? 'Filing the docket\u2026' : busy === 'mail' ? 'Mailing the receipt\u2026' : 'Take the money and register'}
        </button>
        <p style={{ color: DIM, fontSize: '0.76rem', marginTop: '8px' }}>
          This files the docket as paid, with your login on it, and mails the pass. It shows in the console and the finance sheet like any other verified payment.
        </p>
      </div>
    </div>
  )
}
