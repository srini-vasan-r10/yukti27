import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  loadSession,
  ensureFreshSession,
  signIn,
  signOut,
  fetchMyRole,
  fetchRegistrations,
  fetchRegistrationItems,
  fetchRoles,
  requestPasswordReset,
  setNewPassword,
  readRecoveryToken,
  clearRecoveryHash,
} from '../utils/supabaseAuth'

/**
 * YUKTI '27 — hidden committee console.
 *
 * Reached only at ADMIN_CONSOLE_PATH (see src/utils/supabaseConfig.js). It is not
 * linked from the site, not in the sitemap, and sets noindex. One page, one view
 * per role: the account's row in public.roles decides what it sees, and the
 * database refuses to return anything to an account without one.
 */

const ROLE_LABELS = {
  super_admin: 'Super Admin',
  president: 'President',
  vice_president: 'Vice President',
  events: 'Events Team',
  operations: 'Operations Team',
  finance: 'Finance Team',
}

const VIEW_BY_ROLE = {
  super_admin: 'all',
  president: 'all',
  vice_president: 'all',
  events: 'events',
  operations: 'operations',
  finance: 'finance',
}

const VIEW_TITLE = {
  all: 'All registrations',
  events: 'Event sign-ups',
  operations: 'Participant roster',
  finance: 'Payments and dues',
}

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? `\u20b9${n.toLocaleString('en-IN')}` : '\u2014'
}

