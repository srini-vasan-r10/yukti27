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
import DelegatePassCard from '../components/DelegatePassCard'
import { verifyPaymentRpc, proofSignedUrl, recordPayment, forwardProofToDrive } from '../utils/paymentProofService'
import { downloadPassPdf } from '../utils/passPdf'
import { fetchPassByCode, passUrl, sendPass, checkInPass } from '../utils/passService'
import { handleUsage, createHandle, saveHandle, deleteHandle } from '../utils/upiHandleService'
import { saveEvent, eventChanges, refreshEvents } from '../utils/eventAdminService'
import { auditSummary, financeSummary } from '../utils/reportsService'
import { EVENTS } from '../utils/eventsStore'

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

// Who may do what. The database enforces the same split; these lists only
// decide which buttons a role is shown.
const CAN_VERIFY = ['super_admin', 'finance']
const CAN_SEND = ['super_admin', 'president', 'vice_president', 'finance', 'events', 'operations']
const CAN_MONEY = ['super_admin', 'finance']
const CAN_REPORTS = ['super_admin', 'president', 'vice_president', 'finance']
const CAN_CHECK_IN = ['super_admin', 'president', 'vice_president', 'events', 'operations']

const TAB_TITLES = {
  registrations: 'Registrations',
  events: 'Events',
  money: 'Money',
  audit: 'Audit',
  finance: 'Finance',
  handles: 'UPI handles',
  accounts: 'Accounts',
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

const fieldStyle = {
  padding: '9px 11px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.35)',
  background: 'rgba(255,255,255,0.04)',
  color: '#EDE6F5',
  fontSize: '0.86rem',
  width: '100%',
  boxSizing: 'border-box',
}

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
  const [tab, setTab] = useState('registrations')
  const [detail, setDetail] = useState(null)
  const [proofUrl, setProofUrl] = useState('')
  const [passPreview, setPassPreview] = useState(null)
  const [passLink, setPassLink] = useState('')
  const [driveLink, setDriveLink] = useState('')
  const [actionBusy, setActionBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [handles, setHandles] = useState([])
  const [handleBusy, setHandleBusy] = useState('')
  const [handleDraft, setHandleDraft] = useState({ handle: '', member_name: '', label: '', payment_cap: 15, amount_cap: 80000 })
  const [eventDraft, setEventDraft] = useState({})
  const [eventBusy, setEventBusy] = useState('')
  const [eventLog, setEventLog] = useState([])
  const [audit, setAudit] = useState({ people: [], recent: [] })
  const [finance, setFinance] = useState(null)
  const [auditFrom, setAuditFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  })
  const [auditTo, setAuditTo] = useState(() => new Date().toISOString().slice(0, 10))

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
      try {
        setHandles(await handleUsage(fresh.access_token))
      } catch {
        setHandles([])
      }
      try {
        setEventLog(await eventChanges(fresh.access_token))
      } catch {
        setEventLog([])
      }
      try {
        setFinance(await financeSummary(fresh.access_token))
      } catch {
        setFinance(null)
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

  /* ── one docket, opened ─────────────────────────────────────── */

  const isVerified = (row) => {
    const status = String(row?.status || '').toLowerCase()
    return status.includes('verified') || status.includes('confirmed') || Boolean(row?.paid_at)
  }

  const openRow = async (row) => {
    setDetail(row)
    setProofUrl('')
    setPassPreview(null)
    setPassLink('')
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      if (row.payment_proof_path) {
        setProofUrl(await proofSignedUrl(row.payment_proof_path, fresh.access_token))
      }
      if (row.payment_code) {
        setPassPreview(await fetchPassByCode(row.payment_code))
        setPassLink(await passUrl(row.payment_code))
      }
    } catch {
      /* the panel still shows everything the row carries */
    }
  }

  const refresh = async () => {
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const rows = await fetchRegistrations(fresh.access_token)
      setRegistrations(rows)
      try {
        setItemsByDocket(await fetchRegistrationItems(fresh.access_token, rows.map((r) => r.reg_id)))
      } catch {
        /* keep the rosters already loaded */
      }
      return rows
    } catch (err) {
      setActionError(err.message || 'Could not reload the registrations.')
      return null
    }
  }

  // The team reads the sheet, so every state change writes the row. Awaited by
  // the actions that change money: a closed tab must not cost the row.
  const syncSheet = async (row, token) => {
    if (!row) return
    const t = token || session?.access_token
    // Read the docket back before writing: the row the button was pressed on
    // still says "Payment Submitted", and the sheet must carry the new state.
    let fresh = row
    try {
      const rows = await fetchRegistrations(t)
      fresh = (rows || []).find((r) => r.reg_id === row.reg_id) || row
    } catch {
      /* fall back to the row the console holds */
    }
    const items = itemsByDocket[fresh.reg_id] || []
    try {
      await recordPayment({
        ...fresh,
        code: fresh.payment_code,
        name: fresh.lead_name,
        arenas: items.map((i) => i.event_title).join(' | ') || fresh.event_title,
        amount: Number(fresh.payable_amount ?? fresh.amount) || 0,
        method: fresh.payment_method || (fresh.utr || fresh.payment_proof_path ? 'UPI' : ''),
      }, t)
    } catch {
      /* the console still shows the true state; the next action retries */
    }
  }

  const reloadDetail = async (regId, token) => {
    const rows = await refresh()
    const next = (rows || []).find((row) => row.reg_id === regId)
    if (next) await openRow(next)
    if (next) await syncSheet(next, token)
    return next
  }

  const runVerify = async (row) => {
    setActionError('')
    setActionNotice('')
    setActionBusy('verify')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      // The screenshot goes to the committee's Drive first: verifying deletes
      // it from storage, and a failed Drive copy must not lose the evidence.
      if (row.payment_proof_path) {
        const items = itemsByDocket[row.reg_id] || []
        const folder = [row.team_name || row.lead_name, items[0]?.event_title || row.event_title]
          .filter(Boolean)
          .join(' - ')
        const moved = await forwardProofToDrive({
          path: row.payment_proof_path,
          token: fresh.access_token,
          folder,
        }).catch(() => ({ ok: false }))
        if (!moved || moved.ok !== true) {
          setActionError('The screenshot could not be copied to Drive, so nothing was verified. Try again.')
          return false
        }
        setDriveLink(moved.url || '')
      }
      await verifyPaymentRpc(row.reg_id, fresh.access_token)
      return true
    } catch (err) {
      setActionError(err.message || 'Could not verify the payment.')
      return false
    } finally {
      setActionBusy('')
    }
  }

  const runSend = async (row) => {
    setActionError('')
    setActionNotice('')
    setActionBusy('send')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await sendPass(row.reg_id, fresh.access_token, row.email)
      if (result.sent) {
        setActionNotice(`Pass mailed to ${row.email}.`)
      } else if (result.reason === 'already_sent') {
        setActionNotice('A pass was already sent for this docket, so nothing was mailed again.')
      } else if (result.reason === 'no_mail_provider') {
        setActionNotice('Pass generated. Not sent yet: no mail provider is configured, so nothing left the building.')
      } else {
        setActionNotice(`Pass generated, but the mail did not go (${result.reason}). The send is released, so the button works again.`)
      }
      return result
    } catch (err) {
      setActionError(err.message || 'Could not send the pass.')
      return null
    } finally {
      setActionBusy('')
    }
  }

  const verifyAndSend = async (row) => {
    if (!isVerified(row)) {
      const ok = await runVerify(row)
      if (!ok) return
    }
    await runSend(row)
    const fresh = (await ensureFreshSession(session)) || session
    await syncSheet(row, fresh?.access_token)
    await reloadDetail(row.reg_id, fresh?.access_token)
  }

  const verifyOnly = async (row) => {
    const ok = await runVerify(row)
    if (!ok) return
    setActionNotice('Payment verified. The pass is ready to send.')
    const fresh = (await ensureFreshSession(session)) || session
    await syncSheet(row, fresh?.access_token)
    await reloadDetail(row.reg_id, fresh?.access_token)
  }

  const sendOnly = async (row) => {
    await runSend(row)
    const fresh = (await ensureFreshSession(session)) || session
    await syncSheet(row, fresh?.access_token)
    await reloadDetail(row.reg_id, fresh?.access_token)
  }

  const doCheckIn = async (row) => {
    if (!row.payment_code) {
      setActionError('This docket has no pass code yet.')
      return
    }
    setActionError('')
    setActionBusy('checkin')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await checkInPass(row.payment_code, fresh.access_token)
      setActionNotice(result?.already ? 'This delegate was already checked in.' : `Checked in: ${result?.name || row.lead_name}.`)
      await reloadDetail(row.reg_id, fresh?.access_token)
    } catch (err) {
      setActionError(err.message || 'Could not check this pass in.')
    } finally {
      setActionBusy('')
    }
  }

  /* ── per-arena numbers ──────────────────────────────────────── */

  const arenaLines = (() => {
    const map = new Map()
    visible.forEach((row) => {
      const items = itemsByDocket[row.reg_id] || []
      const list = items.length
        ? items
        : [{ event_id: row.event_id, event_title: row.event_title, quantity: 1, fee_amount: Number(row.payable_amount) || 0, team_members: row.team_members }]
      list.forEach((item) => {
        const key = item.event_title || 'Unassigned'
        const entry = map.get(key) || { event: key, dockets: 0, people: 0, collected: 0, dues: 0, rosters: [] }
        entry.dockets += 1
        entry.people += Number(item.quantity) || 1
        const value = (Number(item.fee_amount) || 0) * (Number(item.quantity) || 1)
        if (isVerified(row)) entry.collected += value
        else entry.dues += value
        if (item.team_members) entry.rosters.push(`${row.lead_name}: ${item.team_members}`)
        map.set(key, entry)
      })
    })
    return Array.from(map.values()).sort((a, b) => b.dockets - a.dockets)
  })()

  const awaiting = visible.filter((row) => String(row.status || '').toLowerCase().includes('submitted'))

  const pendingAmount = visible
    .filter((row) => !isVerified(row))
    .reduce((sum, row) => sum + (Number(row.payable_amount) || 0), 0)

  const statusChip = (row) => {
    const verified = isVerified(row)
    const submitted = String(row.status || '').toLowerCase().includes('submitted')
    const color = verified ? '#9be3a8' : submitted ? '#F5D77F' : '#ffb4a2'
    return <span style={{ color, fontSize: '0.78rem' }}>{row.status || 'Pending Payment'}</span>
  }

  const rolesWith = (list) => (role && list.includes(role.role) ? true : false)
  const tabs = [
    { id: 'registrations', show: true },
    { id: 'events', show: true },
    { id: 'money', show: rolesWith(CAN_MONEY) },
    { id: 'handles', show: rolesWith(CAN_MONEY) },
    { id: 'audit', show: rolesWith(CAN_REPORTS) },
    { id: 'finance', show: rolesWith(CAN_REPORTS) },
    { id: 'accounts', show: role?.role === 'super_admin' },
  ].filter((t) => t.show)

  const showTotals = rolesWith(['super_admin', 'president', 'vice_president', 'finance'])
  const showMoneyColumns = rolesWith(CAN_MONEY)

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

  const baseColumns = [
    { key: 'reg_id', label: 'Docket', render: (row) => <strong>{row.reg_id}</strong> },
    { key: 'created_at', label: 'Received', render: (row) => when(row.created_at) },
    { key: 'lead_name', label: 'Lead', render: (row) => <><div>{row.lead_name}</div><div style={{ color: '#a99cbb', fontSize: '0.78rem' }}>{row.college}</div></> },
    { key: 'event_title', label: 'Events', render: eventCell },
    { key: 'team_name', label: 'Team', render: (row) => row.team_name || '\u2014' },
    { key: 'participants', label: 'People', render: (row) => row.participants },
  ]

  const registrationColumns = [
    ...baseColumns,
    ...(showMoneyColumns
      ? [{ key: 'payable_amount', label: 'Amount', render: (row) => money(row.payable_amount) }]
      : []),
    { key: 'status', label: 'Payment', render: statusChip },
    {
      key: 'pass',
      label: 'Pass',
      render: (row) => (row.pass_sent_at
        ? <span style={{ color: '#9be3a8', fontSize: '0.78rem' }}>sent</span>
        : row.pass_issued_at
          ? <span style={{ color: '#F5D77F', fontSize: '0.78rem' }}>issued</span>
          : <span style={{ color: '#8d81a0', fontSize: '0.78rem' }}>{'\u2014'}</span>),
    },
    {
      key: 'open',
      label: '',
      render: (row) => (
        <button type="button" style={{ ...ghostButton, padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => openRow(row)}>
          Open
        </button>
      ),
    },
  ]

  const summaryCards = (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
      <div style={{ ...card, padding: '14px 18px', minWidth: '130px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Dockets</div>
        <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{totals.count}</div>
      </div>
      <div style={{ ...card, padding: '14px 18px', minWidth: '130px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Awaiting payment</div>
        <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{totals.pending}</div>
      </div>
      {showTotals && (
        <div style={{ ...card, padding: '14px 18px', minWidth: '130px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Collected</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{money(totals.collected)}</div>
        </div>
      )}
      <div style={{ flex: 1, minWidth: '220px' }}>
        <input style={{ ...input, height: '100%' }} placeholder="Search name, docket, event, college, reference" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
    </div>
  )

  const registrationTable = (
    <div style={{ ...card, overflowX: 'auto' }}>
      {visible.length === 0 ? (
        <p style={{ color: '#b9aecb' }}>
          {busy ? 'Loading\u2026' : 'No registrations yet. Dockets appear here the moment a delegate saves one.'}
        </p>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
          <thead>
            <tr>{registrationColumns.map((col) => <th key={col.key} style={headCell}>{col.label}</th>)}</tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id || row.reg_id}>
                {registrationColumns.map((col) => <td key={col.key} style={cell}>{col.render(row)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )

  const canEditEvents = ['super_admin', 'events', 'president', 'vice_president'].includes(role?.role)

  const draftFor = (event) => eventDraft[event.id] || {
    fee_amount: event.feeStructure?.amount ?? '',
    team_label: event.teamSize || '',
    team_min: event.teamConstraints?.minMembers ?? '',
    team_max: event.teamConstraints?.maxMembers ?? '',
    prize: event.prizes || '',
    poc: event.poc || '',
  }

  const setDraftField = (event, key, value) =>
    setEventDraft((prev) => ({ ...prev, [event.id]: { ...draftFor(event), [key]: value } }))

  const saveEventRow = async (event) => {
    const draft = draftFor(event)
    const fields = {}
    if (String(draft.fee_amount) !== String(event.feeStructure?.amount ?? '')) fields.fee_amount = draft.fee_amount
    if (draft.team_label !== (event.teamSize || '')) fields.team_label = draft.team_label
    if (String(draft.team_min) !== String(event.teamConstraints?.minMembers ?? '')) fields.team_min = draft.team_min
    if (String(draft.team_max) !== String(event.teamConstraints?.maxMembers ?? '')) fields.team_max = draft.team_max
    if (draft.prize !== (event.prizes || '')) fields.prize = draft.prize
    if (draft.poc !== (event.poc || '')) fields.poc = draft.poc
    if (Object.keys(fields).length === 0) {
      setActionNotice('Nothing changed on that event.')
      return
    }
    setEventBusy(event.id)
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await saveEvent(event.id, fields, fresh.access_token)
      await refreshEvents(fresh.access_token)
      setEventDraft((prev) => ({ ...prev, [event.id]: undefined }))
      setEventLog(await eventChanges(fresh.access_token))
      setActionNotice(`${event.title} saved. The public page picks it up on the next load.`)
    } catch (err) {
      setActionError(err.message || 'Could not save the event.')
    } finally {
      setEventBusy('')
    }
  }

  const eventEditor = (
    <div style={{ ...card, marginBottom: '16px' }}>
      <h2 style={{ fontSize: '1rem', marginBottom: '6px' }}>Edit the events</h2>
      <p style={{ color: '#b9aecb', fontSize: '0.84rem', margin: '0 0 14px' }}>
        {canEditEvents
          ? 'Changes go live on the public pages on the next page load. Every field you change is logged with your name and the time.'
          : 'You can read the events here. Only the events team, the president, the vice president and the super admin can change them.'}
      </p>
      <div style={{ display: 'grid', gap: '10px' }}>
        {EVENTS.map((event) => {
          const draft = draftFor(event)
          const edited = event.__edited && event.__edited.by
          return (
            <div key={event.id} style={{ border: '1px solid rgba(197,155,60,0.22)', borderRadius: '14px', padding: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', marginBottom: '8px' }}>
                <div style={{ color: '#F5D77F', fontSize: '0.92rem' }}>{event.title}</div>
                <div style={{ color: '#8d81a0', fontSize: '0.74rem' }}>
                  {event.type === 'man' ? 'Management' : 'Cultural'}
                  {edited ? ` · edited by ${event.__edited.by}` : ''}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '8px' }}>
                <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>Fee (per head)
                  <input type="number" value={draft.fee_amount} disabled={!canEditEvents} onChange={(e) => setDraftField(event, 'fee_amount', e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>Team size label
                  <input value={draft.team_label} disabled={!canEditEvents} onChange={(e) => setDraftField(event, 'team_label', e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>Min
                  <input type="number" value={draft.team_min} disabled={!canEditEvents} onChange={(e) => setDraftField(event, 'team_min', e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>Max
                  <input type="number" value={draft.team_max} disabled={!canEditEvents} onChange={(e) => setDraftField(event, 'team_max', e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>Prize money
                  <input value={draft.prize} disabled={!canEditEvents} onChange={(e) => setDraftField(event, 'prize', e.target.value)} style={fieldStyle} />
                </label>
                <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>POC contacts
                  <input value={draft.poc} disabled={!canEditEvents} onChange={(e) => setDraftField(event, 'poc', e.target.value)} style={fieldStyle} />
                </label>
              </div>
              {canEditEvents && (
                <button type="button" disabled={eventBusy === event.id} onClick={() => saveEventRow(event)} style={{ ...button, marginTop: '10px', padding: '8px 14px' }}>
                  {eventBusy === event.id ? 'Saving…' : 'Save'}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )

  const eventsView = (
    <>
      {eventEditor}
      {eventLog.length > 0 && (
        <div style={{ ...card, marginBottom: '16px' }}>
          <h2 style={{ fontSize: '1rem', marginBottom: '10px' }}>Recent changes</h2>
          <div style={{ display: 'grid', gap: '6px', fontSize: '0.82rem' }}>
            {eventLog.slice(0, 20).map((entry, index) => (
              <div key={`${entry.event_id}-${entry.changed_at}-${index}`} style={{ color: '#b9aecb' }}>
                <span style={{ color: '#F5D77F' }}>{entry.event_id}</span> {entry.field}: {entry.old_value || '\u2014'} \u2192 {entry.new_value || '\u2014'}
                <span style={{ color: '#8d81a0' }}> \u00b7 {entry.changed_by} \u00b7 {when(entry.changed_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      {arenaLines.length === 0 ? (
        <div style={card}>
          <p style={{ color: '#b9aecb' }}>{busy ? 'Loading\u2026' : 'No event sign-ups yet.'}</p>
        </div>
      ) : (
        <>
          <div style={{ ...card, marginBottom: '16px', overflowX: 'auto' }}>
            <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>Sign-ups per arena</h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
              <thead>
                <tr>
                  <th style={headCell}>Arena</th>
                  <th style={headCell}>Dockets</th>
                  <th style={headCell}>People</th>
                  {showMoneyColumns && <th style={headCell}>Collected</th>}
                  {showMoneyColumns && <th style={headCell}>Dues</th>}
                </tr>
              </thead>
              <tbody>
                {arenaLines.map((row) => (
                  <tr key={row.event}>
                    <td style={cell}>{row.event}</td>
                    <td style={cell}>{row.dockets}</td>
                    <td style={cell}>{row.people}</td>
                    {showMoneyColumns && <td style={cell}>{money(row.collected)}</td>}
                    {showMoneyColumns && <td style={cell}>{money(row.dues)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={card}>
            <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>Rosters</h2>
            {arenaLines.map((row) => (
              <div key={`roster-${row.event}`} style={{ borderTop: '1px solid rgba(197,155,60,0.18)', padding: '12px 0' }}>
                <div style={{ color: '#F5D77F', fontSize: '0.9rem', marginBottom: '4px' }}>{row.event}</div>
                {row.rosters.length === 0 ? (
                  <div style={{ color: '#8d81a0', fontSize: '0.8rem' }}>Solo entries only.</div>
                ) : (
                  row.rosters.map((line, index) => (
                    <div key={index} style={{ color: '#cbb9a0', fontSize: '0.82rem', lineHeight: 1.6 }}>{line}</div>
                  ))
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )

  const saveHandleRow = async (row, patch) => {
    setHandleBusy(row.id)
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await saveHandle(row.id, patch, fresh.access_token)
      setHandles(await handleUsage(fresh.access_token))
      setActionNotice('Handle saved.')
    } catch (err) {
      setActionError(err.message || 'Could not save the handle.')
    } finally {
      setHandleBusy('')
    }
  }

  const addHandleRow = async () => {
    if (!handleDraft.handle.trim()) {
      setActionError('A handle needs a UPI id, like name@bank.')
      return
    }
    setHandleBusy('new')
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await createHandle({
        handle: handleDraft.handle.trim(),
        member_name: handleDraft.member_name.trim() || null,
        label: handleDraft.label.trim() || null,
        payment_cap: Number(handleDraft.payment_cap) || 15,
        amount_cap: Number(handleDraft.amount_cap) || 80000,
        is_active: true,
      }, fresh.access_token)
      setHandleDraft({ handle: '', member_name: '', label: '', payment_cap: 15, amount_cap: 80000 })
      setHandles(await handleUsage(fresh.access_token))
      setActionNotice('Handle added to the pool.')
    } catch (err) {
      setActionError(err.message || 'Could not add the handle.')
    } finally {
      setHandleBusy('')
    }
  }

  const loadAudit = async () => {
    setBusy(true)
    setActionError('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const fromIso = new Date(`${auditFrom}T00:00:00`).toISOString()
      const toIso = new Date(new Date(`${auditTo}T00:00:00`).getTime() + 86400000).toISOString()
      setAudit(await auditSummary(fromIso, toIso, fresh.access_token))
    } catch (err) {
      setActionError(err.message || 'Could not load the audit.')
    } finally {
      setBusy(false)
    }
  }

  const bars = (rows, labelKey, valueKey) => {
    const max = Math.max(1, ...rows.map((r) => Math.max(Number(r[valueKey]) || 0, Number(r.pending) || 0)))
    return (
      <div style={{ display: 'grid', gap: '8px' }}>
        {rows.length === 0 && <div style={{ color: '#8d81a0', fontSize: '0.82rem' }}>Nothing yet.</div>}
        {rows.map((row, index) => {
          const value = Number(row[valueKey]) || 0
          const pending = Number(row.pending) || 0
          const pct = Math.max(value > 0 ? 2 : 0, Math.round((value / max) * 100))
          const pendingPct = Math.max(pending > 0 ? 2 : 0, Math.round((pending / max) * 100))
          return (
            <div key={`${row[labelKey]}-${index}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#b9aecb' }}>
                <span>{row[labelKey]}</span>
                <span>
                  <span style={{ color: '#F5D77F' }}>{money(value)}</span>
                  {pending > 0 && <span style={{ color: '#8d81a0' }}> &middot; {money(pending)} still pending</span>}
                </span>
              </div>
              <div style={{ height: '10px', background: 'rgba(197,155,60,0.12)', borderRadius: '6px', marginTop: '3px' }}>
                <div style={{ width: `${pct}%`, height: '100%', borderRadius: '6px', background: 'linear-gradient(90deg, #C59B3C, #F5D77F)' }} />
              </div>
              {pending > 0 && (
                <div style={{ height: '5px', background: 'rgba(197,155,60,0.12)', borderRadius: '6px', marginTop: '3px' }}>
                  <div style={{ width: `${pendingPct}%`, height: '100%', borderRadius: '6px', background: 'rgba(197,155,60,0.45)' }} />
                </div>
              )}
            </div>
          )
        })}
      </div>
    )
  }

  const auditView = (
    <div>
      <div style={{ ...card, padding: '16px', marginBottom: '14px', display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>From
          <input type="date" value={auditFrom} onChange={(e) => setAuditFrom(e.target.value)} style={fieldStyle} />
        </label>
        <label style={{ fontSize: '0.7rem', color: '#C59B3C' }}>To
          <input type="date" value={auditTo} onChange={(e) => setAuditTo(e.target.value)} style={fieldStyle} />
        </label>
        <button type="button" onClick={loadAudit} disabled={busy} style={{ ...button, padding: '9px 16px' }}>{busy ? 'Loading\u2026' : 'Show'}</button>
      </div>

      <div style={{ ...card, marginBottom: '14px' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '10px' }}>Who checked what</h2>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
          <thead>
            <tr>
              <th style={headCell}>Person</th>
              <th style={headCell}>Register no.</th>
              <th style={headCell}>Login</th>
              <th style={headCell}>Approved</th>
              <th style={headCell}>Rejected</th>
              <th style={headCell}>Amount approved</th>
            </tr>
          </thead>
          <tbody>
            {audit.people.length === 0 && (
              <tr><td style={cell} colSpan={6}>Nothing reviewed in this range yet. Press Show after picking the dates.</td></tr>
            )}
            {audit.people.map((p, index) => (
              <tr key={`${p.person}-${index}`}>
                <td style={cell}>{p.person}</td>
                <td style={cell}>{p.regno || '\u2014'}</td>
                <td style={{ ...cell, color: '#8d81a0', fontSize: '0.78rem' }}>{p.login}</td>
                <td style={cell}>{p.approved}</td>
                <td style={cell}>{p.rejected}</td>
                <td style={cell}>{money(p.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={card}>
        <h2 style={{ fontSize: '1rem', marginBottom: '10px' }}>Recent decisions</h2>
        <div style={{ display: 'grid', gap: '8px' }}>
          {audit.recent.length === 0 && <div style={{ color: '#8d81a0', fontSize: '0.82rem' }}>No decisions in this range.</div>}
          {audit.recent.map((r) => (
            <div key={`${r.reg_id}-${r.at}`} style={{ borderTop: '1px solid rgba(197,155,60,0.16)', paddingTop: '8px', fontSize: '0.84rem', color: '#b9aecb' }}>
              <span style={{ color: '#F5D77F' }}>{r.code || r.reg_id}</span> {r.delegate} {r.team ? `\u00b7 ${r.team}` : ''} {r.arena ? `\u00b7 ${r.arena}` : ''} \u00b7 {money(r.amount)} \u00b7{' '}
              <span style={{ color: r.status === 'Payment Rejected' ? '#ffb4a2' : '#9be3a8' }}>{r.status}</span>
              <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                {r.person || r.login} {r.regno ? `(${r.regno})` : ''} \u00b7 {when(r.at)}{r.note ? ` \u00b7 "${r.note}"` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )

  const financeView = (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '14px' }}>
        {[
          ['Collected', finance?.totals?.collected, '#9be3a8'],
          ['Pending', finance?.totals?.pending, '#F5D77F'],
          ['Rejected', finance?.totals?.rejected, '#ffb4a2'],
          ['Dockets', finance?.totals?.dockets, '#EDE6F5'],
        ].map(([label, value, color]) => (
          <div key={label} style={{ ...card, padding: '16px' }}>
            <div style={{ fontSize: '0.68rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C' }}>{label}</div>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color, marginTop: '4px' }}>
              {label === 'Dockets' ? Number(value || 0) : money(value)}
            </div>
          </div>
        ))}
      </div>

      <div style={{ ...card, marginBottom: '14px' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '10px' }}>By arena</h2>
        {bars(finance?.by_arena || [], 'arena', 'collected')}
      </div>

      <div style={{ ...card, marginBottom: '14px' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '10px' }}>By handle</h2>
        {bars(finance?.by_handle || [], 'handle', 'collected')}
      </div>

      <div style={card}>
        <h2 style={{ fontSize: '1rem', marginBottom: '10px' }}>By day</h2>
        {bars(finance?.by_day || [], 'day', 'collected')}
      </div>
    </div>
  )

  const handlesView = (
    <div>
      <div style={{ ...card, padding: '16px', marginBottom: '14px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>The pool</div>
        <p style={{ color: '#b9aecb', fontSize: '0.84rem', margin: '0 0 4px' }}>
          A delegate is given the handle that still has room. A handle is filled until it reaches its cap, then the next one takes over; nothing switches early. The window rolls: a payment stops counting 24 hours after it was taken.
        </p>
        <p style={{ color: '#8d81a0', fontSize: '0.78rem', margin: 0 }}>
          Defaults are 15 payments and {'\u20b9'}80,000 per handle per 24 hours. Edit them per handle below.
        </p>
      </div>

      <div style={{ display: 'grid', gap: '12px' }}>
        {handles.length === 0 && <div style={{ ...card, padding: '16px', color: '#b9aecb' }}>No handles yet. Add the first one below.</div>}
        {handles.map((h) => (
          <div key={h.id} style={{ ...card, padding: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ fontFamily: 'monospace', fontSize: '1rem', color: '#F5D77F' }}>{h.handle}</div>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {h.full && <span style={{ color: '#ffb4a2', fontSize: '0.76rem', letterSpacing: '0.1em' }}>FULL</span>}
                {!h.is_active && <span style={{ color: '#8d81a0', fontSize: '0.76rem', letterSpacing: '0.1em' }}>OFF</span>}
                <span style={{ color: '#b9aecb', fontSize: '0.82rem' }}>
                  {h.used_count}/{h.payment_cap} payments &middot; {'\u20b9'}{Number(h.used_amount).toLocaleString('en-IN')}/{Number(h.amount_cap).toLocaleString('en-IN')} in the last 24h
                </span>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '12px' }}>
              <input defaultValue={h.member_name || ''} placeholder="Member" onBlur={(e) => e.target.value !== (h.member_name || '') && saveHandleRow(h, { member_name: e.target.value })} style={fieldStyle} />
              <input defaultValue={h.label || ''} placeholder="Label" onBlur={(e) => e.target.value !== (h.label || '') && saveHandleRow(h, { label: e.target.value })} style={fieldStyle} />
              <input defaultValue={h.payment_cap} type="number" min="1" placeholder="Payments cap" onBlur={(e) => Number(e.target.value) !== h.payment_cap && saveHandleRow(h, { payment_cap: Number(e.target.value) })} style={fieldStyle} />
              <input defaultValue={h.amount_cap} type="number" min="1" placeholder="Amount cap" onBlur={(e) => Number(e.target.value) !== Number(h.amount_cap) && saveHandleRow(h, { amount_cap: Number(e.target.value) })} style={fieldStyle} />
              <button type="button" disabled={handleBusy === h.id} onClick={() => saveHandleRow(h, { is_active: !h.is_active })} style={ghostButton}>
                {h.is_active ? 'Turn off' : 'Turn on'}
              </button>
            </div>
          </div>
        ))}
      </div>

      <div style={{ ...card, padding: '16px', marginTop: '16px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '10px' }}>Add a handle</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
          <input value={handleDraft.handle} onChange={(e) => setHandleDraft({ ...handleDraft, handle: e.target.value })} placeholder="name@bank" style={fieldStyle} />
          <input value={handleDraft.member_name} onChange={(e) => setHandleDraft({ ...handleDraft, member_name: e.target.value })} placeholder="Member" style={fieldStyle} />
          <input value={handleDraft.label} onChange={(e) => setHandleDraft({ ...handleDraft, label: e.target.value })} placeholder="Label" style={fieldStyle} />
          <input value={handleDraft.payment_cap} onChange={(e) => setHandleDraft({ ...handleDraft, payment_cap: e.target.value })} type="number" placeholder="Payments cap" style={fieldStyle} />
          <input value={handleDraft.amount_cap} onChange={(e) => setHandleDraft({ ...handleDraft, amount_cap: e.target.value })} type="number" placeholder="Amount cap" style={fieldStyle} />
          <button type="button" disabled={handleBusy === 'new'} onClick={addHandleRow} style={button}>{handleBusy === 'new' ? 'Adding\u2026' : 'Add to the pool'}</button>
        </div>
      </div>
    </div>
  )

  const moneyView = (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
        <div style={{ ...card, padding: '14px 18px', minWidth: '140px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Collected</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{money(totals.collected)}</div>
        </div>
        <div style={{ ...card, padding: '14px 18px', minWidth: '140px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Outstanding</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{money(pendingAmount)}</div>
        </div>
        <div style={{ ...card, padding: '14px 18px', minWidth: '140px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>Awaiting verification</div>
          <div style={{ fontSize: '1.5rem', fontWeight: 700 }}>{awaiting.length}</div>
        </div>
      </div>

      <div style={{ ...card, marginBottom: '16px' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '4px' }}>Proofs to verify</h2>
        <p style={{ color: '#b9aecb', fontSize: '0.84rem', marginBottom: '14px' }}>
          A docket sits here until someone looks at the screenshot and the UTR. Verifying is what marks it paid and deletes the screenshot.
        </p>
        {awaiting.length === 0 ? (
          <p style={{ color: '#b9aecb' }}>Nothing waiting. Payments that arrive by UPI show up here.</p>
        ) : (
          awaiting.map((row) => (
            <div key={row.reg_id} style={{ borderTop: '1px solid rgba(197,155,60,0.18)', padding: '12px 0', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: '0.9rem' }}>{row.lead_name} &middot; <span style={{ color: '#a99cbb' }}>{row.reg_id}</span></div>
                <div style={{ color: '#cbb9a0', fontSize: '0.8rem' }}>
                  {money(row.payable_amount)} &middot; UTR {row.utr || 'not given'} &middot; code {row.payment_code || '\u2014'}
                </div>
              </div>
              <button type="button" style={button} onClick={() => openRow(row)}>Open the proof</button>
            </div>
          ))
        )}
      </div>

      <div style={{ ...card, overflowX: 'auto' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '12px' }}>Revenue per arena</h2>
        {arenaLines.length === 0 ? (
          <p style={{ color: '#b9aecb' }}>No revenue yet.</p>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
            <thead>
              <tr>
                <th style={headCell}>Arena</th>
                <th style={headCell}>Dockets</th>
                <th style={headCell}>People</th>
                <th style={headCell}>Collected</th>
                <th style={headCell}>Dues</th>
              </tr>
            </thead>
            <tbody>
              {arenaLines.map((row) => (
                <tr key={`money-${row.event}`}>
                  <td style={cell}>{row.event}</td>
                  <td style={cell}>{row.dockets}</td>
                  <td style={cell}>{row.people}</td>
                  <td style={cell}>{money(row.collected)}</td>
                  <td style={cell}>{money(row.dues)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )

  const accountsView = (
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
  )

  const detailItems = detail ? (itemsByDocket[detail.reg_id] || []) : []

  const drawer = detail && (
    <div
      role="dialog"
      aria-label="Docket detail"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6,3,14,0.72)',
        zIndex: 40,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) setDetail(null) }}
    >
      <div style={{ width: 'min(520px, 100%)', height: '100%', overflowY: 'auto', background: '#120a1e', borderLeft: '1px solid rgba(197,155,60,0.35)', padding: '22px 20px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '0.68rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C' }}>Docket</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{detail.reg_id}</div>
          </div>
          <button type="button" style={{ ...ghostButton, padding: '8px 14px' }} onClick={() => setDetail(null)}>Close</button>
        </div>

        <div style={{ ...card, padding: '16px 16px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '1rem' }}>{detail.lead_name}</div>
              <div style={{ color: '#cbb9a0', fontSize: '0.82rem' }}>{detail.college}{detail.academic_year ? ` \u00b7 ${detail.academic_year}` : ''}</div>
            </div>
            {statusChip(detail)}
          </div>
          <div style={{ color: '#b9aecb', fontSize: '0.82rem', marginTop: '8px', lineHeight: 1.7 }}>
            <div>{detail.email}</div>
            <div>{detail.phone || 'No phone given'}</div>
            <div>{detail.participants} participant{Number(detail.participants) === 1 ? '' : 's'}{detail.team_name ? ` \u00b7 team ${detail.team_name}` : ''}</div>
          </div>
        </div>

        <div style={{ ...card, padding: '16px', marginBottom: '12px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>Arenas</div>
          {detailItems.length === 0 ? (
            <div style={{ color: '#b9aecb', fontSize: '0.86rem' }}>{detail.event_title || 'No arena recorded'}</div>
          ) : (
            detailItems.map((item, index) => (
              <div key={`${item.event_id}-${index}`} style={{ borderTop: index ? '1px solid rgba(197,155,60,0.16)' : 'none', paddingTop: index ? '8px' : 0, marginTop: index ? '8px' : 0 }}>
                <div style={{ fontSize: '0.9rem' }}>{item.event_title}{Number(item.quantity) > 1 ? ` \u00d7 ${item.quantity}` : ''}</div>
                {item.team_members ? <div style={{ color: '#cbb9a0', fontSize: '0.8rem' }}>{item.team_members}</div> : null}
              </div>
            ))
          )}
        </div>

        <div style={{ ...card, padding: '16px', marginBottom: '12px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>Money</div>
          <div style={{ display: 'grid', gap: '4px', fontSize: '0.85rem', color: '#cbb9a0' }}>
            <div>Amount <strong style={{ color: '#f4eefc' }}>{money(detail.payable_amount)}</strong></div>
            <div>Method {detail.payment_method || '\u2014'}</div>
            <div>Code <span style={{ fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F' }}>{detail.payment_code || '\u2014'}</span></div>
            <div>UTR {detail.utr || '\u2014'}</div>
            {detail.verified_at && <div>Verified {when(detail.verified_at)} by {detail.verified_by || '\u2014'}</div>}
          </div>

          <div style={{ marginTop: '12px' }}>
            {proofUrl ? (
              <a href={proofUrl} target="_blank" rel="noreferrer">
                <img src={proofUrl} alt="Payment screenshot" style={{ width: '100%', borderRadius: '12px', border: '1px solid rgba(197,155,60,0.35)' }} />
              </a>
            ) : (
              <div style={{ color: '#8d81a0', fontSize: '0.8rem' }}>
                {detail.payment_proof_path
                  ? 'Screenshot on file but the link could not be signed. Reload the console.'
                  : isVerified(detail)
                    ? 'Screenshot deleted when the payment was verified.'
                    : 'No screenshot attached yet.'}
              </div>
            )}
          </div>
        </div>

        <div style={{ ...card, padding: '16px', marginBottom: '12px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>Pass</div>
          {isVerified(detail) ? (
            <>
              <div style={{ color: '#cbb9a0', fontSize: '0.84rem', marginBottom: '10px' }}>
                {detail.pass_sent_at
                  ? `Mailed ${when(detail.pass_sent_at)} to ${detail.pass_sent_to || detail.email}`
                  : detail.pass_issued_at
                    ? 'Generated. Not sent yet.'
                    : 'Not generated yet.'}
                {detail.checked_in_at ? ` \u00b7 checked in ${when(detail.checked_in_at)}` : ''}
              </div>
              {passPreview && <DelegatePassCard pass={passPreview} passUrl={passLink} compact />}
              {passPreview && (
                <div style={{ marginTop: '8px' }}>
                  <button
                    type="button"
                    onClick={() => downloadPassPdf(passPreview, passLink).catch(() => setActionError('Could not build the pass PDF.'))}
                    style={{ background: 'none', border: '1px solid rgba(197,155,60,0.45)', color: '#F5D77F', borderRadius: '10px', padding: '6px 12px', fontSize: '0.78rem', cursor: 'pointer' }}
                  >
                    Download the pass PDF
                  </button>
                </div>
              )}
              {detail.payment_code && (
                <div style={{ marginTop: '10px' }}>
                  <a href={`/p/${encodeURIComponent(detail.payment_code)}`} target="_blank" rel="noreferrer" style={{ color: '#F5D77F', fontSize: '0.84rem' }}>
                    Open the pass page
                  </a>
                </div>
              )}
              {driveLink && (
                <div style={{ marginTop: '8px' }}>
                  <a href={driveLink} target="_blank" rel="noreferrer" style={{ color: '#9be3a8', fontSize: '0.8rem' }}>
                    Screenshot filed in Drive
                  </a>
                </div>
              )}
            </>
          ) : (
            <div style={{ color: '#b9aecb', fontSize: '0.84rem' }}>
              The pass is generated the moment the payment is verified.
            </div>
          )}
        </div>

        {actionError && <p style={{ color: '#ff9b9b', fontSize: '0.84rem', marginBottom: '10px' }}>{actionError}</p>}
        {actionNotice && <p style={{ color: '#9be3a8', fontSize: '0.84rem', marginBottom: '10px' }}>{actionNotice}</p>}

        <div style={{ display: 'grid', gap: '10px' }}>
          {!isVerified(detail) && rolesWith(CAN_VERIFY) && (
            <>
              <button type="button" style={button} disabled={actionBusy !== ''} onClick={() => verifyAndSend(detail)}>
                {actionBusy === 'verify' || actionBusy === 'send' ? 'Working\u2026' : 'Verified, send pass'}
              </button>
              <button type="button" style={ghostButton} disabled={actionBusy !== ''} onClick={() => verifyOnly(detail)}>
                Verify without sending
              </button>
            </>
          )}
          {isVerified(detail) && !detail.pass_sent_at && rolesWith(CAN_SEND) && (
            <button type="button" style={button} disabled={actionBusy !== ''} onClick={() => sendOnly(detail)}>
              {actionBusy === 'send' ? 'Sending\u2026' : 'Send pass'}
            </button>
          )}
          {isVerified(detail) && detail.pass_sent_at && rolesWith(CAN_SEND) && (
            <div style={{ color: '#8d81a0', fontSize: '0.78rem', textAlign: 'center' }}>
              Already sent. A pass is never mailed twice for the same docket.
            </div>
          )}
          {isVerified(detail) && rolesWith(CAN_CHECK_IN) && (
            <button type="button" style={ghostButton} disabled={actionBusy !== ''} onClick={() => doCheckIn(detail)}>
              {detail.checked_in_at ? 'Checked in already' : 'Mark checked in at the desk'}
            </button>
          )}
        </div>
      </div>
    </div>
  )

  return pageShell(
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: '22px' }}>
        <div>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C' }}>{"YUKTI '27 \u00b7 Committee console"}</div>
          <h1 style={{ fontSize: '1.6rem', margin: '4px 0 2px' }}>{TAB_TITLES[tab]}</h1>
          <div style={{ color: '#b9aecb', fontSize: '0.85rem' }}>
            {role.display_name || session.email}{' \u00b7 '}{ROLE_LABELS[role.role] || role.role}
          </div>
        </div>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button style={ghostButton} type="button" onClick={() => load(session)} disabled={busy}>{busy ? 'Refreshing\u2026' : 'Refresh'}</button>
          <button style={ghostButton} type="button" onClick={handleSignOut}>Sign out</button>
        </div>
      </header>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {tabs.map((t) => (
          <button key={t.id} type="button" style={tab === t.id ? button : ghostButton} onClick={() => setTab(t.id)}>
            {TAB_TITLES[t.id]}
          </button>
        ))}
      </div>

      {error && <p style={{ color: '#ff9b9b', fontSize: '0.88rem', marginBottom: '12px' }}>{error}</p>}
      {notice && <p style={{ color: '#9be3a8', fontSize: '0.88rem', marginBottom: '12px' }}>{notice}</p>}

      {tab !== 'accounts' && summaryCards}

      {tab === 'registrations' && registrationTable}
      {tab === 'events' && eventsView}
      {tab === 'money' && moneyView}
      {tab === 'handles' && handlesView}
      {tab === 'audit' && auditView}
      {tab === 'finance' && financeView}
      {tab === 'accounts' && accountsView}

      {drawer}

      <p style={{ color: '#6f6480', fontSize: '0.72rem', marginTop: '26px', textAlign: 'center' }}>
        Private committee page. Not indexed, not linked.
      </p>
    </>
  )
}