const when = (iso) => {
  if (!iso) return '\u2014'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '\u2014'
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

const cell = { padding: '10px 12px', borderBottom: '1px solid rgba(197,155,60,0.18)', verticalAlign: 'top' }
const headCell = { ...cell, fontSize: '0.7rem', letterSpacing: '0.08em', textTransform: 'uppercase', color: '#C59B3C', whiteSpace: 'nowrap' }

const input = {
  width: '100%',
  padding: '10px 12px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.45)',
  background: 'rgba(12,6,26,0.9)',
  color: '#f4eefc',
  fontSize: '0.92rem',
}

const button = {
  padding: '10px 16px',
  borderRadius: '10px',
  border: '1px solid #C59B3C',
  background: 'linear-gradient(180deg, #C59B3C, #a97f26)',
  color: '#1F0E2C',
  fontWeight: 700,
  cursor: 'pointer',
}

const ghostButton = { ...button, background: 'transparent', color: '#FFF2A6' }

const card = {
  background: 'rgba(31,14,44,0.92)',
  border: '1px solid rgba(197,155,60,0.35)',
  borderRadius: '18px',
  padding: '22px',
}

export default function AdminConsolePage() {
  const [recoveryToken, setRecoveryToken] = useState(() => readRecoveryToken())
  const [session, setSession] = useState(() => loadSession())
  const [role, setRole] = useState(null)
  const [registrations, setRegistrations] = useState([])
  const [itemsByDocket, setItemsByDocket] = useState({})
  const [roles, setRoles] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('data')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [forgot, setForgot] = useState(false)

  useEffect(() => {
    document.title = 'YUKTI Console'
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'robots')
    meta.setAttribute('content', 'noindex, nofollow, noarchive, nosnippet')
    document.head.appendChild(meta)
    return () => {
      if (meta.parentNode) meta.parentNode.removeChild(meta)
    }
  }, [])

  const load = useCallback(async (activeSession) => {
    setBusy(true)
    setError('')
    try {
      const fresh = (await ensureFreshSession(activeSession)) || activeSession
      const myRole = await fetchMyRole(fresh.access_token)
      if (!myRole || myRole.is_active === false) {
        await signOut(fresh)
        setSession(null)
        setRole(null)
        setError('This account has no console role yet. Ask the super admin to add it.')
        return
      }
      setSession(fresh)
      setRole(myRole)
      const rows = await fetchRegistrations(fresh.access_token)
      setRegistrations(rows)
      try {
        setItemsByDocket(await fetchRegistrationItems(fresh.access_token, rows.map((row) => row.reg_id)))
      } catch {
        setItemsByDocket({})
      }
      if (myRole.role === 'super_admin') {
        setRoles(await fetchRoles(fresh.access_token))
      }
    } catch (err) {
      setError(err.message || 'Could not load the console.')
    } finally {
      setBusy(false)
    }
  }, [])

  const startedRef = useRef(false)
  useEffect(() => {
    if (!session || role || startedRef.current) return
    startedRef.current = true
    load(session)
  }, [session, role, load])

  const handleSignIn = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const next = await signIn(email, password)
      setPassword('')
      setSession(next)
      await load(next)
    } catch (err) {
      setError(err.message || 'Sign-in failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    await signOut(session)
    setSession(null)
    setRole(null)
    setRegistrations([])
    setItemsByDocket({})
    setRoles([])
    setNotice('Signed out.')
  }

  const handleForgot = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await requestPasswordReset(email)
      setNotice('Reset link sent. Open it on this device, then set a new password here.')
    } catch (err) {
      setError(err.message || 'Could not send the reset mail.')
    } finally {
      setBusy(false)
    }
  }

  const handleNewPassword = async (event) => {
    event.preventDefault()
    setError('')
    if (newPassword.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await setNewPassword(recoveryToken, newPassword)
      clearRecoveryHash()
      setRecoveryToken(null)
      setNewPassword('')
      setConfirmPassword('')
      setNotice('Password changed. Sign in with the new password.')
    } catch (err) {
      setError(err.message || 'Could not change the password.')
    } finally {
      setBusy(false)
    }
  }

  const view = role ? VIEW_BY_ROLE[role.role] || 'all' : 'all'

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return registrations
    return registrations.filter((row) =>
      [row.reg_id, row.lead_name, row.email, row.college, row.event_title, row.team_name, row.phone, row.transaction_ref, row.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    )
  }, [registrations, query])

  const totals = useMemo(() => {
    const collected = visible.reduce((sum, row) => {
      const status = String(row.status || '').toLowerCase()
      const paid = status.includes('verified') || status.includes('confirmed')
      return sum + (paid ? Number(row.payable_amount) || 0 : 0)
    }, 0)
    const pending = visible.filter((row) => {
      const status = String(row.status || '').toLowerCase()
      return !(status.includes('verified') || status.includes('confirmed'))
    }).length
    return { collected, pending, count: visible.length }
  }, [visible])

  const eventSummary = useMemo(() => {
    const map = new Map()
    visible.forEach((row) => {
      const key = row.event_title || 'Unassigned'
      const entry = map.get(key) || { event: key, teams: 0, people: 0, dues: 0 }
      entry.teams += 1
      entry.people += Number(row.participants) || 1
      const status = String(row.status || '').toLowerCase()
      if (!(status.includes('verified') || status.includes('confirmed'))) {
        entry.dues += Number(row.payable_amount) || 0
      }
      map.set(key, entry)
    })
    return Array.from(map.values()).sort((a, b) => b.teams - a.teams)
  }, [visible])

  const pageShell = (children) => (
    <div
      style={{
        minHeight: '100vh',
        position: 'relative',
        zIndex: 2,
        background: 'radial-gradient(ellipse at 50% 0%, rgba(77,29,100,0.55), transparent 60%), #0c061a',
        color: '#f4eefc',
        padding: '112px 20px 80px',
        fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif',
      }}
    >
      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>{children}</div>
    </div>
  )

  if (recoveryToken) {
    return pageShell(
      <div style={{ ...card, maxWidth: '440px', margin: '60px auto' }}>
        <h1 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>Set a new password</h1>
        <p style={{ color: '#b9aecb', fontSize: '0.9rem', marginBottom: '20px' }}>
          Choose the password this console account will use from now on.
        </p>
        <form onSubmit={handleNewPassword} style={{ display: 'grid', gap: '12px' }}>
          <input style={input} type="password" placeholder="New password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
          <input style={input} type="password" placeholder="Repeat new password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
          <button style={button} type="submit" disabled={busy}>{busy ? 'Saving\u2026' : 'Save password'}</button>
        </form>
        {error && <p style={{ color: '#ff9b9b', fontSize: '0.85rem', marginTop: '12px' }}>{error}</p>}
        {notice && <p style={{ color: '#9be3a8', fontSize: '0.85rem', marginTop: '12px' }}>{notice}</p>}
      </div>
    )
  }

  if (!session) {
    return pageShell(
      <div style={{ ...card, maxWidth: '440px', margin: '60px auto' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
          YUKTI '27
        </div>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '6px' }}>Committee console</h1>
        <p style={{ color: '#b9aecb', fontSize: '0.88rem', marginBottom: '20px' }}>
          {forgot ? 'Enter your console email and we will send a reset link.' : 'Sign in with the email your super admin added.'}
        </p>
        <form onSubmit={forgot ? handleForgot : handleSignIn} style={{ display: 'grid', gap: '12px' }}>
          <input style={input} type="email" placeholder="College email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          {!forgot && (
            <input style={input} type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          )}
          <button style={button} type="submit" disabled={busy}>
            {busy ? 'Working\u2026' : forgot ? 'Send reset link' : 'Sign in'}
          </button>
        </form>
        <button
          type="button"
          style={{ ...ghostButton, marginTop: '10px', width: '100%' }}
          onClick={() => {
            setForgot(!forgot)
            setError('')
            setNotice('')
          }}
        >
          {forgot ? 'Back to sign in' : 'Forgot password'}
        </button>
        {error && <p style={{ color: '#ff9b9b', fontSize: '0.85rem', marginTop: '12px' }}>{error}</p>}
        {notice && <p style={{ color: '#9be3a8', fontSize: '0.85rem', marginTop: '12px' }}>{notice}</p>}
      </div>
    )
  }

  if (!role) {
    return pageShell(
      <div style={{ ...card, maxWidth: '440px', margin: '60px auto' }}>
        <h1 style={{ fontSize: '1.4rem', marginBottom: '6px' }}>Committee console</h1>
        <p style={{ color: '#b9aecb', fontSize: '0.9rem', marginBottom: '16px' }}>
          {busy ? 'Checking your console access\u2026' : 'This account has no console access yet.'}
        </p>
        {error && <p style={{ color: '#ff9b9b', fontSize: '0.88rem', marginBottom: '12px' }}>{error}</p>}
        <button style={ghostButton} type="button" onClick={handleSignOut}>Sign out</button>
      </div>
    )
  }

  // Every arena the delegate picked, one line each. Older dockets carry a
  // single event_title and fall back to it.
  const eventCell = (row) => {
    const items = itemsByDocket[row.reg_id]
    if (!Array.isArray(items) || !items.length) return row.event_title
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {items.map((item, index) => (
          <span key={`${item.event_id}-${index}`} style={{ fontSize: '0.82rem' }}>
            {item.event_title}
            {Number(item.quantity) > 1 ? ` \u00d7 ${item.quantity}` : ''}
          </span>
        ))}
      </div>
    )
  }

  const dataColumns = () => {
    const base = [
      { key: 'reg_id', label: 'Docket', render: (row) => <strong>{row.reg_id}</strong> },
      { key: 'created_at', label: 'Received', render: (row) => when(row.created_at) },
      { key: 'lead_name', label: 'Lead', render: (row) => <><div>{row.lead_name}</div><div style={{ color: '#a99cbb', fontSize: '0.78rem' }}>{row.college}</div></> },
    ]
    if (view === 'operations') {
      return [
        ...base,
        { key: 'event_title', label: 'Events', render: eventCell },
        { key: 'team_name', label: 'Team', render: (row) => row.team_name || '\u2014' },
        { key: 'team_members', label: 'Members', render: (row) => row.team_members || '\u2014' },
        { key: 'phone', label: 'Phone', render: (row) => row.phone },
        { key: 'status', label: 'Status', render: (row) => row.status },
      ]
    }
    if (view === 'finance') {
      return [
        ...base,
        { key: 'event_title', label: 'Events', render: eventCell },
        { key: 'participants', label: 'People', render: (row) => row.participants },
        { key: 'payable_amount', label: 'Amount', render: (row) => money(row.payable_amount) },
        { key: 'payment_method', label: 'Method', render: (row) => row.payment_method || '\u2014' },
        { key: 'transaction_ref', label: 'Reference', render: (row) => row.transaction_ref || '\u2014' },
        { key: 'status', label: 'Status', render: (row) => row.status },
      ]
    }
    return [
      ...base,
      { key: 'event_title', label: 'Events', render: eventCell },
      { key: 'team_name', label: 'Team', render: (row) => row.team_name || '\u2014' },
      { key: 'participants', label: 'People', render: (row) => row.participants },
      { key: 'payable_amount', label: 'Amount', render: (row) => money(row.payable_amount) },
      { key: 'status', label: 'Status', render: (row) => row.status },
    ]
  }

  return pageShell(
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: '22px' }}>
        <div>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C' }}>{"YUKTI '27 \u00b7 Committee console"}</div>
          <h1 style={{ fontSize: '1.6rem', margin: '4px 0 2px' }}>{VIEW_TITLE[view]}</h1>
          <div style={{ color: '#b9aecb', fontSize: '0.85rem' }}>
            {role.display_name || session.email}{' \u00b7 '}{ROLE_LABELS[role.role] || role.role}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button style={ghostButton} type="button" onClick={() => load(session)} disabled={busy}>{busy ? 'Refreshing\u2026' : 'Refresh'}</button>
          <button style={ghostButton} type="button" onClick={handleSignOut}>Sign out</button>
        </div>
      </header>

      {role.role === 'super_admin' && (
        <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
          <button style={tab === 'data' ? button : ghostButton} type="button" onClick={() => setTab('data')}>Registrations</button>
          <button style={tab === 'accounts' ? button : ghostButton} type="button" onClick={() => setTab('accounts')}>Accounts</button>
        </div>
      )}

      {error && <p style={{ color: '#ff9b9b', fontSize: '0.88rem', marginBottom: '12px' }}>{error}</p>}
      {notice && <p style={{ color: '#9be3a8', fontSize: '0.88rem', marginBottom: '12px' }}>{notice}</p>}

      {tab === 'accounts' && role.role === 'super_admin' ? (
        <div style={card}>
          <h2 style={{ fontSize: '1.05rem', marginBottom: '4px' }}>Console accounts</h2>
          <p style={{ color: '#b9aecb', fontSize: '0.85rem', marginBottom: '16px' }}>
            These are the accounts that can open this page. To add one, create the auth user in Supabase and give it a row here.
          </p>
          {roles.length === 0 ? (
            <p style={{ color: '#b9aecb' }}>No roles yet.</p>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr>
                  <th style={headCell}>Email</th>
                  <th style={headCell}>Name</th>
                  <th style={headCell}>Role</th>
                  <th style={headCell}>Active</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((row) => (
                  <tr key={row.email}>
                    <td style={cell}>{row.email}</td>
                    <td style={cell}>{row.display_name || '\u2014'}</td>
                    <td style={cell}>{ROLE_LABELS[row.role] || row.role}</td>
                    <td style={cell}>{row.is_active === false ? 'No' : 'Yes'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
            <div style={{ ...card, padding: '14px 18px', minWidth: '140px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Dockets</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{totals.count}</div>
            </div>
            <div style={{ ...card, padding: '14px 18px', minWidth: '140px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Awaiting payment</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{totals.pending}</div>
            </div>
            <div style={{ ...card, padding: '14px 18px', minWidth: '140px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Collected</div>
              <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{money(totals.collected)}</div>
            </div>
            <div style={{ flex: 1, minWidth: '220px' }}>
              <input style={{ ...input, height: '100%' }} placeholder="Search name, docket, event, college, reference" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>

          {view === 'events' && eventSummary.length > 0 && (
            <div style={{ ...card, marginBottom: '16px' }}>
              <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>Sign-ups per event</h2>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr>
                    <th style={headCell}>Event</th>
                    <th style={headCell}>Teams</th>
                    <th style={headCell}>People</th>
                    <th style={headCell}>Dues pending</th>
                  </tr>
                </thead>
                <tbody>
                  {eventSummary.map((row) => (
                    <tr key={row.event}>
                      <td style={cell}>{row.event}</td>
                      <td style={cell}>{row.teams}</td>
                      <td style={cell}>{row.people}</td>
                      <td style={cell}>{money(row.dues)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ ...card, overflowX: 'auto' }}>
            {visible.length === 0 ? (
              <p style={{ color: '#b9aecb' }}>{busy ? 'Loading\u2026' : 'No registrations yet.'}</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr>{dataColumns().map((col) => <th key={col.key} style={headCell}>{col.label}</th>)}</tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.id || row.reg_id}>
                      {dataColumns().map((col) => <td key={col.key} style={cell}>{col.render(row)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      <p style={{ color: '#6f6480', fontSize: '0.72rem', marginTop: '26px', textAlign: 'center' }}>
        Private committee page. Not indexed, not linked.
      </p>
    </>
  )
}
