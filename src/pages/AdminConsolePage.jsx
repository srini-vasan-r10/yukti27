import ConsoleSettings from '../components/ConsoleSettings'
import ConsoleEventList from '../components/ConsoleEventList'
import ConsoleBell from '../components/ConsoleBell'
import ConsoleSponsors from '../components/ConsoleSponsors'
import ConsoleVideoUploads from '../components/ConsoleVideoUploads'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  loadSession,
  ensureFreshSession,
  signOut,
  fetchMyRole,
  fetchRegistrations,
  fetchRegistrationItems,
  fetchRoles,
  signIn, requestPasswordReset, setNewPassword, readRecoveryToken } from '../utils/supabaseAuth'
import DelegatePassCard from '../components/DelegatePassCard'
import { verifyPaymentRpc, proofSignedUrl, recordPayment, forwardProofToDrive, fetchPayments } from '../utils/paymentProofService'
import { downloadPassPdf } from '../utils/passPdf'
import { fetchPassByCode, passUrl, startPassSend, checkInPass, mailDocuments } from '../utils/passService'
import { collectionHandles, collectionReport, saveHandle, setCurrentHandle } from '../utils/upiHandleService'
import { saveEvent, eventChanges, refreshEvents } from '../utils/eventAdminService'
import { auditSummary, financeSummary, accountActivity } from '../utils/reportsService'
import ConsoleVolunteerLogins from '../components/ConsoleVolunteerLogins'
import { entriesCsv, financeCsv, collectionCsv, downloadCsv, isVoided } from '../utils/consoleExport'
import { voidDocket, logExport, fetchConsoleAudit, updateDocketDetails } from '../utils/consoleAuditService'
import { LEVELS, streamsFor, coursesFor, levelLabel, streamLabel } from '../config/profileOptions'
import { EVENTS } from '../utils/eventsStore'
import { isTestAccount } from '../utils/testAccount'
import { sendVideoUploadMail } from '../utils/videoMailService'
import { sendDocketReminder } from '../utils/reminderService'
import { videoEventsOn } from '../utils/videoUploadService'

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
  treasurer: 'Treasurer',
  joint_treasurer: 'Joint Treasurer',
}

// Money belongs to three people: the treasurer, the joint treasurer and the
// super admin. The database enforces the same split (public.can_read_finance),
// so these lists only decide which tabs a role is shown.
const FINANCE_ROLES = ['super_admin', 'treasurer', 'joint_treasurer']
const CAN_VERIFY = FINANCE_ROLES
const CAN_SEND = ['super_admin', 'president', 'vice_president', 'treasurer', 'joint_treasurer', 'events', 'operations']
const CAN_MONEY = FINANCE_ROLES
const CAN_REPORTS = FINANCE_ROLES
// The audit names who approved what; the amounts in it stay with finance.
const CAN_AUDIT = ['super_admin', 'president', 'vice_president', ...FINANCE_ROLES]
const CAN_CHECK_IN = ['super_admin', 'president', 'vice_president', 'events', 'operations']
// Voiding a docket and taking a copy of the data out are the two actions the
// committee kept to itself. Voiding follows the finance split set on 14 December
// (treasurer, joint treasurer, super admin); the export stays with the super
// admin and the treasurer, which is what log_console_export enforces.
const CAN_VOID = ['super_admin', 'treasurer', 'joint_treasurer']
const CAN_EXPORT = ['super_admin', 'treasurer']
// The three reasons the committee actually gives for taking a docket off the
// list. Anything else is typed into the same box; the reason is never optional.
const VOID_REASON_PRESETS = ['Duplicate entry', 'Test entry', 'Registered by mistake']
// Filling in a docket's own details later: the committee, never money or status.
// console_update_docket enforces the same list and audits every change.
const CAN_EDIT_DOCKET = ['super_admin', 'president', 'vice_president', 'events', 'operations']
// The edition record: leadership only, since it changes what the whole site says.
const CAN_SETTINGS = ['super_admin', 'president', 'vice_president']
// The event list itself: the events team, plus leadership.
const CAN_EVENTS = ['super_admin', 'president', 'vice_president', 'events']

const TAB_TITLES = {
  registrations: 'Registrations',
  events: 'Events',
  money: 'Money',
  audit: 'Audit',
  finance: 'Finance',
  handles: 'Collection handles',
  collections: 'Collections',
  accounts: 'Accounts',
  volunteers: 'Volunteer logins',
  settings: 'Settings',
  eventlist: 'Event list',
  bell: 'Bell',
  sponsors: 'Sponsors',
  videos: 'Video uploads',
}

// How the committee thinks about the console: one dropdown, grouped, instead of
// fourteen buttons in a row. A tab missing from every group still shows up in
// More, so adding a section can never hide it.
const TAB_GROUPS = [
  { label: 'Registrations', tabs: ['registrations', 'accounts'] },
  { label: 'Money', tabs: ['money', 'finance', 'collections', 'handles'] },
  { label: 'Events', tabs: ['events', 'eventlist'] },
  { label: 'Communication', tabs: ['bell', 'sponsors', 'videos'] },
  { label: 'Team', tabs: ['volunteers'] },
  { label: 'Admin', tabs: ['audit', 'settings'] },
]

const sectionSelectStyle = {
  width: '100%',
  padding: '12px 40px 12px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.45)',
  background:
    '#1b1226 url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'8\'%3E%3Cpath d=\'M1 1l5 5 5-5\' fill=\'none\' stroke=\'%23C59B3C\' stroke-width=\'2\'/%3E%3C/svg%3E") no-repeat right 14px center',
  color: '#f3ecff',
  fontSize: '1rem',
  appearance: 'none',
  WebkitAppearance: 'none',
  cursor: 'pointer',
}


/** True below the phone breakpoint, where a wide table cannot be read. */
function useNarrow(breakpoint = 720) {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(`(max-width: ${breakpoint}px)`).matches : false)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`)
    const onChange = (e) => setNarrow(e.matches)
    mq.addEventListener('change', onChange)
    setNarrow(mq.matches)
    return () => mq.removeEventListener('change', onChange)
  }, [breakpoint])
  return narrow
}


/** A password field with an eye that shows what was typed, and hides again once cleared. */
function PasswordField({ value, onChange, placeholder, autoComplete }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!value) setShown(false)
  }, [value])
  return (
    <div style={{ position: 'relative' }}>
      <input
        style={{ ...input, paddingRight: '52px' }}
        type={shown ? 'text' : 'password'}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Hide the password' : 'Show the password'}
        aria-pressed={shown}
        style={{
          position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)',
          background: 'none', border: 'none', cursor: 'pointer', padding: '8px 10px',
          color: shown ? '#F5D77F' : '#8d81a0', fontSize: '0.9rem', lineHeight: 1,
        }}
      >
        {shown ? '\u25C9' : '\u25CB'}
      </button>
    </div>
  )
}

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? `\u20b9${n.toLocaleString('en-IN')}` : '\u2014'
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

const chipStyle = {
  display: 'inline-block',
  padding: '3px 9px',
  borderRadius: '999px',
  border: '1px solid rgba(255,255,255,0.16)',
  fontSize: '0.68rem',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
}

const card = {
  background: 'rgba(31,14,44,0.92)',
  border: '1px solid rgba(197,155,60,0.35)',
  borderRadius: '18px',
  padding: '22px',
}

export default function AdminConsolePage() {
  const [session, setSession] = useState(() => loadSession())
  const [role, setRole] = useState(null)
  const isNarrow = useNarrow()
  const [registrations, setRegistrations] = useState([])
  const [payments, setPayments] = useState([])
  const [itemsByDocket, setItemsByDocket] = useState({})
  const [roles, setRoles] = useState([])
  const [activity, setActivity] = useState({})
  const [busy, setBusy] = useState(false)
  const [recoveryToken, setRecoveryToken] = useState('')
  const [newPassword, setNewPasswordValue] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('registrations')

  // The test delegate has no business here: a session for it is dropped on
  // sight, whatever path it arrived by.
  useEffect(() => {
    if (session && isTestAccount(session.email)) {
      signOut(session).catch(() => {})
      setSession(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])
  const [detail, setDetail] = useState(null)

  // Back, on a phone or in the browser, walks one console screen at a time
  // instead of leaving the console. Each screen the volunteer opens is a history
  // entry; popstate puts the screen that entry describes back on the page.
  const pushConsoleState = (next) => {
    try {
      window.history.pushState({ console: true, tab, ...next }, '')
    } catch {
      /* a browser that refuses history still works, it just cannot go back */
    }
  }

  const closeDetail = () => {
    const state = window.history.state
    if (state && state.console === true && state.detailRegId) {
      // Step back to the list entry rather than replacing it, so the list is
      // still there if they press back again.
      window.history.back()
      return
    }
    setDetail(null)
  }

  useEffect(() => {
    if (!session) return undefined
    // The entry the console opened on is labelled, so a docket opened from it
    // has somewhere to go back to.
    try {
      if (!window.history.state || window.history.state.console !== true) {
        window.history.replaceState({ console: true, tab: 'registrations', detailRegId: null }, '')
      }
    } catch {
      /* history refused: the console still works, only Back cannot undo it */
    }
    const onPop = (event) => {
      const state = event.state
      if (!state || state.console !== true) {
        setDetail(null)
        return
      }
      setTab(state.tab || 'registrations')
      if (state.detailRegId) {
        const row = registrations.find((entry) => entry.reg_id === state.detailRegId)
        if (row) setDetail(row)
      } else {
        setDetail(null)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [session, registrations])
  const [proofUrl, setProofUrl] = useState('')
  // The nightly move deletes the Supabase object once the Drive copy is a day old;
  // the picture then fails to load and the panel shows the Drive link instead.
  const [proofGone, setProofGone] = useState(false)
  const [passPreview, setPassPreview] = useState(null)
  const [passLink, setPassLink] = useState('')
  const [driveLink, setDriveLink] = useState('')
  const [actionBusy, setActionBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [handles, setHandles] = useState({ slots: [], usable_count: 0, missing_handles: [] })
  const [handlesBusy, setHandlesBusy] = useState('')
  const [report, setReport] = useState(null)
  const [reportBusy, setReportBusy] = useState(false)
  const [eventDraft, setEventDraft] = useState({})
  const [eventBusy, setEventBusy] = useState('')
  const [eventLog, setEventLog] = useState([])
  const [audit, setAudit] = useState({ people: [], recent: [] })
  const [consoleLog, setConsoleLog] = useState([])
  const [voidReason, setVoidReason] = useState('')
  // The reminder button: one press asks, the second press mails.
  const [reminderConfirm, setReminderConfirm] = useState(false)
  const [reminderMsg, setReminderMsg] = useState(null)
  // Filling in what the spot counter skipped: the fields a delegate would have
  // typed, never money.
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState(null)
  const [editBusy, setEditBusy] = useState(false)
  const [editError, setEditError] = useState('')
  // What the one Send button will mail: the receipt, the pass, or both.
  const [mailTicks, setMailTicks] = useState({ receipt: false, pass: false })
  const [voidConfirm, setVoidConfirm] = useState(false)
  // The list's own delete: the row the panel is about, its reason, and whether
  // the second press has happened yet.
  const [voidRow, setVoidRow] = useState(null)
  const [rowVoidReason, setRowVoidReason] = useState('')
  const [rowVoidConfirm, setRowVoidConfirm] = useState(false)
  const [rowVoidError, setRowVoidError] = useState('')
  const [exportBusy, setExportBusy] = useState('')
  const [finance, setFinance] = useState(null)
  const [auditFrom, setAuditFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  })
  const [auditTo, setAuditTo] = useState(() => new Date().toISOString().slice(0, 10))

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')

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
        setPayments(await fetchPayments(fresh.access_token))
      } catch {
        setPayments([])
      }
      try {
        setItemsByDocket(await fetchRegistrationItems(fresh.access_token, rows.map((row) => row.reg_id)))
      } catch {
        setItemsByDocket({})
      }
      if (myRole.role === 'super_admin') {
        setRoles(await fetchRoles(fresh.access_token))
        try {
          const rows = await accountActivity(fresh.access_token)
          setActivity(Object.fromEntries(rows.map((r) => [String(r.email || '').toLowerCase(), r])))
        } catch {
          setActivity({})
        }
      }
      try {
        setHandles(await collectionHandles(fresh.access_token))
      } catch {
        setHandles({ slots: [], usable_count: 0, missing_handles: [] })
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
      try {
        setConsoleLog(await fetchConsoleAudit(fresh.access_token))
      } catch {
        setConsoleLog([])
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

  // Two ways in: the password the committee member already holds, or a code
  // mailed to the address the super admin added. The password path exists
  // because an account on a domain that cannot receive mail (qa-console) would
  // otherwise have no way in at all. The session is kept in the browser, so a
  // member signs in once per device, not once a day.
  useEffect(() => {
    const token = readRecoveryToken()
    if (token) setRecoveryToken(token)
  }, [])

  const handleSignIn = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (!password) {
        setError('Enter your password. If you have not set one, use the link below and we will mail you a link to set it.')
        return
      }
      const next = await signIn(email.trim().toLowerCase(), password)
      setPassword('')
      setSession(next)
      await load(next)
    } catch (err) {
      const c = (err && err.code) || ''
      if (c === 'otp_expired') setError('That code has expired. Ask for a new one.')
      else if (c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit') setError('A code went out moments ago. Wait a minute.')
      else setError((err && err.message) || 'Sign-in failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleForgotPassword = async () => {
    setError('')
    setNotice('')
    if (!email.trim()) {
      setError('Type your email above first, then ask for the link.')
      return
    }
    setBusy(true)
    try {
      await requestPasswordReset(email.trim().toLowerCase())
      setNotice('If that address has a console account, a link to set a password is on its way. It works once, and it expires.')
    } catch (err) {
      setError((err && err.message) || 'Could not send the link.')
    } finally {
      setBusy(false)
    }
  }

  // The recovery link lands back here with a token in the hash. With it the
  // member sets a password; without it the page is the ordinary sign-in.
  const handleSetPassword = async (event) => {
    event.preventDefault()
    setError('')
    if (newPassword.length < 8) {
      setError('Use at least eight characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await setNewPassword(recoveryToken, newPassword)
      setNewPasswordValue('')
      setConfirmPassword('')
      setRecoveryToken('')
      if (typeof window !== 'undefined' && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname)
      }
      setNotice('Password set. Sign in with it now.')
    } catch (err) {
      setError((err && err.message) || 'Could not set the password.')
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
    setActivity({})
    setNotice('Signed out.')
  }


  // A voided docket has left the working lists. It is not gone: the row, the
  // money and the reason stay, and the finance CSV carries them.
  const liveRows = useMemo(() => registrations.filter((row) => !isVoided(row)), [registrations])
  const voidedRows = useMemo(() => registrations.filter((row) => isVoided(row)), [registrations])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return liveRows
    return liveRows.filter((row) =>
      [row.reg_id, row.lead_name, row.email, row.college, row.event_title, row.team_name, row.phone, row.transaction_ref, row.utr, row.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    )
  }, [liveRows, query])

  // Money is what the committee has actually approved: the sum of verified
  // payment rows. A docket approved without a row gets one from the approval
  // function itself, so nothing is missed.
  const paidByDocket = useMemo(() => {
    const map = new Map()
    ;(payments || []).forEach((p) => {
      if (String(p.status) !== 'Verified') return
      map.set(p.reg_id, (map.get(p.reg_id) || 0) + (Number(p.amount) || 0))
    })
    return map
  }, [payments])

  const totals = useMemo(() => {
    // What was approved, from the payment rows. If those cannot be read, fall
    // back to the docket totals rather than showing nothing: a finance figure
    // that silently disappears cannot be told apart from "no money came in".
    const fromPayments = visible.reduce((sum, row) => sum + (paidByDocket.get(row.reg_id) || 0), 0)
    const fromDockets = visible.reduce((sum, row) => {
      const status = String(row.status || '').toLowerCase()
      const paid = status.includes('verified') || status.includes('confirmed')
      return sum + (paid ? Number(row.payable_amount) || 0 : 0)
    }, 0)
    const collected = fromPayments > 0 ? fromPayments : fromDockets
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

  if (!session && recoveryToken) {
    return pageShell(
      <div style={{ ...card, maxWidth: '440px', margin: '60px auto' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
          YUKTI '27
        </div>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '6px' }}>Set a password</h1>
        <p style={{ color: '#b9aecb', fontSize: '0.88rem', marginBottom: '20px' }}>
          Choose the password you will sign in with. Eight characters or more.
        </p>
        <form onSubmit={handleSetPassword} style={{ display: 'grid', gap: '12px' }}>
          <PasswordField value={newPassword} onChange={(e) => setNewPasswordValue(e.target.value)} placeholder="New password" autoComplete="new-password" />
          <PasswordField value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Same password again" autoComplete="new-password" />
          <button style={button} type="submit" disabled={busy}>{busy ? 'Working\u2026' : 'Set the password'}</button>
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
          Sign in to the YUKTI '27 committee console.
        </p>
        <form onSubmit={handleSignIn} style={{ display: 'grid', gap: '12px' }}>
          <input style={input} type="email" placeholder="College email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          <PasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
          />
          <button style={button} type="submit" disabled={busy}>
            {busy ? 'Working\u2026' : 'Sign in'}
          </button>
        </form>
        <button
          type="button"
          onClick={handleForgotPassword}
          disabled={busy}
          style={{ background: 'none', border: 'none', color: '#C59B3C', fontSize: '0.84rem', marginTop: '14px', cursor: 'pointer', padding: 0, textAlign: 'left', whiteSpace: 'normal', lineHeight: 1.5, maxWidth: '100%' }}
        >
          Forgot your password, or never set one? Mail me a link to set it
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

  const sendTicked = async () => {
    if (!detail) return
    if (!mailTicks.receipt && !mailTicks.pass) return
    setActionBusy('mail')
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const out = await mailDocuments(detail.reg_id, mailTicks, fresh.access_token, detail.email)
      if (out.sent) {
        setActionNotice(
          out.passAlready
            ? `Mailed the receipt to ${out.to}. The pass went out earlier and is never mailed twice.`
            : `Mailed ${out.count === 2 ? 'the pass and the receipt' : mailTicks.pass ? 'the pass' : 'the receipt'} to ${out.to}.`,
        )
        setMailTicks({ receipt: false, pass: false })
        await refresh()
      } else {
        setActionError(
          out.reason === 'already_sent'
            ? 'The pass was already mailed once; the database only lets it go once.'
            : `The mail did not go (${out.reason}). Nothing was marked as sent.`,
        )
      }
    } catch (err) {
      setActionError(err.message)
    } finally {
      setActionBusy('')
    }
  }

  const openEdit = (row) => {
    setEditError('')
    setEditForm({
      lead_name: row.lead_name || '',
      email: row.email || '',
      phone: row.phone || '',
      college: row.college || '',
      team_name: row.team_name || '',
      team_members: row.team_members || '',
      level: row.level || '',
      stream: row.stream || '',
      course: row.course || '',
    })
    setEditOpen(true)
  }

  // The reminder mail: the same one the 24-hour cron sends, on demand. Two
  // presses, because a delegate who gets this twice reads it as a broken site.
  const doSendReminder = async (row) => {
    if (!row) return
    setActionBusy('reminder')
    setActionError('')
    setActionNotice('')
    setReminderMsg(null)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const out = await sendDocketReminder(row.reg_id, fresh.access_token)
      if (out.ok) {
        setReminderConfirm(false)
        setReminderMsg({ ok: true, text: `Reminder mailed to ${out.to || row.email}.` })
      } else if (out.reason === 'too_soon') {
        setReminderConfirm(false)
        setReminderMsg({ ok: false, text: 'A reminder for this docket went out in the last ten minutes. Nothing was sent.' })
      } else if (out.reason === 'not_pending') {
        setReminderConfirm(false)
        setReminderMsg({ ok: false, text: 'This docket has nothing pending, so no reminder went out.' })
      } else if (out.reason === 'committee_only') {
        setReminderMsg({ ok: false, text: 'This account cannot mail delegates. Ask the super admin for a committee role.' })
      } else {
        setReminderMsg({ ok: false, text: `The reminder did not go (${out.reason}). Nothing was marked as sent.` })
      }
    } catch (err) {
      setReminderMsg({ ok: false, text: err.message || 'The reminder did not go.' })
    } finally {
      setActionBusy('')
    }
  }

  const saveEdit = async () => {
    if (!editForm || !detail) return
    setEditBusy(true)
    setEditError('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const out = await updateDocketDetails(detail.reg_id, editForm, role?.display_name || session?.email || '', fresh.access_token)
      if (!out || out.changed === 0) {
        setActionNotice('Nothing changed.')
        setEditOpen(false)
        return
      }
      setActionNotice('Details saved. The audit tab has the before and after.')
      setEditOpen(false)
      await refresh()
      setDetail((prev) => (prev ? { ...prev, ...editForm } : prev))
    } catch (err) {
      setEditError(err.message)
    } finally {
      setEditBusy(false)
    }
  }

  const openRow = async (row) => {
    pushConsoleState({ detailRegId: row.reg_id })
    setDetail(row)
    setVoidReason('')
    setVoidConfirm(false)
    setReminderConfirm(false)
    setReminderMsg(null)
    setProofUrl('')
    setProofGone(false)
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
        setPayments(await fetchPayments(fresh.access_token))
      } catch {
        setPayments([])
      }
      try {
        setItemsByDocket(await fetchRegistrationItems(fresh.access_token, rows.map((r) => r.reg_id)))
      } catch {
        /* keep the rosters already loaded */
      }
      // Roles change outside this page (accounts added or removed in the
      // database), so a refresh reloads them too; otherwise the Accounts tab
      // keeps showing whoever was there when the page opened.
      try {
        setRoles(await fetchRoles(fresh.access_token))
      } catch {
        /* keep the accounts already loaded */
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
        method: fresh.payment_method || (fresh.payment_proof_path ? 'UPI' : ''),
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
        // One folder for every proof, named by reference ID: no per-team and no
        // per-event folders.
        const folder = "YUKTI '27/Payments"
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
      const wasVerified = String(row.status || '') === 'Payment Verified & Confirmed'
      await verifyPaymentRpc(row.reg_id, fresh.access_token)

      // Meltyrag and Riff Rumbles take a round 1 video, and approval is what
      // opens the box. The delegate hears about it the moment the payment is
      // approved, with a link back to their own profile.
      const videoIds = videoEventsOn(itemsByDocket[row.reg_id] || [])
      if (videoIds.length && !wasVerified) {
        const mail = await sendVideoUploadMail({
          row,
          items: itemsByDocket[row.reg_id] || [],
          token: fresh.access_token,
        }).catch(() => ({ sent: false, reason: 'network_error' }))
        setActionNotice(
          mail.sent
            ? `Verified. The upload link is on its way to ${mail.to}.`
            : 'Verified. The upload mail did not go out; open the Video uploads tab and send it again.'
        )
      }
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
    let started = null
    try {
      const fresh = (await ensureFreshSession(session)) || session
      // Issuing the pass is the only part the operator waits on. The PDF and the
      // mail finish behind the screen, so the button comes back at once.
      started = await startPassSend(row.reg_id, fresh.access_token, row.email)
    } catch (err) {
      setActionError(err.message || 'Could not send the pass.')
      setActionBusy('')
      return null
    }
    setActionBusy('')
    setActionNotice(`Pass ready for ${started.target || row.email}. Mailing it now\u2026`)
    try {
      const result = await started.done
      if (result.sent) {
        setActionNotice(`Pass mailed to ${(result.pass && result.pass.email) || started.target || row.email}.`)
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

  /* ── void and export: the two actions that leave a record ───── */

  const actorName = role?.display_name || session?.email || ''

  const reloadConsoleLog = async (token) => {
    try {
      setConsoleLog(await fetchConsoleAudit(token || session?.access_token))
    } catch {
      /* the list keeps what it already had */
    }
  }

  const doVoid = async (row) => {
    setError('')
    setNotice('')
    if (!String(voidReason).trim()) {
      setError('Say why this docket is being voided. That line goes on the record.')
      return
    }
    setActionBusy('void')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await voidDocket(row.reg_id, String(voidReason).trim(), actorName, fresh.access_token)
      setNotice(`${result.code || row.reg_id} voided. It is out of the lists and its pass no longer opens the gate. The money line stays in the finance CSV, marked Voided.`)
      setVoidReason('')
      setVoidConfirm(false)
      setDetail(null)
      await refresh()
      // The money summary is a separate read, and a void moves money out of
      // collected, so it is fetched again here or the cards keep the old total.
      try {
        setFinance(await financeSummary(fresh.access_token))
      } catch {
        /* the cards keep the last summary */
      }
      await reloadConsoleLog(fresh.access_token)
    } catch (err) {
      setError(err.message || 'The void did not go through.')
    } finally {
      setActionBusy('')
    }
  }

  /* ── delete from the row: the same void, asked for on the list ── */

  const openVoidForRow = (row) => {
    setError('')
    setNotice('')
    setVoidRow(row)
    setRowVoidReason('')
    setRowVoidConfirm(false)
    setRowVoidError('')
  }

  const closeVoidForRow = () => {
    if (actionBusy === 'void') return
    setVoidRow(null)
    setRowVoidReason('')
    setRowVoidConfirm(false)
    setRowVoidError('')
  }

  // The same database function the docket panel calls. The row goes out of the
  // list the moment the void lands, without a reload, and the money cards and
  // the audit line follow behind it.
  const voidFromList = async () => {
    const row = voidRow
    if (!row) return
    const reason = String(rowVoidReason).trim()
    if (!reason) {
      setRowVoidError('Say why this docket is being deleted. That line goes on the record.')
      return
    }
    setRowVoidError('')
    setActionBusy('void')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await voidDocket(row.reg_id, reason, actorName, fresh.access_token)
      setRegistrations((prev) => prev.filter((r) => r.reg_id !== row.reg_id))
      setNotice(`${result.code || row.reg_id} deleted: it is out of the lists and its pass no longer opens the gate. The row stays, with your name and that reason on it, and the money line stays in the finance CSV, marked Voided.`)
      setVoidRow(null)
      setRowVoidReason('')
      setRowVoidConfirm(false)
      // The money summary is a separate read, and a void moves money out of
      // collected, so it is fetched again or the cards keep the old total.
      try {
        setFinance(await financeSummary(fresh.access_token))
      } catch {
        /* the cards keep the last summary */
      }
      await reloadConsoleLog(fresh.access_token)
    } catch (err) {
      setRowVoidError(err.message || 'The docket was not deleted.')
    } finally {
      setActionBusy('')
    }
  }

  const runExport = async (kind) => {
    setError('')
    setNotice('')
    setExportBusy(kind)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const built = kind === 'entries'
        ? entriesCsv(liveRows, itemsByDocket)
        : financeCsv(registrations, itemsByDocket)
      // The audit line is written before the file is handed over: an export
      // that could not be recorded does not happen.
      await logExport(kind, built.rows, built.detail, actorName, fresh.access_token)
      downloadCsv(built.filename, built.csv)
      setNotice(`${built.filename} saved to this device: ${built.rows} ${kind === 'entries' ? 'dockets' : 'money rows'}. The download is written into the audit.`)
      await reloadConsoleLog(fresh.access_token)
    } catch (err) {
      setError(err.message || 'The export did not run.')
    } finally {
      setExportBusy('')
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
        const paid = paidByDocket.get(row.reg_id) || 0
        const docketTotal = Number(row.payable_amount) || Number(row.total_amount) || 0
        const share = docketTotal > 0 ? Math.min(value, (paid * value) / docketTotal) : 0
        entry.collected += share
        entry.dues += Math.max(0, value - share)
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
    const color = isVoided(row) ? '#ff9b9b' : verified ? '#9be3a8' : submitted ? '#F5D77F' : '#ffb4a2'
    return <span style={{ color, fontSize: '0.78rem' }}>{row.status || 'Pending Payment'}</span>
  }

  const rolesWith = (list) => (role && list.includes(role.role) ? true : false)

  const actionLabel = (entry) => {
    const detail = entry.detail || {}
    if (entry.action === 'void_docket') {
      const code = detail.code || entry.target || ''
      return `Voided ${code}${detail.amount ? ` \u00b7 \u20b9${Number(detail.amount).toLocaleString('en-IN')}` : ''}`
    }
    if (entry.action === 'export_entries') return `Took the entries CSV \u00b7 ${detail.rows || 0} rows`
    if (entry.action === 'export_finance') return `Took the finance CSV \u00b7 ${detail.rows || 0} rows`
    return entry.action
  }
  const tabs = [
    { id: 'registrations', show: true },
    { id: 'events', show: true },
    { id: 'money', show: rolesWith(CAN_MONEY) },
    { id: 'handles', show: rolesWith(CAN_MONEY) },
    { id: 'collections', show: rolesWith(CAN_MONEY) },
    { id: 'audit', show: rolesWith(CAN_AUDIT) },
    { id: 'finance', show: rolesWith(CAN_REPORTS) },
    { id: 'accounts', show: role?.role === 'super_admin' },
    { id: 'volunteers', show: ['super_admin', 'president', 'vice_president'].includes(role?.role) },
    { id: 'settings', show: rolesWith(CAN_SETTINGS) },
    { id: 'eventlist', show: rolesWith(CAN_EVENTS) },
    { id: 'bell', show: rolesWith(CAN_EVENTS) },
    { id: 'sponsors', show: rolesWith(CAN_EVENTS) },
    { id: 'videos', show: rolesWith(CAN_EVENTS) },
  ].filter((t) => t.show)

  // Only the groups this role can see, and never a tab left out of a group.
  const groupedTabs = (() => {
    const seen = new Set()
    const groups = TAB_GROUPS.map((g) => {
      const items = tabs.filter((t) => g.tabs.includes(t.id))
      items.forEach((t) => seen.add(t.id))
      return { label: g.label, items }
    }).filter((g) => g.items.length)
    const rest = tabs.filter((t) => !seen.has(t.id))
    if (rest.length) groups.push({ label: 'More', items: rest })
    return groups
  })()

  // A tab this role cannot see must never stay open: signing out of one account
  // and into another keeps the page mounted, and the last tab would otherwise
  // render its shell to the new account.
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'registrations'

  const showTotals = rolesWith(FINANCE_ROLES)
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
    {
      key: 'reg_id',
      label: 'Docket',
      render: (row) => (
        <>
          <strong>{row.reg_id}</strong>
          {Number(row.family_size) > 1 && (
            <div style={{ color: '#F5D77F', fontSize: '0.7rem', marginTop: '2px' }}>
              linked, {row.family_size} payments
            </div>
          )}
        </>
      ),
    },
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
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" style={{ ...ghostButton, padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => openRow(row)}>
            Open
          </button>
          {rolesWith(CAN_VOID) && !isVoided(row) && (
            <button
              type="button"
              style={{ ...ghostButton, padding: '6px 10px', fontSize: '0.78rem', borderColor: 'rgba(224,139,123,0.6)', color: '#ffb4a2' }}
              onClick={() => openVoidForRow(row)}
            >
              Delete
            </button>
          )}
        </div>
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
        <input style={{ ...input, height: '100%' }} placeholder="Search name, docket, event, college, reference, UTR" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
    </div>
  )

  const groupDockets = (rows) => {
    const groups = new Map()
    ;(rows || []).forEach((row) => {
      const root = row.root_reg_id || row.reg_id
      if (!groups.has(root)) groups.set(root, [])
      groups.get(root).push(row)
    })
    return [...groups.entries()].map(([root, groupRows]) => ({ root, rows: groupRows }))
  }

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
            {groupDockets(visible).map((group) => (
              <React.Fragment key={group.root}>
                {group.rows.length > 1 && (
                  <tr>
                    <td
                      colSpan={registrationColumns.length}
                      style={{ ...cell, background: 'rgba(197,155,60,0.09)', color: '#F5D77F', fontSize: '0.76rem', letterSpacing: '0.05em' }}
                    >
                      One delegate, {group.rows[0].lead_name || group.rows[0].email}, {group.rows.length} payments, pass {group.root}
                    </td>
                  </tr>
                )}
                {group.rows.map((row) => (
                  <tr key={row.id || row.reg_id}>
                    {registrationColumns.map((col) => <td key={col.key} style={cell}>{col.render(row)}</td>)}
                  </tr>
                ))}
              </React.Fragment>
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
    rounds: (event.rounds || []).map((r) => `${r.name || ''}${r.desc ? ` | ${r.desc}` : ''}`).join('\n'),
  }

  /** "Round 1: Name | description" per line, back into the shape the site renders. */
  const roundsFromText = (text) =>
    String(text || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, i) => {
        const [rawName, ...rest] = line.split('|')
        const name = rawName.trim()
        // "Session" is a label, not a numbered round: an event that runs as one
        // session says so, and the panel renders it without round numbering.
        if (/^session$/i.test(name)) return { name: 'Session', desc: rest.join('|').trim() }
        return { name: /^round\s*\d+/i.test(name) ? name : `Round ${i + 1}: ${name}`, desc: rest.join('|').trim() }
      })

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
    const roundsNow = JSON.stringify(event.rounds || [])
    const roundsDraft = JSON.stringify(roundsFromText(draft.rounds))
    if (roundsDraft !== roundsNow) fields.rounds = roundsFromText(draft.rounds)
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
                <label style={{ fontSize: '0.7rem', color: '#C59B3C', gridColumn: '1 / -1' }}>
                  Rounds — one per line, "Round 1: Name | what happens in it"
                  <textarea
                    value={draft.rounds}
                    disabled={!canEditEvents}
                    onChange={(e) => setDraftField(event, 'rounds', e.target.value)}
                    rows={Math.max(3, (draft.rounds || '').split('\n').length)}
                    style={{ ...fieldStyle, fontFamily: "'JetBrains Mono', monospace", fontSize: '0.76rem', lineHeight: 1.5, resize: 'vertical' }}
                  />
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

  /* ── the collection handles ─────────────────────────────────── */

  const handleSlots = handles.slots || []
  const slotFor = (handle) => handleSlots.find((s) => String(s.handle || '').toLowerCase() === String(handle || '').toLowerCase()) || null
  const holderOf = (handle) => {
    const slot = slotFor(handle)
    if (slot && slot.holder) return slot.holder
    return handle ? 'Not in the list any more' : 'No handle'
  }
  const usableSlots = handleSlots.filter((s) => s.usable)
  const currentSlot = handleSlots.find((s) => s.is_current && s.usable) || usableSlots[0] || null
  const nextSlot = (() => {
    if (!currentSlot) return usableSlots[0] || null
    const after = usableSlots.find((s) => Number(s.sort_order || 0) > Number(currentSlot.sort_order || 0))
    const pick = after || usableSlots.find((s) => s.id !== currentSlot.id) || null
    return pick
  })()
  const slotState = (slot) => {
    if (!slot.handle) return { label: 'No UPI ID yet', color: '#8d81a0' }
    if (!slot.is_active) return { label: 'Off', color: '#ffb4a2' }
    if (!slot.is_verified) return { label: 'Unverified', color: '#F5D77F' }
    return { label: 'In rotation', color: '#9be3a8' }
  }

  const saveHandleRow = async (slot, patch) => {
    if (!slot) return
    setHandlesBusy(slot.id)
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await saveHandle(slot.id, patch, fresh.access_token)
      setHandles(await collectionHandles(fresh.access_token))
      if (report) setReport(await collectionReport(fresh.access_token))
      setActionNotice('Saved.')
    } catch (err) {
      setActionError(err.message || 'Could not save the collection handle.')
    } finally {
      setHandlesBusy('')
    }
  }

  const moveRotationTo = async (slot) => {
    if (!slot) return
    setHandlesBusy(slot.id)
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await setCurrentHandle(slot.id, fresh.access_token)
      setHandles(await collectionHandles(fresh.access_token))
      if (report) setReport(await collectionReport(fresh.access_token))
      setActionNotice(`New dockets now pay into ${slot.handle}.`)
    } catch (err) {
      setActionError(err.message || 'Could not move the rotation.')
    } finally {
      setHandlesBusy('')
    }
  }

  const loadReport = async () => {
    setReportBusy(true)
    setActionError('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      setReport(await collectionReport(fresh.access_token))
    } catch (err) {
      setActionError(err.message || 'Could not load the collection report.')
    } finally {
      setReportBusy(false)
    }
  }

  const downloadCollections = async () => {
    setActionError('')
    try {
      const data = report || (await collectionReport((await ensureFreshSession(session))?.access_token))
      const built = collectionCsv(data.dockets, holderOf)
      downloadCsv(built.filename, built.csv)
      setActionNotice(`${built.filename} saved to this device: ${built.rows} dockets, one row each, with the account they were paid into.`)
    } catch (err) {
      setActionError(err.message || 'The report did not download.')
    }
  }

  const handleNumber = (slot, field, raw, cast) => {
    // Both caps are required: an empty box is a typo, not a request to clear it.
    if (raw === '') return
    const value = cast(raw)
    if (value !== null && (!Number.isFinite(value) || value < 0)) return
    const before = slot[field] === null || slot[field] === undefined ? null : Number(slot[field])
    if (before === value) return
    saveHandleRow(slot, { [field]: value })
  }

  const slotCard = (slot) => {
    const state = slotState(slot)
    const isCurrent = currentSlot && currentSlot.id === slot.id
    const isNext = !isCurrent && nextSlot && nextSlot.id === slot.id
    return (
      <div key={slot.id} style={{ ...card, padding: '16px', marginBottom: '12px', borderColor: isCurrent ? 'rgba(155,227,168,0.55)' : 'rgba(197,155,60,0.35)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ ...chipStyle, color: '#C59B3C', borderColor: 'rgba(197,155,60,0.5)' }}>{slot.sort_order || '—'}</span>
            <span style={{ fontSize: '1rem', fontWeight: 700 }}>{slot.holder || 'Unnamed slot'}</span>
            {isCurrent && <span style={{ ...chipStyle, color: '#9be3a8', borderColor: 'rgba(155,227,168,0.6)' }}>Taking new dockets</span>}
            {isNext && <span style={{ ...chipStyle, color: '#F5D77F', borderColor: 'rgba(245,215,127,0.5)' }}>Next in line</span>}
            <span style={{ ...chipStyle, color: state.color, borderColor: 'rgba(255,255,255,0.16)' }}>{state.label}</span>
          </div>
          <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.92rem', color: slot.handle ? '#F5D77F' : '#8d81a0', wordBreak: 'break-all' }}>
            {slot.handle || 'no UPI ID'}
          </div>
        </div>

        <div style={{ color: '#b9aecb', fontSize: '0.82rem', marginTop: '8px' }}>
          This round: <strong style={{ color: '#EDE6F5' }}>{slot.window_payments} of {slot.payment_cap} dockets</strong> ·{' '}
          <strong style={{ color: '#EDE6F5' }}>{money(slot.window_amount)} of {money(slot.amount_cap)}</strong>
          {' · '}taken on this handle so far: {money(slot.collected_amount)} in {slot.collected_count} {Number(slot.collected_count) === 1 ? 'payment' : 'payments'}
          {Number(slot.pending_count) > 0 ? ` · ${money(slot.pending_amount)} awaiting verification` : ''}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '14px' }}>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Holder
            <input
              defaultValue={slot.holder || ''}
              placeholder="Who owns this account"
              onBlur={(e) => e.target.value !== (slot.holder || '') && saveHandleRow(slot, { holder: e.target.value.trim() || null })}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            UPI ID
            <input
              defaultValue={slot.handle || ''}
              placeholder="name@bank"
              onBlur={(e) => e.target.value.trim() !== (slot.handle || '') && saveHandleRow(slot, { handle: e.target.value.trim().toLowerCase() || null })}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Payee name on the QR
            <input
              defaultValue={slot.member_name || ''}
              placeholder="YUKTI 27 TSM"
              onBlur={(e) => e.target.value !== (slot.member_name || '') && saveHandleRow(slot, { member_name: e.target.value.trim() || null })}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Dockets before it moves on
            <input
              type="number"
              min="1"
              defaultValue={slot.payment_cap}
              onBlur={(e) => handleNumber(slot, 'payment_cap', e.target.value, (v) => parseInt(v, 10))}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Amount before it moves on
            <input
              type="number"
              min="0"
              defaultValue={slot.amount_cap}
              onBlur={(e) => handleNumber(slot, 'amount_cap', e.target.value, (v) => Number(v))}
              style={fieldStyle}
            />
          </label>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginTop: '12px' }}>
          <label style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.82rem', color: '#b9aecb' }}>
            <input
              type="checkbox"
              checked={Boolean(slot.is_verified)}
              onChange={(e) => saveHandleRow(slot, { is_verified: e.target.checked })}
            />
            Verified: a real payment has landed on this UPI ID
          </label>
          <button type="button" disabled={handlesBusy === slot.id} style={ghostButton} onClick={() => saveHandleRow(slot, { is_active: !slot.is_active })}>
            {slot.is_active ? 'Take it out of the rotation' : 'Put it back in the rotation'}
          </button>
          {slot.handle && slot.is_verified && !isCurrent && (
            <button type="button" disabled={handlesBusy === slot.id} style={ghostButton} onClick={() => moveRotationTo(slot)}>
              Use this handle now
            </button>
          )}
        </div>
      </div>
    )
  }

  const handlesView = (
    <div>
      <div style={{ ...card, padding: '16px', marginBottom: '14px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>The rotation</div>
        <p style={{ color: '#b9aecb', fontSize: '0.86rem', margin: '0 0 6px' }}>
          New dockets pay into one handle at a time, in this order. A handle takes <strong style={{ color: '#EDE6F5' }}>15 dockets or ₹1,00,000</strong>, whichever
          comes first, and then the next slot that can take money takes over. Every docket still carries the payee name, its exact amount and its
          reference number in the UPI note and tr.
        </p>
        <p style={{ color: '#8d81a0', fontSize: '0.78rem', margin: 0 }}>
          A slot marked unverified is skipped: a handle nobody has proved with a real payment never sees a delegate's money. A docket already stamped
          keeps its handle unless that handle is switched off or unverified, in which case the next time the delegate opens the payment page it moves to
          the handle that works today.
        </p>
      </div>

      {currentSlot ? (
        <div style={{ ...card, padding: '16px', marginBottom: '14px', borderColor: 'rgba(155,227,168,0.5)' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>Where a new docket pays today</div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '1.05rem', color: '#F5D77F' }}>{currentSlot.handle}</span>
            <span style={{ color: '#b9aecb', fontSize: '0.86rem' }}>{currentSlot.holder || '—'}</span>
          </div>
          <div style={{ color: '#b9aecb', fontSize: '0.84rem', marginTop: '6px' }}>
            {currentSlot.window_payments} of {currentSlot.payment_cap} dockets · {money(currentSlot.window_amount)} of {money(currentSlot.amount_cap)} this round
            {nextSlot ? ` · next: ${nextSlot.holder || nextSlot.handle || 'empty slot'}` : ' · no other verified handle, so this one will start its count again'}
          </div>
          {usableSlots.length < 2 && (
            <div style={{ color: '#F5D77F', fontSize: '0.8rem', marginTop: '8px' }}>
              Only one verified handle right now. Add Kishore's or YUKTI's working UPI ID and tick Verified to spread the money across accounts.
            </div>
          )}
        </div>
      ) : (
        <div style={{ ...card, padding: '16px', marginBottom: '14px', borderColor: 'rgba(255,180,162,0.6)' }}>
          <div style={{ color: '#ffb4a2', fontSize: '0.9rem' }}>
            No verified handle is switched on, so a delegate cannot be shown a QR. Fill a slot below, tick Verified, and new dockets will pay into it.
          </div>
        </div>
      )}

      {handleSlots.length === 0 && (
        <div style={{ ...card, padding: '16px', color: '#b9aecb' }}>Could not read the handles. Reload the console.</div>
      )}
      {handleSlots.map(slotCard)}
    </div>
  )

  const reportDockets = report && Array.isArray(report.dockets) ? report.dockets : []
  const regById = new Map((registrations || []).map((row) => [row.reg_id, row]))
  const docketsFor = (handle) => reportDockets.filter((d) => String(d.handle || '').toLowerCase() === String(handle || '').toLowerCase())

  const accountCard = (slot) => {
    const rows = docketsFor(slot.handle)
    const collected = rows.filter((r) => String(r.status || '').toLowerCase().includes('verified'))
    return (
      <div key={`report-${slot.id}`} style={{ ...card, padding: '16px', marginBottom: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'baseline' }}>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 700 }}>{slot.holder || 'Unnamed slot'}</div>
            <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.85rem', color: '#F5D77F', wordBreak: 'break-all' }}>{slot.handle || 'no UPI ID'}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#9be3a8' }}>{money(slot.collected_amount)}</div>
            <div style={{ color: '#8d81a0', fontSize: '0.76rem' }}>{slot.collected_count} {Number(slot.collected_count) === 1 ? 'payment' : 'payments'} collected</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '10px', marginTop: '12px' }}>
          {[
            ['Dockets handed out', slot.assigned_count, '#EDE6F5'],
            ['Awaiting verification', slot.pending_count, '#F5D77F'],
            ['Pending amount', money(slot.pending_amount), '#F5D77F'],
            ['Last collected', slot.last_collected_at ? when(slot.last_collected_at) : '—', '#b9aecb'],
          ].map(([label, value, color]) => (
            <div key={`${slot.id}-${label}`} style={{ border: '1px solid rgba(197,155,60,0.22)', borderRadius: '12px', padding: '10px 12px' }}>
              <div style={{ fontSize: '0.64rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>{label}</div>
              <div style={{ fontSize: '0.98rem', color, marginTop: '2px' }}>{value}</div>
            </div>
          ))}
        </div>

        {rows.length === 0 ? (
          <div style={{ color: '#8d81a0', fontSize: '0.82rem', marginTop: '12px' }}>No docket has been sent to this account.</div>
        ) : (
          <div style={{ overflowX: 'auto', marginTop: '12px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr>
                  <th style={headCell}>Docket</th>
                  <th style={headCell}>Delegate</th>
                  <th style={headCell}>Amount</th>
                  <th style={headCell}>Status</th>
                  <th style={headCell}>Collected</th>
                  <th style={headCell}>Screenshot</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const verified = String(d.status || '').toLowerCase().includes('verified')
                  return (
                    <tr
                      key={`${slot.id}-${d.reg_id}`}
                      onClick={() => openRow(regById.get(d.reg_id) || { ...d, payable_amount: d.amount })}
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ ...cell, fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F' }}>{d.reg_id}</td>
                      <td style={cell}>{d.lead_name}{d.team_name ? <span style={{ color: '#8d81a0' }}> · {d.team_name}</span> : null}</td>
                      <td style={cell}>{money(d.amount)}</td>
                      <td style={{ ...cell, color: verified ? '#9be3a8' : '#F5D77F' }}>{d.status || 'Pending Payment'}</td>
                      <td style={cell}>{d.verified_at ? when(d.verified_at) : '—'}</td>
                      <td style={cell}>{d.has_proof ? 'On file' : verified ? 'Deleted at verification' : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ color: '#8d81a0', fontSize: '0.74rem', marginTop: '6px' }}>
              {collected.length} of {rows.length} collected. Tap a docket to open its screenshot and details.
            </div>
          </div>
        )}
      </div>
    )
  }

  const missingHandles = (handles.missing_handles || []).filter(Boolean)

  const collectionsView = (
    <div>
      <div style={{ ...card, padding: '16px', marginBottom: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>Who collected what</div>
            <p style={{ color: '#b9aecb', fontSize: '0.86rem', margin: 0 }}>
              One block per account. Put it beside that account's UPI statement: the amount and the docket reference in the note are what a payment is
              matched on, and the screenshot is opened from the docket itself.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" style={ghostButton} disabled={reportBusy} onClick={loadReport}>
              {reportBusy ? 'Reading\u2026' : 'Refresh'}
            </button>
            {rolesWith(CAN_EXPORT) && (
              <button type="button" style={ghostButton} disabled={reportBusy || !report} onClick={downloadCollections}>
                Download the collections CSV
              </button>
            )}
          </div>
        </div>
      </div>

      {!report && (
        <div style={{ ...card, padding: '16px', color: '#b9aecb' }}>
          {reportBusy ? 'Reading the collections\u2026' : 'Open this tab again to read the collections.'}
        </div>
      )}

      {report && handleSlots.map(accountCard)}

      {report && missingHandles.length > 0 && (
        <div style={{ ...card, padding: '16px', marginBottom: '12px', borderColor: 'rgba(255,180,162,0.45)' }}>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '4px' }}>Dockets on a handle that is not in the list</div>
          <p style={{ color: '#b9aecb', fontSize: '0.84rem', margin: '0 0 10px' }}>
            These were stamped before the rotation existed, or on a handle that has since been replaced. Their money is counted here so nothing goes
            missing from the report.
          </p>
          {missingHandles.map((handle) => {
            const rows = docketsFor(handle)
            const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
            const collectedTotal = rows
              .filter((r) => String(r.status || '').toLowerCase().includes('verified'))
              .reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
            return (
              <div key={`missing-${handle}`} style={{ borderTop: '1px solid rgba(197,155,60,0.2)', paddingTop: '10px', marginTop: '10px' }}>
                <div style={{ fontFamily: "'JetBrains Mono',monospace", color: '#ffb4a2', fontSize: '0.9rem' }}>{handle}</div>
                <div style={{ color: '#b9aecb', fontSize: '0.82rem' }}>
                  {rows.length} dockets · {money(collectedTotal)} collected of {money(total)} handed out
                </div>
                {rows.map((d) => (
                  <div key={`missing-${handle}-${d.reg_id}`} style={{ color: '#cbb9a0', fontSize: '0.8rem', marginTop: '4px' }}>
                    <span style={{ color: '#F5D77F' }}>{d.reg_id}</span> · {d.lead_name} · {money(d.amount)} · {d.status}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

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
              <div style={{ height: '12px', background: 'rgba(197,155,60,0.10)', borderRadius: '6px', marginTop: '4px', display: 'flex', overflow: 'hidden' }}>
                {value > 0 && <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #C59B3C, #F5D77F)' }} />}
                {pending > 0 && <div style={{ width: `${pendingPct}%`, height: '100%', background: 'rgba(197,155,60,0.42)' }} />}
              </div>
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
        {isNarrow ? (
          <div style={{ display: 'grid', gap: '12px' }}>
            {audit.people.length === 0 && (
              <div style={{ color: '#8d81a0', fontSize: '0.84rem' }}>Nothing reviewed in this range yet. Press Show after picking the dates.</div>
            )}
            {audit.people.map((p, index) => (
              <div key={`${p.person}-${index}`} style={{ border: '1px solid rgba(197,155,60,0.28)', borderRadius: '14px', padding: '14px 16px', background: 'rgba(12,6,26,0.5)' }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F5EDE0', wordBreak: 'break-word' }}>{p.person}</div>
                {[
                  ['Register no.', p.regno || '\u2014'],
                  ['Login', p.login],
                  ['Approved', p.approved],
                  ['Rejected', p.rejected],
                  ['Amount approved', money(p.amount)],
                ].map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '8px', fontSize: '0.84rem' }}>
                    <span style={{ color: '#8d81a0' }}>{label}</span>
                    <span style={{ color: '#E7DCF5', textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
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
        )}
      </div>

      <div style={{ ...card, marginBottom: '14px' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '6px' }}>Console actions</h2>
        <div style={{ color: '#8d81a0', fontSize: '0.78rem', marginBottom: '10px' }}>
          Every voided docket and every CSV taken out of the console, newest first.
        </div>
        {consoleLog.length === 0 && <div style={{ color: '#8d81a0', fontSize: '0.82rem' }}>Nothing voided or exported yet.</div>}
        <div style={{ display: 'grid', gap: '8px' }}>
          {consoleLog.map((entry) => (
            <div key={`${entry.at}-${entry.action}-${entry.target || ''}`} style={{ borderTop: '1px solid rgba(197,155,60,0.16)', paddingTop: '8px', fontSize: '0.84rem', color: '#b9aecb' }}>
              <span style={{ color: '#F5D77F' }}>{actionLabel(entry)}</span>
              {entry.detail && entry.detail.reason ? ` \u00b7 "${entry.detail.reason}"` : ''}
              <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                {entry.actor_name || entry.actor_email}
                {entry.actor_role ? ` (${ROLE_LABELS[entry.actor_role] || entry.actor_role})` : ''}{' \u00b7 '}{when(entry.at)}
              </div>
            </div>
          ))}
        </div>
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
      {rolesWith(CAN_EXPORT) && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
          <button type="button" style={ghostButton} disabled={exportBusy !== ''} onClick={() => runExport('finance')}>
            {exportBusy === 'finance' ? 'Building the file\u2026' : 'Download finance CSV'}
          </button>
          <span style={{ color: '#8d81a0', fontSize: '0.76rem' }}>
            Every money row, the voided ones included, with the same docket and delegate columns as the entries file.
          </span>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '14px' }}>
        {[
          ['Collected', finance?.totals?.collected, '#9be3a8'],
          ['Pending', finance?.totals?.pending, '#F5D77F'],
          ['Voided', finance?.totals?.voided, '#ff9b9b'],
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
          A docket sits here until someone looks at the screenshot. Verifying is what marks it paid and deletes the screenshot.
        </p>
        {awaiting.length === 0 ? (
          <p style={{ color: '#b9aecb' }}>Nothing waiting. Payments that arrive by UPI show up here.</p>
        ) : (
          awaiting.map((row) => (
            <div key={row.reg_id} style={{ borderTop: '1px solid rgba(197,155,60,0.18)', padding: '12px 0', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: '0.9rem' }}>{row.lead_name} &middot; <span style={{ color: '#a99cbb' }}>{row.reg_id}</span></div>
                <div style={{ color: '#cbb9a0', fontSize: '0.8rem' }}>
                  {money(row.payable_amount)} &middot; code {row.payment_code || '\u2014'}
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
        These are the accounts that can open this page. To add one, create the auth user in Supabase and give it a row here. Last sign-in comes from the auth user, so a dash means the account has never signed in.
      </p>
      {roles.length === 0 ? (
        <p style={{ color: '#b9aecb' }}>No roles yet.</p>
      ) : isNarrow ? (
        // A phone cannot scroll a six-column table sideways and stay readable,
        // so each account becomes a card: the email is the heading and every
        // other field is a label with its value under it.
        <div style={{ display: 'grid', gap: '12px' }}>
          {roles.map((row) => (
            <div key={row.email} style={{ border: '1px solid rgba(197,155,60,0.28)', borderRadius: '14px', padding: '14px 16px', background: 'rgba(12,6,26,0.5)' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F5EDE0', wordBreak: 'break-word' }}>{row.email}</div>
              {[
                ['Name', row.display_name || '\u2014'],
                ['Role', ROLE_LABELS[row.role] || row.role],
                ['Active', row.is_active === false ? 'No' : 'Yes'],
                ['Created', when(activity[String(row.email || '').toLowerCase()]?.created_at)],
                ['Last sign-in', when(activity[String(row.email || '').toLowerCase()]?.last_sign_in_at)],
              ].map(([label, value]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '8px', fontSize: '0.84rem' }}>
                  <span style={{ color: '#8d81a0' }}>{label}</span>
                  <span style={{ color: '#E7DCF5', textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr>
              <th style={headCell}>Email</th>
              <th style={headCell}>Name</th>
              <th style={headCell}>Role</th>
              <th style={headCell}>Active</th>
              <th style={headCell}>Created</th>
              <th style={headCell}>Last sign-in</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((row) => (
              <tr key={row.email}>
                <td style={cell}>{row.email}</td>
                <td style={cell}>{row.display_name || '\u2014'}</td>
                <td style={cell}>{ROLE_LABELS[row.role] || row.role}</td>
                <td style={cell}>{row.is_active === false ? 'No' : 'Yes'}</td>
                <td style={cell}>{when(activity[String(row.email || '').toLowerCase()]?.created_at)}</td>
                <td style={cell}>{when(activity[String(row.email || '').toLowerCase()]?.last_sign_in_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )

  const detailItems = detail ? (itemsByDocket[detail.reg_id] || []) : []

  // The drawer is rendered through a portal, straight into <body>. The console
  // page sits inside a wrapper that carries its own stacking context, so a
  // z-index here could never beat the site footer and the footer painted over
  // the panel: on a laptop the bottom buttons (Send pass) were unclickable.
  const drawer = detail && createPortal(
    (
    <div
      role="dialog"
      aria-label="Docket detail"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6,3,14,0.72)',
        // Above the site topbar (100) and footer (20) now that the portal puts
        // this outside the page wrapper's stacking context.
        zIndex: 140,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) closeDetail() }}
    >
      <div style={{ width: 'min(520px, 100%)', height: '100%', overflowY: 'auto', background: '#120a1e', borderLeft: '1px solid rgba(197,155,60,0.35)', padding: '22px 20px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '0.68rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C' }}>Docket</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{detail.reg_id}</div>
          </div>
          <button type="button" style={{ ...ghostButton, padding: '8px 14px' }} onClick={closeDetail}>Close</button>
        </div>

        <div style={{ ...card, padding: '16px 16px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '1rem' }}>{detail.lead_name}</div>
              <div style={{ color: '#cbb9a0', fontSize: '0.82rem' }}>{detail.college}{detail.academic_year ? ` \u00b7 ${detail.academic_year}` : ''}</div>
              {showTotals && (
                <div style={{ fontSize: '0.78rem', marginTop: '2px', color: detail.utr ? '#3ddc84' : '#e8a1a1' }}>
                  {detail.utr ? `UTR ${detail.utr}` : 'No UTR recorded for this docket'}
                </div>
              )}
              {[detail.level, detail.stream, detail.course].filter(Boolean).length > 0 && (
                <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                  {[
                    levelLabel(detail.level) || detail.level,
                    streamLabel(detail.level, detail.stream) || detail.stream,
                    detail.course,
                  ].filter(Boolean).join(' \u00b7 ')}
                </div>
              )}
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

        {showMoneyColumns && (
        <div style={{ ...card, padding: '16px', marginBottom: '12px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>Money</div>
          <div style={{ display: 'grid', gap: '4px', fontSize: '0.85rem', color: '#cbb9a0' }}>
            <div>Amount <strong style={{ color: '#f4eefc' }}>{money(detail.payable_amount)}</strong></div>
            <div>Method {detail.payment_method || '\u2014'}</div>
            <div>Code <span style={{ fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F' }}>{detail.payment_code || '\u2014'}</span></div>
            <div>
              Paid to <span style={{ fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F', wordBreak: 'break-all' }}>{detail.paid_to_handle || '\u2014'}</span>
              {slotFor(detail.paid_to_handle)?.holder ? ` \u00b7 ${slotFor(detail.paid_to_handle).holder}` : ''}
            </div>
            {slotFor(detail.paid_to_handle) ? (
              <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                On that account: {money(slotFor(detail.paid_to_handle).collected_amount)} collected in {slotFor(detail.paid_to_handle).collected_count}{' '}
                {Number(slotFor(detail.paid_to_handle).collected_count) === 1 ? 'payment' : 'payments'}
                {isVerified(detail) ? ' (this docket included)' : `; this docket's ${money(detail.payable_amount)} is not counted yet`}.
              </div>
            ) : null}
            {detail.verified_at && <div>Verified {when(detail.verified_at)} by {detail.verified_by || '\u2014'}</div>}
          </div>

          <div style={{ marginTop: '12px' }}>
            {proofUrl && !proofGone ? (
              <a href={proofUrl} target="_blank" rel="noreferrer">
                <img
                  src={proofUrl}
                  alt="Payment screenshot"
                  onError={() => setProofGone(true)}
                  style={{ width: '100%', borderRadius: '12px', border: '1px solid rgba(197,155,60,0.35)' }}
                />
              </a>
            ) : detail.proof_drive_url ? (
              <div style={{ color: '#cbb9a0', fontSize: '0.84rem', lineHeight: 1.5 }}>
                Screenshot archived to the committee&apos;s Drive
                {detail.proof_archived_at ? ` on ${when(detail.proof_archived_at)}` : ''}.{' '}
                <a href={detail.proof_drive_url} target="_blank" rel="noreferrer" style={{ color: '#C59B3C' }}>
                  Open in Drive
                </a>
              </div>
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
        )}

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
          {isVerified(detail) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
                Mail to the delegate
              </div>
              {[
                { key: 'receipt', label: 'Receipt' },
                { key: 'pass', label: 'Pass' },
              ].map((box) => (
                <label key={box.key} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(mailTicks[box.key])}
                    onChange={(e) => setMailTicks((prev) => ({ ...prev, [box.key]: e.target.checked }))}
                    style={{ width: '18px', height: '18px', accentColor: '#C59B3C' }}
                  />
                  <span style={{ color: '#cbb9a0', fontSize: '0.86rem' }}>{box.label}</span>
                </label>
              ))}
              <button
                type="button"
                style={{ ...ghostButton, width: '100%', marginTop: '8px' }}
                disabled={actionBusy === 'mail' || (!mailTicks.receipt && !mailTicks.pass)}
                onClick={sendTicked}
              >
                {actionBusy === 'mail'
                  ? 'Mailing\u2026'
                  : mailTicks.receipt && mailTicks.pass
                    ? 'Send 2 mails'
                    : mailTicks.pass
                      ? 'Send the pass'
                      : mailTicks.receipt
                        ? 'Send the receipt'
                        : 'Tick what to send'}
              </button>
            </div>
          )}

          {isVerified(detail) && rolesWith(CAN_CHECK_IN) && (
            <button type="button" style={ghostButton} disabled={actionBusy !== ''} onClick={() => doCheckIn(detail)}>
              {detail.checked_in_at ? 'Checked in already' : 'Mark checked in at the desk'}
            </button>
          )}

          {isVoided(detail) && (
            <div style={{ color: '#ffb4a2', fontSize: '0.82rem', borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '10px' }}>
              Voided {when(detail.voided_at)} by {detail.voided_by_name || detail.voided_by || 'the committee'}
              {detail.void_reason ? `: ${detail.void_reason}` : '.'}
              <div style={{ color: '#8d81a0', fontSize: '0.78rem', marginTop: '4px' }}>
                Out of every list, and its pass no longer opens the gate.
              </div>
            </div>
          )}

          {rolesWith(CAN_EDIT_DOCKET) && !isVoided(detail) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              {!editOpen ? (
                <>
                  <div style={{ color: '#b9aecb', fontSize: '0.78rem', lineHeight: 1.5, marginBottom: '8px' }}>
                    Fill in what the counter skipped: college, team, level, contact. Money and status are not touched here.
                  </div>
                  <button type="button" style={{ ...ghostButton, width: '100%' }} onClick={() => openEdit(detail)}>
                    Edit details
                  </button>
                </>
              ) : (
                <>
                  <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
                    Docket details
                  </div>
                  {[
                    { key: 'lead_name', label: 'Delegate name' },
                    { key: 'phone', label: 'Phone' },
                    { key: 'email', label: 'Email' },
                    { key: 'college', label: 'College' },
                    { key: 'team_name', label: 'Team name' },
                    { key: 'team_members', label: 'Team members (comma separated)' },
                  ].map((f) => (
                    <label key={f.key} style={{ display: 'block', marginBottom: '8px' }}>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>{f.label}</span>
                      <input
                        style={fieldStyle}
                        value={editForm?.[f.key] || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      />
                    </label>
                  ))}
                  <label style={{ display: 'block', marginBottom: '8px' }}>
                    <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>Level</span>
                    <select
                      style={fieldStyle}
                      value={editForm?.level || ''}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, level: e.target.value, stream: '', course: '' }))}
                    >
                      <option value="">Not set</option>
                      {LEVELS.map((l) => (
                        <option key={l.id} value={l.id}>{l.label}</option>
                      ))}
                    </select>
                  </label>
                  {editForm?.level ? (
                    <label style={{ display: 'block', marginBottom: '8px' }}>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>Stream</span>
                      <select
                        style={fieldStyle}
                        value={editForm?.stream || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, stream: e.target.value, course: '' }))}
                      >
                        <option value="">Not set</option>
                        {streamsFor(editForm.level).map((st) => (
                          <option key={st.id} value={st.id}>{st.label}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {editForm?.stream ? (
                    <label style={{ display: 'block', marginBottom: '8px' }}>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>Course</span>
                      <select
                        style={fieldStyle}
                        value={editForm?.course || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, course: e.target.value }))}
                      >
                        <option value="">Not set</option>
                        {coursesFor(editForm.stream).map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {editError && <div style={{ color: '#ffb4a2', fontSize: '0.8rem', marginTop: '6px' }}>{editError}</div>}
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                    <button type="button" style={{ ...button, flex: 1 }} disabled={editBusy} onClick={saveEdit}>
                      {editBusy ? 'Saving\u2026' : 'Save details'}
                    </button>
                    <button type="button" style={ghostButton} onClick={() => setEditOpen(false)} disabled={editBusy}>Cancel</button>
                  </div>
                </>
              )}
            </div>
          )}

          {!isVerified(detail) && !isVoided(detail) && rolesWith(CAN_SEND) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
                Payment reminder
              </div>
              <div style={{ color: '#b9aecb', fontSize: '0.78rem', lineHeight: 1.5, marginBottom: '8px' }}>
                Mails {detail.email || 'the delegate'} the pending-docket reminder: the same mail the 24-hour
                reminder sends, from the same address. Nothing goes out twice inside ten minutes.
              </div>
              {!reminderConfirm ? (
                <button
                  type="button"
                  style={{ ...ghostButton, width: '100%' }}
                  disabled={actionBusy !== ''}
                  onClick={() => { setReminderMsg(null); setReminderConfirm(true) }}
                >
                  Send email reminder
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    style={{ ...button, flex: 1 }}
                    disabled={actionBusy === 'reminder'}
                    onClick={() => doSendReminder(detail)}
                  >
                    {actionBusy === 'reminder' ? 'Mailing\u2026' : 'Yes, send it'}
                  </button>
                  <button type="button" style={ghostButton} disabled={actionBusy === 'reminder'} onClick={() => setReminderConfirm(false)}>
                    Cancel
                  </button>
                </div>
              )}
              {reminderMsg && (
                <div style={{ marginTop: '8px', fontSize: '0.8rem', color: reminderMsg.ok ? '#9be3a8' : '#ffb4a2' }}>
                  {reminderMsg.text}
                </div>
              )}
            </div>
          )}

          {rolesWith(CAN_VOID) && !isVoided(detail) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              <div style={{ color: '#b9aecb', fontSize: '0.78rem', lineHeight: 1.5, marginBottom: '8px' }}>
                Void this docket. It leaves every list and its pass stops opening the gate. The row stays,
                with your name and this reason on it, and the money line stays in the finance CSV.
              </div>
              <input
                style={fieldStyle}
                placeholder="Why is this docket being voided?"
                value={voidReason}
                onChange={(e) => { setVoidReason(e.target.value); setVoidConfirm(false) }}
              />
              {!voidConfirm ? (
                <button
                  type="button"
                  style={{ ...ghostButton, width: '100%', marginTop: '10px' }}
                  onClick={() => {
                    if (!String(voidReason).trim()) {
                      setActionError('Say why first. That line goes on the record.')
                      return
                    }
                    setActionError('')
                    setVoidConfirm(true)
                  }}
                >
                  Void this docket
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                  <button type="button" style={{ ...button, flex: 1 }} disabled={actionBusy === 'void'} onClick={() => doVoid(detail)}>
                    {actionBusy === 'void' ? 'Voiding\u2026' : 'Yes, void it'}
                  </button>
                  <button type="button" style={ghostButton} onClick={() => setVoidConfirm(false)}>Keep it</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
    ),
    document.body,
  )

  const voidRowItems = voidRow ? (itemsByDocket[voidRow.reg_id] || []) : []

  // The list's delete panel. Rendered through the same portal as the drawer, for
  // the same reason: the page wrapper's stacking context would otherwise let the
  // site footer paint over the buttons.
  const voidSheet = voidRow && createPortal(
    (
      <div
        role="dialog"
        aria-label="Delete docket"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(6,3,14,0.78)',
          zIndex: 160,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}
        onClick={(e) => { if (e.target === e.currentTarget) closeVoidForRow() }}
      >
        <div
          style={{
            width: 'min(440px, 100%)',
            maxHeight: '88vh',
            overflowY: 'auto',
            background: '#120a1e',
            border: '1px solid rgba(197,155,60,0.4)',
            borderRadius: '18px',
            padding: '20px 18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '0.66rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#ffb4a2' }}>Delete docket</div>
              <div style={{ fontSize: '1.02rem', fontWeight: 700, marginTop: '2px' }}>{voidRow.reg_id}</div>
              <div style={{ color: '#cbb9a0', fontSize: '0.82rem' }}>{voidRow.lead_name}</div>
            </div>
            <button
              type="button"
              style={{ ...ghostButton, padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={closeVoidForRow}
              disabled={actionBusy === 'void'}
            >
              Cancel
            </button>
          </div>

          <div
            style={{
              marginTop: '12px',
              padding: '12px 14px',
              borderRadius: '12px',
              border: '1px solid rgba(197,155,60,0.28)',
              background: 'rgba(255,255,255,0.03)',
              fontSize: '0.84rem',
              color: '#cbb9a0',
              display: 'grid',
              gap: '4px',
            }}
          >
            <div>{voidRowItems.length ? voidRowItems.map((item) => item.event_title).join(', ') : (voidRow.event_title || 'No arena recorded')}</div>
            <div>
              {showMoneyColumns ? <><strong style={{ color: '#f4eefc' }}>{money(voidRow.payable_amount)}</strong>{' \u00b7 '}</> : null}
              {voidRow.status || 'Status not set'}
            </div>
            <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>Received {when(voidRow.created_at)}</div>
          </div>

          <p style={{ color: '#b9aecb', fontSize: '0.8rem', lineHeight: 1.6, margin: '12px 0 10px' }}>
            It leaves every list and its pass stops opening the gate. Nothing is erased: the row stays with
            your name and this reason on it, and the money line stays in the finance CSV, marked Voided.
          </p>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
            {VOID_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                style={{
                  ...ghostButton,
                  padding: '7px 12px',
                  fontSize: '0.78rem',
                  ...(rowVoidReason === preset ? { background: 'rgba(197,155,60,0.18)' } : {}),
                }}
                onClick={() => { setRowVoidReason(preset); setRowVoidConfirm(false); setRowVoidError('') }}
              >
                {preset}
              </button>
            ))}
          </div>

          <input
            style={{ ...fieldStyle, width: '100%' }}
            placeholder="Why is this docket being deleted?"
            value={rowVoidReason}
            onChange={(e) => { setRowVoidReason(e.target.value); setRowVoidConfirm(false); setRowVoidError('') }}
          />

          {rowVoidError && <div style={{ color: '#ffb4a2', fontSize: '0.8rem', marginTop: '8px' }}>{rowVoidError}</div>}

          {!rowVoidConfirm ? (
            <button
              type="button"
              style={{
                ...button,
                width: '100%',
                marginTop: '12px',
                background: 'linear-gradient(180deg,#e08b7b,#b5543f)',
                borderColor: '#e08b7b',
                color: '#1F0E2C',
              }}
              disabled={actionBusy === 'void'}
              onClick={() => {
                if (!String(rowVoidReason).trim()) {
                  setRowVoidError('Say why first. That line goes on the record.')
                  return
                }
                setRowVoidError('')
                setRowVoidConfirm(true)
              }}
            >
              Delete this docket
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                style={{
                  ...button,
                  flex: 1,
                  minWidth: '140px',
                  background: 'linear-gradient(180deg,#e08b7b,#b5543f)',
                  borderColor: '#e08b7b',
                  color: '#1F0E2C',
                }}
                disabled={actionBusy === 'void'}
                onClick={voidFromList}
              >
                {actionBusy === 'void' ? 'Deleting\u2026' : 'Yes, delete it'}
              </button>
              <button
                type="button"
                style={{ ...ghostButton, flex: 1, minWidth: '120px' }}
                onClick={() => setRowVoidConfirm(false)}
                disabled={actionBusy === 'void'}
              >
                Keep it
              </button>
            </div>
          )}
        </div>
      </div>
    ),
    document.body,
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

      <div style={{ marginBottom: '16px', maxWidth: '440px' }}>
        <label
          htmlFor="console-section"
          style={{ display: 'block', fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}
        >
          Section
        </label>
        <select
          id="console-section"
          value={activeTab}
          onChange={(e) => {
            const next = e.target.value
            setTab(next)
            pushConsoleState({ tab: next, detailRegId: null })
            if (next === 'collections' && !report) loadReport()
          }}
          style={sectionSelectStyle}
        >
          {groupedTabs.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((t) => (
                <option key={t.id} value={t.id} style={{ background: '#1b1226', color: '#f3ecff' }}>
                  {TAB_TITLES[t.id]}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {error && <p style={{ color: '#ff9b9b', fontSize: '0.88rem', marginBottom: '12px' }}>{error}</p>}
import ConsoleEventList from '../components/ConsoleEventList'
import ConsoleBell from '../components/ConsoleBell'
import ConsoleSponsors from '../components/ConsoleSponsors'
import ConsoleVideoUploads from '../components/ConsoleVideoUploads'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  loadSession,
  ensureFreshSession,
  signOut,
  fetchMyRole,
  fetchRegistrations,
  fetchRegistrationItems,
  fetchRoles,
  signIn, requestPasswordReset, setNewPassword, readRecoveryToken } from '../utils/supabaseAuth'
import DelegatePassCard from '../components/DelegatePassCard'
import { verifyPaymentRpc, proofSignedUrl, recordPayment, forwardProofToDrive, fetchPayments } from '../utils/paymentProofService'
import { downloadPassPdf } from '../utils/passPdf'
import { fetchPassByCode, passUrl, startPassSend, checkInPass, mailDocuments } from '../utils/passService'
import { collectionHandles, collectionReport, saveHandle, setCurrentHandle } from '../utils/upiHandleService'
import { saveEvent, eventChanges, refreshEvents } from '../utils/eventAdminService'
import { auditSummary, financeSummary, accountActivity } from '../utils/reportsService'
import ConsoleVolunteerLogins from '../components/ConsoleVolunteerLogins'
import { entriesCsv, financeCsv, collectionCsv, downloadCsv, isVoided } from '../utils/consoleExport'
import { voidDocket, logExport, fetchConsoleAudit, updateDocketDetails } from '../utils/consoleAuditService'
import { LEVELS, streamsFor, coursesFor, levelLabel, streamLabel } from '../config/profileOptions'
import { EVENTS } from '../utils/eventsStore'
import { isTestAccount } from '../utils/testAccount'
import { sendVideoUploadMail } from '../utils/videoMailService'
import { sendDocketReminder } from '../utils/reminderService'
import { videoEventsOn } from '../utils/videoUploadService'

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
  treasurer: 'Treasurer',
  joint_treasurer: 'Joint Treasurer',
}

// Money belongs to three people: the treasurer, the joint treasurer and the
// super admin. The database enforces the same split (public.can_read_finance),
// so these lists only decide which tabs a role is shown.
const FINANCE_ROLES = ['super_admin', 'treasurer', 'joint_treasurer']
const CAN_VERIFY = FINANCE_ROLES
const CAN_SEND = ['super_admin', 'president', 'vice_president', 'treasurer', 'joint_treasurer', 'events', 'operations']
const CAN_MONEY = FINANCE_ROLES
const CAN_REPORTS = FINANCE_ROLES
// The audit names who approved what; the amounts in it stay with finance.
const CAN_AUDIT = ['super_admin', 'president', 'vice_president', ...FINANCE_ROLES]
const CAN_CHECK_IN = ['super_admin', 'president', 'vice_president', 'events', 'operations']
// Voiding a docket and taking a copy of the data out are the two actions the
// committee kept to itself. Voiding follows the finance split set on 14 December
// (treasurer, joint treasurer, super admin); the export stays with the super
// admin and the treasurer, which is what log_console_export enforces.
const CAN_VOID = ['super_admin', 'treasurer', 'joint_treasurer']
const CAN_EXPORT = ['super_admin', 'treasurer']
// The three reasons the committee actually gives for taking a docket off the
// list. Anything else is typed into the same box; the reason is never optional.
const VOID_REASON_PRESETS = ['Duplicate entry', 'Test entry', 'Registered by mistake']
// Filling in a docket's own details later: the committee, never money or status.
// console_update_docket enforces the same list and audits every change.
const CAN_EDIT_DOCKET = ['super_admin', 'president', 'vice_president', 'events', 'operations']
// The edition record: leadership only, since it changes what the whole site says.
const CAN_SETTINGS = ['super_admin', 'president', 'vice_president']
// The event list itself: the events team, plus leadership.
const CAN_EVENTS = ['super_admin', 'president', 'vice_president', 'events']

const TAB_TITLES = {
  registrations: 'Registrations',
  events: 'Events',
  money: 'Money',
  audit: 'Audit',
  finance: 'Finance',
  handles: 'Collection handles',
  collections: 'Collections',
  accounts: 'Accounts',
  volunteers: 'Volunteer logins',
  settings: 'Settings',
  eventlist: 'Event list',
  bell: 'Bell',
  sponsors: 'Sponsors',
  videos: 'Video uploads',
}

// How the committee thinks about the console: one dropdown, grouped, instead of
// fourteen buttons in a row. A tab missing from every group still shows up in
// More, so adding a section can never hide it.
const TAB_GROUPS = [
  { label: 'Registrations', tabs: ['registrations', 'accounts'] },
  { label: 'Money', tabs: ['money', 'finance', 'collections', 'handles'] },
  { label: 'Events', tabs: ['events', 'eventlist'] },
  { label: 'Communication', tabs: ['bell', 'sponsors', 'videos'] },
  { label: 'Team', tabs: ['volunteers'] },
  { label: 'Admin', tabs: ['audit', 'settings'] },
]

const sectionSelectStyle = {
  width: '100%',
  padding: '12px 40px 12px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.45)',
  background:
    '#1b1226 url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'12\' height=\'8\'%3E%3Cpath d=\'M1 1l5 5 5-5\' fill=\'none\' stroke=\'%23C59B3C\' stroke-width=\'2\'/%3E%3C/svg%3E") no-repeat right 14px center',
  color: '#f3ecff',
  fontSize: '1rem',
  appearance: 'none',
  WebkitAppearance: 'none',
  cursor: 'pointer',
}


/** True below the phone breakpoint, where a wide table cannot be read. */
function useNarrow(breakpoint = 720) {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(`(max-width: ${breakpoint}px)`).matches : false)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`)
    const onChange = (e) => setNarrow(e.matches)
    mq.addEventListener('change', onChange)
    setNarrow(mq.matches)
    return () => mq.removeEventListener('change', onChange)
  }, [breakpoint])
  return narrow
}


/** A password field with an eye that shows what was typed, and hides again once cleared. */
function PasswordField({ value, onChange, placeholder, autoComplete }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    if (!value) setShown(false)
  }, [value])
  return (
    <div style={{ position: 'relative' }}>
      <input
        style={{ ...input, paddingRight: '52px' }}
        type={shown ? 'text' : 'password'}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
      />
      <button
        type="button"
        onClick={() => setShown((v) => !v)}
        aria-label={shown ? 'Hide the password' : 'Show the password'}
        aria-pressed={shown}
        style={{
          position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)',
          background: 'none', border: 'none', cursor: 'pointer', padding: '8px 10px',
          color: shown ? '#F5D77F' : '#8d81a0', fontSize: '0.9rem', lineHeight: 1,
        }}
      >
        {shown ? '\u25C9' : '\u25CB'}
      </button>
    </div>
  )
}

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? `\u20b9${n.toLocaleString('en-IN')}` : '\u2014'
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

const chipStyle = {
  display: 'inline-block',
  padding: '3px 9px',
  borderRadius: '999px',
  border: '1px solid rgba(255,255,255,0.16)',
  fontSize: '0.68rem',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  whiteSpace: 'nowrap',
}

const card = {
  background: 'rgba(31,14,44,0.92)',
  border: '1px solid rgba(197,155,60,0.35)',
  borderRadius: '18px',
  padding: '22px',
}

export default function AdminConsolePage() {
  const [session, setSession] = useState(() => loadSession())
  const [role, setRole] = useState(null)
  const isNarrow = useNarrow()
  const [registrations, setRegistrations] = useState([])
  const [payments, setPayments] = useState([])
  const [itemsByDocket, setItemsByDocket] = useState({})
  const [roles, setRoles] = useState([])
  const [activity, setActivity] = useState({})
  const [busy, setBusy] = useState(false)
  const [recoveryToken, setRecoveryToken] = useState('')
  const [newPassword, setNewPasswordValue] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('registrations')

  // The test delegate has no business here: a session for it is dropped on
  // sight, whatever path it arrived by.
  useEffect(() => {
    if (session && isTestAccount(session.email)) {
      signOut(session).catch(() => {})
      setSession(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])
  const [detail, setDetail] = useState(null)

  // Back, on a phone or in the browser, walks one console screen at a time
  // instead of leaving the console. Each screen the volunteer opens is a history
  // entry; popstate puts the screen that entry describes back on the page.
  const pushConsoleState = (next) => {
    try {
      window.history.pushState({ console: true, tab, ...next }, '')
    } catch {
      /* a browser that refuses history still works, it just cannot go back */
    }
  }

  const closeDetail = () => {
    const state = window.history.state
    if (state && state.console === true && state.detailRegId) {
      // Step back to the list entry rather than replacing it, so the list is
      // still there if they press back again.
      window.history.back()
      return
    }
    setDetail(null)
  }

  useEffect(() => {
    if (!session) return undefined
    // The entry the console opened on is labelled, so a docket opened from it
    // has somewhere to go back to.
    try {
      if (!window.history.state || window.history.state.console !== true) {
        window.history.replaceState({ console: true, tab: 'registrations', detailRegId: null }, '')
      }
    } catch {
      /* history refused: the console still works, only Back cannot undo it */
    }
    const onPop = (event) => {
      const state = event.state
      if (!state || state.console !== true) {
        setDetail(null)
        return
      }
      setTab(state.tab || 'registrations')
      if (state.detailRegId) {
        const row = registrations.find((entry) => entry.reg_id === state.detailRegId)
        if (row) setDetail(row)
      } else {
        setDetail(null)
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [session, registrations])
  const [proofUrl, setProofUrl] = useState('')
  // The nightly move deletes the Supabase object once the Drive copy is a day old;
  // the picture then fails to load and the panel shows the Drive link instead.
  const [proofGone, setProofGone] = useState(false)
  const [passPreview, setPassPreview] = useState(null)
  const [passLink, setPassLink] = useState('')
  const [driveLink, setDriveLink] = useState('')
  const [actionBusy, setActionBusy] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')
  const [handles, setHandles] = useState({ slots: [], usable_count: 0, missing_handles: [] })
  const [handlesBusy, setHandlesBusy] = useState('')
  const [report, setReport] = useState(null)
  const [reportBusy, setReportBusy] = useState(false)
  const [eventDraft, setEventDraft] = useState({})
  const [eventBusy, setEventBusy] = useState('')
  const [eventLog, setEventLog] = useState([])
  const [audit, setAudit] = useState({ people: [], recent: [] })
  const [consoleLog, setConsoleLog] = useState([])
  const [voidReason, setVoidReason] = useState('')
  // The reminder button: one press asks, the second press mails.
  const [reminderConfirm, setReminderConfirm] = useState(false)
  const [reminderMsg, setReminderMsg] = useState(null)
  // Filling in what the spot counter skipped: the fields a delegate would have
  // typed, never money.
  const [editOpen, setEditOpen] = useState(false)
  const [editForm, setEditForm] = useState(null)
  const [editBusy, setEditBusy] = useState(false)
  const [editError, setEditError] = useState('')
  // What the one Send button will mail: the receipt, the pass, or both.
  const [mailTicks, setMailTicks] = useState({ receipt: false, pass: false })
  const [voidConfirm, setVoidConfirm] = useState(false)
  // The list's own delete: the row the panel is about, its reason, and whether
  // the second press has happened yet.
  const [voidRow, setVoidRow] = useState(null)
  const [rowVoidReason, setRowVoidReason] = useState('')
  const [rowVoidConfirm, setRowVoidConfirm] = useState(false)
  const [rowVoidError, setRowVoidError] = useState('')
  const [exportBusy, setExportBusy] = useState('')
  const [finance, setFinance] = useState(null)
  const [auditFrom, setAuditFrom] = useState(() => {
    const d = new Date()
    d.setDate(d.getDate() - 7)
    return d.toISOString().slice(0, 10)
  })
  const [auditTo, setAuditTo] = useState(() => new Date().toISOString().slice(0, 10))

  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')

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
        setPayments(await fetchPayments(fresh.access_token))
      } catch {
        setPayments([])
      }
      try {
        setItemsByDocket(await fetchRegistrationItems(fresh.access_token, rows.map((row) => row.reg_id)))
      } catch {
        setItemsByDocket({})
      }
      if (myRole.role === 'super_admin') {
        setRoles(await fetchRoles(fresh.access_token))
        try {
          const rows = await accountActivity(fresh.access_token)
          setActivity(Object.fromEntries(rows.map((r) => [String(r.email || '').toLowerCase(), r])))
        } catch {
          setActivity({})
        }
      }
      try {
        setHandles(await collectionHandles(fresh.access_token))
      } catch {
        setHandles({ slots: [], usable_count: 0, missing_handles: [] })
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
      try {
        setConsoleLog(await fetchConsoleAudit(fresh.access_token))
      } catch {
        setConsoleLog([])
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

  // Two ways in: the password the committee member already holds, or a code
  // mailed to the address the super admin added. The password path exists
  // because an account on a domain that cannot receive mail (qa-console) would
  // otherwise have no way in at all. The session is kept in the browser, so a
  // member signs in once per device, not once a day.
  useEffect(() => {
    const token = readRecoveryToken()
    if (token) setRecoveryToken(token)
  }, [])

  const handleSignIn = async (event) => {
    event.preventDefault()
    setError('')
    setNotice('')
    setBusy(true)
    try {
      if (!password) {
        setError('Enter your password. If you have not set one, use the link below and we will mail you a link to set it.')
        return
      }
      const next = await signIn(email.trim().toLowerCase(), password)
      setPassword('')
      setSession(next)
      await load(next)
    } catch (err) {
      const c = (err && err.code) || ''
      if (c === 'otp_expired') setError('That code has expired. Ask for a new one.')
      else if (c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit') setError('A code went out moments ago. Wait a minute.')
      else setError((err && err.message) || 'Sign-in failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleForgotPassword = async () => {
    setError('')
    setNotice('')
    if (!email.trim()) {
      setError('Type your email above first, then ask for the link.')
      return
    }
    setBusy(true)
    try {
      await requestPasswordReset(email.trim().toLowerCase())
      setNotice('If that address has a console account, a link to set a password is on its way. It works once, and it expires.')
    } catch (err) {
      setError((err && err.message) || 'Could not send the link.')
    } finally {
      setBusy(false)
    }
  }

  // The recovery link lands back here with a token in the hash. With it the
  // member sets a password; without it the page is the ordinary sign-in.
  const handleSetPassword = async (event) => {
    event.preventDefault()
    setError('')
    if (newPassword.length < 8) {
      setError('Use at least eight characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('The two passwords do not match.')
      return
    }
    setBusy(true)
    try {
      await setNewPassword(recoveryToken, newPassword)
      setNewPasswordValue('')
      setConfirmPassword('')
      setRecoveryToken('')
      if (typeof window !== 'undefined' && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname)
      }
      setNotice('Password set. Sign in with it now.')
    } catch (err) {
      setError((err && err.message) || 'Could not set the password.')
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
    setActivity({})
    setNotice('Signed out.')
  }


  // A voided docket has left the working lists. It is not gone: the row, the
  // money and the reason stay, and the finance CSV carries them.
  const liveRows = useMemo(() => registrations.filter((row) => !isVoided(row)), [registrations])
  const voidedRows = useMemo(() => registrations.filter((row) => isVoided(row)), [registrations])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return liveRows
    return liveRows.filter((row) =>
      [row.reg_id, row.lead_name, row.email, row.college, row.event_title, row.team_name, row.phone, row.transaction_ref, row.utr, row.status]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    )
  }, [liveRows, query])

  // Money is what the committee has actually approved: the sum of verified
  // payment rows. A docket approved without a row gets one from the approval
  // function itself, so nothing is missed.
  const paidByDocket = useMemo(() => {
    const map = new Map()
    ;(payments || []).forEach((p) => {
      if (String(p.status) !== 'Verified') return
      map.set(p.reg_id, (map.get(p.reg_id) || 0) + (Number(p.amount) || 0))
    })
    return map
  }, [payments])

  const totals = useMemo(() => {
    // What was approved, from the payment rows. If those cannot be read, fall
    // back to the docket totals rather than showing nothing: a finance figure
    // that silently disappears cannot be told apart from "no money came in".
    const fromPayments = visible.reduce((sum, row) => sum + (paidByDocket.get(row.reg_id) || 0), 0)
    const fromDockets = visible.reduce((sum, row) => {
      const status = String(row.status || '').toLowerCase()
      const paid = status.includes('verified') || status.includes('confirmed')
      return sum + (paid ? Number(row.payable_amount) || 0 : 0)
    }, 0)
    const collected = fromPayments > 0 ? fromPayments : fromDockets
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

  if (!session && recoveryToken) {
    return pageShell(
      <div style={{ ...card, maxWidth: '440px', margin: '60px auto' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
          YUKTI '27
        </div>
        <h1 style={{ fontSize: '1.5rem', marginBottom: '6px' }}>Set a password</h1>
        <p style={{ color: '#b9aecb', fontSize: '0.88rem', marginBottom: '20px' }}>
          Choose the password you will sign in with. Eight characters or more.
        </p>
        <form onSubmit={handleSetPassword} style={{ display: 'grid', gap: '12px' }}>
          <PasswordField value={newPassword} onChange={(e) => setNewPasswordValue(e.target.value)} placeholder="New password" autoComplete="new-password" />
          <PasswordField value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Same password again" autoComplete="new-password" />
          <button style={button} type="submit" disabled={busy}>{busy ? 'Working\u2026' : 'Set the password'}</button>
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
          Sign in to the YUKTI '27 committee console.
        </p>
        <form onSubmit={handleSignIn} style={{ display: 'grid', gap: '12px' }}>
          <input style={input} type="email" placeholder="College email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
          <PasswordField
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            autoComplete="current-password"
          />
          <button style={button} type="submit" disabled={busy}>
            {busy ? 'Working\u2026' : 'Sign in'}
          </button>
        </form>
        <button
          type="button"
          onClick={handleForgotPassword}
          disabled={busy}
          style={{ background: 'none', border: 'none', color: '#C59B3C', fontSize: '0.84rem', marginTop: '14px', cursor: 'pointer', padding: 0, textAlign: 'left', whiteSpace: 'normal', lineHeight: 1.5, maxWidth: '100%' }}
        >
          Forgot your password, or never set one? Mail me a link to set it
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

  const sendTicked = async () => {
    if (!detail) return
    if (!mailTicks.receipt && !mailTicks.pass) return
    setActionBusy('mail')
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const out = await mailDocuments(detail.reg_id, mailTicks, fresh.access_token, detail.email)
      if (out.sent) {
        setActionNotice(
          out.passAlready
            ? `Mailed the receipt to ${out.to}. The pass went out earlier and is never mailed twice.`
            : `Mailed ${out.count === 2 ? 'the pass and the receipt' : mailTicks.pass ? 'the pass' : 'the receipt'} to ${out.to}.`,
        )
        setMailTicks({ receipt: false, pass: false })
        await refresh()
      } else {
        setActionError(
          out.reason === 'already_sent'
            ? 'The pass was already mailed once; the database only lets it go once.'
            : `The mail did not go (${out.reason}). Nothing was marked as sent.`,
        )
      }
    } catch (err) {
      setActionError(err.message)
    } finally {
      setActionBusy('')
    }
  }

  const openEdit = (row) => {
    setEditError('')
    setEditForm({
      lead_name: row.lead_name || '',
      email: row.email || '',
      phone: row.phone || '',
      college: row.college || '',
      team_name: row.team_name || '',
      team_members: row.team_members || '',
      level: row.level || '',
      stream: row.stream || '',
      course: row.course || '',
    })
    setEditOpen(true)
  }

  // The reminder mail: the same one the 24-hour cron sends, on demand. Two
  // presses, because a delegate who gets this twice reads it as a broken site.
  const doSendReminder = async (row) => {
    if (!row) return
    setActionBusy('reminder')
    setActionError('')
    setActionNotice('')
    setReminderMsg(null)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const out = await sendDocketReminder(row.reg_id, fresh.access_token)
      if (out.ok) {
        setReminderConfirm(false)
        setReminderMsg({ ok: true, text: `Reminder mailed to ${out.to || row.email}.` })
      } else if (out.reason === 'too_soon') {
        setReminderConfirm(false)
        setReminderMsg({ ok: false, text: 'A reminder for this docket went out in the last ten minutes. Nothing was sent.' })
      } else if (out.reason === 'not_pending') {
        setReminderConfirm(false)
        setReminderMsg({ ok: false, text: 'This docket has nothing pending, so no reminder went out.' })
      } else if (out.reason === 'committee_only') {
        setReminderMsg({ ok: false, text: 'This account cannot mail delegates. Ask the super admin for a committee role.' })
      } else {
        setReminderMsg({ ok: false, text: `The reminder did not go (${out.reason}). Nothing was marked as sent.` })
      }
    } catch (err) {
      setReminderMsg({ ok: false, text: err.message || 'The reminder did not go.' })
    } finally {
      setActionBusy('')
    }
  }

  const saveEdit = async () => {
    if (!editForm || !detail) return
    setEditBusy(true)
    setEditError('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const out = await updateDocketDetails(detail.reg_id, editForm, role?.display_name || session?.email || '', fresh.access_token)
      if (!out || out.changed === 0) {
        setActionNotice('Nothing changed.')
        setEditOpen(false)
        return
      }
      setActionNotice('Details saved. The audit tab has the before and after.')
      setEditOpen(false)
      await refresh()
      setDetail((prev) => (prev ? { ...prev, ...editForm } : prev))
    } catch (err) {
      setEditError(err.message)
    } finally {
      setEditBusy(false)
    }
  }

  const openRow = async (row) => {
    pushConsoleState({ detailRegId: row.reg_id })
    setDetail(row)
    setVoidReason('')
    setVoidConfirm(false)
    setReminderConfirm(false)
    setReminderMsg(null)
    setProofUrl('')
    setProofGone(false)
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
        setPayments(await fetchPayments(fresh.access_token))
      } catch {
        setPayments([])
      }
      try {
        setItemsByDocket(await fetchRegistrationItems(fresh.access_token, rows.map((r) => r.reg_id)))
      } catch {
        /* keep the rosters already loaded */
      }
      // Roles change outside this page (accounts added or removed in the
      // database), so a refresh reloads them too; otherwise the Accounts tab
      // keeps showing whoever was there when the page opened.
      try {
        setRoles(await fetchRoles(fresh.access_token))
      } catch {
        /* keep the accounts already loaded */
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
        method: fresh.payment_method || (fresh.payment_proof_path ? 'UPI' : ''),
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
        // One folder for every proof, named by reference ID: no per-team and no
        // per-event folders.
        const folder = "YUKTI '27/Payments"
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
      const wasVerified = String(row.status || '') === 'Payment Verified & Confirmed'
      await verifyPaymentRpc(row.reg_id, fresh.access_token)

      // Meltyrag and Riff Rumbles take a round 1 video, and approval is what
      // opens the box. The delegate hears about it the moment the payment is
      // approved, with a link back to their own profile.
      const videoIds = videoEventsOn(itemsByDocket[row.reg_id] || [])
      if (videoIds.length && !wasVerified) {
        const mail = await sendVideoUploadMail({
          row,
          items: itemsByDocket[row.reg_id] || [],
          token: fresh.access_token,
        }).catch(() => ({ sent: false, reason: 'network_error' }))
        setActionNotice(
          mail.sent
            ? `Verified. The upload link is on its way to ${mail.to}.`
            : 'Verified. The upload mail did not go out; open the Video uploads tab and send it again.'
        )
      }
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
    let started = null
    try {
      const fresh = (await ensureFreshSession(session)) || session
      // Issuing the pass is the only part the operator waits on. The PDF and the
      // mail finish behind the screen, so the button comes back at once.
      started = await startPassSend(row.reg_id, fresh.access_token, row.email)
    } catch (err) {
      setActionError(err.message || 'Could not send the pass.')
      setActionBusy('')
      return null
    }
    setActionBusy('')
    setActionNotice(`Pass ready for ${started.target || row.email}. Mailing it now\u2026`)
    try {
      const result = await started.done
      if (result.sent) {
        setActionNotice(`Pass mailed to ${(result.pass && result.pass.email) || started.target || row.email}.`)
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

  /* ── void and export: the two actions that leave a record ───── */

  const actorName = role?.display_name || session?.email || ''

  const reloadConsoleLog = async (token) => {
    try {
      setConsoleLog(await fetchConsoleAudit(token || session?.access_token))
    } catch {
      /* the list keeps what it already had */
    }
  }

  const doVoid = async (row) => {
    setError('')
    setNotice('')
    if (!String(voidReason).trim()) {
      setError('Say why this docket is being voided. That line goes on the record.')
      return
    }
    setActionBusy('void')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await voidDocket(row.reg_id, String(voidReason).trim(), actorName, fresh.access_token)
      setNotice(`${result.code || row.reg_id} voided. It is out of the lists and its pass no longer opens the gate. The money line stays in the finance CSV, marked Voided.`)
      setVoidReason('')
      setVoidConfirm(false)
      setDetail(null)
      await refresh()
      // The money summary is a separate read, and a void moves money out of
      // collected, so it is fetched again here or the cards keep the old total.
      try {
        setFinance(await financeSummary(fresh.access_token))
      } catch {
        /* the cards keep the last summary */
      }
      await reloadConsoleLog(fresh.access_token)
    } catch (err) {
      setError(err.message || 'The void did not go through.')
    } finally {
      setActionBusy('')
    }
  }

  /* ── delete from the row: the same void, asked for on the list ── */

  const openVoidForRow = (row) => {
    setError('')
    setNotice('')
    setVoidRow(row)
    setRowVoidReason('')
    setRowVoidConfirm(false)
    setRowVoidError('')
  }

  const closeVoidForRow = () => {
    if (actionBusy === 'void') return
    setVoidRow(null)
    setRowVoidReason('')
    setRowVoidConfirm(false)
    setRowVoidError('')
  }

  // The same database function the docket panel calls. The row goes out of the
  // list the moment the void lands, without a reload, and the money cards and
  // the audit line follow behind it.
  const voidFromList = async () => {
    const row = voidRow
    if (!row) return
    const reason = String(rowVoidReason).trim()
    if (!reason) {
      setRowVoidError('Say why this docket is being deleted. That line goes on the record.')
      return
    }
    setRowVoidError('')
    setActionBusy('void')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await voidDocket(row.reg_id, reason, actorName, fresh.access_token)
      setRegistrations((prev) => prev.filter((r) => r.reg_id !== row.reg_id))
      setNotice(`${result.code || row.reg_id} deleted: it is out of the lists and its pass no longer opens the gate. The row stays, with your name and that reason on it, and the money line stays in the finance CSV, marked Voided.`)
      setVoidRow(null)
      setRowVoidReason('')
      setRowVoidConfirm(false)
      // The money summary is a separate read, and a void moves money out of
      // collected, so it is fetched again or the cards keep the old total.
      try {
        setFinance(await financeSummary(fresh.access_token))
      } catch {
        /* the cards keep the last summary */
      }
      await reloadConsoleLog(fresh.access_token)
    } catch (err) {
      setRowVoidError(err.message || 'The docket was not deleted.')
    } finally {
      setActionBusy('')
    }
  }

  const runExport = async (kind) => {
    setError('')
    setNotice('')
    setExportBusy(kind)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const built = kind === 'entries'
        ? entriesCsv(liveRows, itemsByDocket)
        : financeCsv(registrations, itemsByDocket)
      // The audit line is written before the file is handed over: an export
      // that could not be recorded does not happen.
      await logExport(kind, built.rows, built.detail, actorName, fresh.access_token)
      downloadCsv(built.filename, built.csv)
      setNotice(`${built.filename} saved to this device: ${built.rows} ${kind === 'entries' ? 'dockets' : 'money rows'}. The download is written into the audit.`)
      await reloadConsoleLog(fresh.access_token)
    } catch (err) {
      setError(err.message || 'The export did not run.')
    } finally {
      setExportBusy('')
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
        const paid = paidByDocket.get(row.reg_id) || 0
        const docketTotal = Number(row.payable_amount) || Number(row.total_amount) || 0
        const share = docketTotal > 0 ? Math.min(value, (paid * value) / docketTotal) : 0
        entry.collected += share
        entry.dues += Math.max(0, value - share)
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
    const color = isVoided(row) ? '#ff9b9b' : verified ? '#9be3a8' : submitted ? '#F5D77F' : '#ffb4a2'
    return <span style={{ color, fontSize: '0.78rem' }}>{row.status || 'Pending Payment'}</span>
  }

  const rolesWith = (list) => (role && list.includes(role.role) ? true : false)

  const actionLabel = (entry) => {
    const detail = entry.detail || {}
    if (entry.action === 'void_docket') {
      const code = detail.code || entry.target || ''
      return `Voided ${code}${detail.amount ? ` \u00b7 \u20b9${Number(detail.amount).toLocaleString('en-IN')}` : ''}`
    }
    if (entry.action === 'export_entries') return `Took the entries CSV \u00b7 ${detail.rows || 0} rows`
    if (entry.action === 'export_finance') return `Took the finance CSV \u00b7 ${detail.rows || 0} rows`
    return entry.action
  }
  const tabs = [
    { id: 'registrations', show: true },
    { id: 'events', show: true },
    { id: 'money', show: rolesWith(CAN_MONEY) },
    { id: 'handles', show: rolesWith(CAN_MONEY) },
    { id: 'collections', show: rolesWith(CAN_MONEY) },
    { id: 'audit', show: rolesWith(CAN_AUDIT) },
    { id: 'finance', show: rolesWith(CAN_REPORTS) },
    { id: 'accounts', show: role?.role === 'super_admin' },
    { id: 'volunteers', show: ['super_admin', 'president', 'vice_president'].includes(role?.role) },
    { id: 'settings', show: rolesWith(CAN_SETTINGS) },
    { id: 'eventlist', show: rolesWith(CAN_EVENTS) },
    { id: 'bell', show: rolesWith(CAN_EVENTS) },
    { id: 'sponsors', show: rolesWith(CAN_EVENTS) },
    { id: 'videos', show: rolesWith(CAN_EVENTS) },
  ].filter((t) => t.show)

  // Only the groups this role can see, and never a tab left out of a group.
  const groupedTabs = (() => {
    const seen = new Set()
    const groups = TAB_GROUPS.map((g) => {
      const items = tabs.filter((t) => g.tabs.includes(t.id))
      items.forEach((t) => seen.add(t.id))
      return { label: g.label, items }
    }).filter((g) => g.items.length)
    const rest = tabs.filter((t) => !seen.has(t.id))
    if (rest.length) groups.push({ label: 'More', items: rest })
    return groups
  })()

  // A tab this role cannot see must never stay open: signing out of one account
  // and into another keeps the page mounted, and the last tab would otherwise
  // render its shell to the new account.
  const activeTab = tabs.some((t) => t.id === tab) ? tab : 'registrations'

  const showTotals = rolesWith(FINANCE_ROLES)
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
    {
      key: 'reg_id',
      label: 'Docket',
      render: (row) => (
        <>
          <strong>{row.reg_id}</strong>
          {Number(row.family_size) > 1 && (
            <div style={{ color: '#F5D77F', fontSize: '0.7rem', marginTop: '2px' }}>
              linked, {row.family_size} payments
            </div>
          )}
        </>
      ),
    },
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
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button type="button" style={{ ...ghostButton, padding: '6px 12px', fontSize: '0.78rem' }} onClick={() => openRow(row)}>
            Open
          </button>
          {rolesWith(CAN_VOID) && !isVoided(row) && (
            <button
              type="button"
              style={{ ...ghostButton, padding: '6px 10px', fontSize: '0.78rem', borderColor: 'rgba(224,139,123,0.6)', color: '#ffb4a2' }}
              onClick={() => openVoidForRow(row)}
            >
              Delete
            </button>
          )}
        </div>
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
        <input style={{ ...input, height: '100%' }} placeholder="Search name, docket, event, college, reference, UTR" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
    </div>
  )

  const groupDockets = (rows) => {
    const groups = new Map()
    ;(rows || []).forEach((row) => {
      const root = row.root_reg_id || row.reg_id
      if (!groups.has(root)) groups.set(root, [])
      groups.get(root).push(row)
    })
    return [...groups.entries()].map(([root, groupRows]) => ({ root, rows: groupRows }))
  }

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
            {groupDockets(visible).map((group) => (
              <React.Fragment key={group.root}>
                {group.rows.length > 1 && (
                  <tr>
                    <td
                      colSpan={registrationColumns.length}
                      style={{ ...cell, background: 'rgba(197,155,60,0.09)', color: '#F5D77F', fontSize: '0.76rem', letterSpacing: '0.05em' }}
                    >
                      One delegate, {group.rows[0].lead_name || group.rows[0].email}, {group.rows.length} payments, pass {group.root}
                    </td>
                  </tr>
                )}
                {group.rows.map((row) => (
                  <tr key={row.id || row.reg_id}>
                    {registrationColumns.map((col) => <td key={col.key} style={cell}>{col.render(row)}</td>)}
                  </tr>
                ))}
              </React.Fragment>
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
    rounds: (event.rounds || []).map((r) => `${r.name || ''}${r.desc ? ` | ${r.desc}` : ''}`).join('\n'),
  }

  /** "Round 1: Name | description" per line, back into the shape the site renders. */
  const roundsFromText = (text) =>
    String(text || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line, i) => {
        const [rawName, ...rest] = line.split('|')
        const name = rawName.trim()
        // "Session" is a label, not a numbered round: an event that runs as one
        // session says so, and the panel renders it without round numbering.
        if (/^session$/i.test(name)) return { name: 'Session', desc: rest.join('|').trim() }
        return { name: /^round\s*\d+/i.test(name) ? name : `Round ${i + 1}: ${name}`, desc: rest.join('|').trim() }
      })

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
    const roundsNow = JSON.stringify(event.rounds || [])
    const roundsDraft = JSON.stringify(roundsFromText(draft.rounds))
    if (roundsDraft !== roundsNow) fields.rounds = roundsFromText(draft.rounds)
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
                <label style={{ fontSize: '0.7rem', color: '#C59B3C', gridColumn: '1 / -1' }}>
                  Rounds — one per line, "Round 1: Name | what happens in it"
                  <textarea
                    value={draft.rounds}
                    disabled={!canEditEvents}
                    onChange={(e) => setDraftField(event, 'rounds', e.target.value)}
                    rows={Math.max(3, (draft.rounds || '').split('\n').length)}
                    style={{ ...fieldStyle, fontFamily: "'JetBrains Mono', monospace", fontSize: '0.76rem', lineHeight: 1.5, resize: 'vertical' }}
                  />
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

  /* ── the collection handles ─────────────────────────────────── */

  const handleSlots = handles.slots || []
  const slotFor = (handle) => handleSlots.find((s) => String(s.handle || '').toLowerCase() === String(handle || '').toLowerCase()) || null
  const holderOf = (handle) => {
    const slot = slotFor(handle)
    if (slot && slot.holder) return slot.holder
    return handle ? 'Not in the list any more' : 'No handle'
  }
  const usableSlots = handleSlots.filter((s) => s.usable)
  const currentSlot = handleSlots.find((s) => s.is_current && s.usable) || usableSlots[0] || null
  const nextSlot = (() => {
    if (!currentSlot) return usableSlots[0] || null
    const after = usableSlots.find((s) => Number(s.sort_order || 0) > Number(currentSlot.sort_order || 0))
    const pick = after || usableSlots.find((s) => s.id !== currentSlot.id) || null
    return pick
  })()
  const slotState = (slot) => {
    if (!slot.handle) return { label: 'No UPI ID yet', color: '#8d81a0' }
    if (!slot.is_active) return { label: 'Off', color: '#ffb4a2' }
    if (!slot.is_verified) return { label: 'Unverified', color: '#F5D77F' }
    return { label: 'In rotation', color: '#9be3a8' }
  }

  const saveHandleRow = async (slot, patch) => {
    if (!slot) return
    setHandlesBusy(slot.id)
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await saveHandle(slot.id, patch, fresh.access_token)
      setHandles(await collectionHandles(fresh.access_token))
      if (report) setReport(await collectionReport(fresh.access_token))
      setActionNotice('Saved.')
    } catch (err) {
      setActionError(err.message || 'Could not save the collection handle.')
    } finally {
      setHandlesBusy('')
    }
  }

  const moveRotationTo = async (slot) => {
    if (!slot) return
    setHandlesBusy(slot.id)
    setActionError('')
    setActionNotice('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await setCurrentHandle(slot.id, fresh.access_token)
      setHandles(await collectionHandles(fresh.access_token))
      if (report) setReport(await collectionReport(fresh.access_token))
      setActionNotice(`New dockets now pay into ${slot.handle}.`)
    } catch (err) {
      setActionError(err.message || 'Could not move the rotation.')
    } finally {
      setHandlesBusy('')
    }
  }

  const loadReport = async () => {
    setReportBusy(true)
    setActionError('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      setReport(await collectionReport(fresh.access_token))
    } catch (err) {
      setActionError(err.message || 'Could not load the collection report.')
    } finally {
      setReportBusy(false)
    }
  }

  const downloadCollections = async () => {
    setActionError('')
    try {
      const data = report || (await collectionReport((await ensureFreshSession(session))?.access_token))
      const built = collectionCsv(data.dockets, holderOf)
      downloadCsv(built.filename, built.csv)
      setActionNotice(`${built.filename} saved to this device: ${built.rows} dockets, one row each, with the account they were paid into.`)
    } catch (err) {
      setActionError(err.message || 'The report did not download.')
    }
  }

  const handleNumber = (slot, field, raw, cast) => {
    // Both caps are required: an empty box is a typo, not a request to clear it.
    if (raw === '') return
    const value = cast(raw)
    if (value !== null && (!Number.isFinite(value) || value < 0)) return
    const before = slot[field] === null || slot[field] === undefined ? null : Number(slot[field])
    if (before === value) return
    saveHandleRow(slot, { [field]: value })
  }

  const slotCard = (slot) => {
    const state = slotState(slot)
    const isCurrent = currentSlot && currentSlot.id === slot.id
    const isNext = !isCurrent && nextSlot && nextSlot.id === slot.id
    return (
      <div key={slot.id} style={{ ...card, padding: '16px', marginBottom: '12px', borderColor: isCurrent ? 'rgba(155,227,168,0.55)' : 'rgba(197,155,60,0.35)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ ...chipStyle, color: '#C59B3C', borderColor: 'rgba(197,155,60,0.5)' }}>{slot.sort_order || '—'}</span>
            <span style={{ fontSize: '1rem', fontWeight: 700 }}>{slot.holder || 'Unnamed slot'}</span>
            {isCurrent && <span style={{ ...chipStyle, color: '#9be3a8', borderColor: 'rgba(155,227,168,0.6)' }}>Taking new dockets</span>}
            {isNext && <span style={{ ...chipStyle, color: '#F5D77F', borderColor: 'rgba(245,215,127,0.5)' }}>Next in line</span>}
            <span style={{ ...chipStyle, color: state.color, borderColor: 'rgba(255,255,255,0.16)' }}>{state.label}</span>
          </div>
          <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.92rem', color: slot.handle ? '#F5D77F' : '#8d81a0', wordBreak: 'break-all' }}>
            {slot.handle || 'no UPI ID'}
          </div>
        </div>

        <div style={{ color: '#b9aecb', fontSize: '0.82rem', marginTop: '8px' }}>
          This round: <strong style={{ color: '#EDE6F5' }}>{slot.window_payments} of {slot.payment_cap} dockets</strong> ·{' '}
          <strong style={{ color: '#EDE6F5' }}>{money(slot.window_amount)} of {money(slot.amount_cap)}</strong>
          {' · '}taken on this handle so far: {money(slot.collected_amount)} in {slot.collected_count} {Number(slot.collected_count) === 1 ? 'payment' : 'payments'}
          {Number(slot.pending_count) > 0 ? ` · ${money(slot.pending_amount)} awaiting verification` : ''}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px', marginTop: '14px' }}>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Holder
            <input
              defaultValue={slot.holder || ''}
              placeholder="Who owns this account"
              onBlur={(e) => e.target.value !== (slot.holder || '') && saveHandleRow(slot, { holder: e.target.value.trim() || null })}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            UPI ID
            <input
              defaultValue={slot.handle || ''}
              placeholder="name@bank"
              onBlur={(e) => e.target.value.trim() !== (slot.handle || '') && saveHandleRow(slot, { handle: e.target.value.trim().toLowerCase() || null })}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Payee name on the QR
            <input
              defaultValue={slot.member_name || ''}
              placeholder="YUKTI 27 TSM"
              onBlur={(e) => e.target.value !== (slot.member_name || '') && saveHandleRow(slot, { member_name: e.target.value.trim() || null })}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Dockets before it moves on
            <input
              type="number"
              min="1"
              defaultValue={slot.payment_cap}
              onBlur={(e) => handleNumber(slot, 'payment_cap', e.target.value, (v) => parseInt(v, 10))}
              style={fieldStyle}
            />
          </label>
          <label style={{ display: 'grid', gap: '4px', fontSize: '0.72rem', color: '#C59B3C' }}>
            Amount before it moves on
            <input
              type="number"
              min="0"
              defaultValue={slot.amount_cap}
              onBlur={(e) => handleNumber(slot, 'amount_cap', e.target.value, (v) => Number(v))}
              style={fieldStyle}
            />
          </label>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginTop: '12px' }}>
          <label style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.82rem', color: '#b9aecb' }}>
            <input
              type="checkbox"
              checked={Boolean(slot.is_verified)}
              onChange={(e) => saveHandleRow(slot, { is_verified: e.target.checked })}
            />
            Verified: a real payment has landed on this UPI ID
          </label>
          <button type="button" disabled={handlesBusy === slot.id} style={ghostButton} onClick={() => saveHandleRow(slot, { is_active: !slot.is_active })}>
            {slot.is_active ? 'Take it out of the rotation' : 'Put it back in the rotation'}
          </button>
          {slot.handle && slot.is_verified && !isCurrent && (
            <button type="button" disabled={handlesBusy === slot.id} style={ghostButton} onClick={() => moveRotationTo(slot)}>
              Use this handle now
            </button>
          )}
        </div>
      </div>
    )
  }

  const handlesView = (
    <div>
      <div style={{ ...card, padding: '16px', marginBottom: '14px' }}>
        <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>The rotation</div>
        <p style={{ color: '#b9aecb', fontSize: '0.86rem', margin: '0 0 6px' }}>
          New dockets pay into one handle at a time, in this order. A handle takes <strong style={{ color: '#EDE6F5' }}>15 dockets or ₹1,00,000</strong>, whichever
          comes first, and then the next slot that can take money takes over. Every docket still carries the payee name, its exact amount and its
          reference number in the UPI note and tr.
        </p>
        <p style={{ color: '#8d81a0', fontSize: '0.78rem', margin: 0 }}>
          A slot marked unverified is skipped: a handle nobody has proved with a real payment never sees a delegate's money. A docket already stamped
          keeps its handle unless that handle is switched off or unverified, in which case the next time the delegate opens the payment page it moves to
          the handle that works today.
        </p>
      </div>

      {currentSlot ? (
        <div style={{ ...card, padding: '16px', marginBottom: '14px', borderColor: 'rgba(155,227,168,0.5)' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>Where a new docket pays today</div>
          <div style={{ display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '1.05rem', color: '#F5D77F' }}>{currentSlot.handle}</span>
            <span style={{ color: '#b9aecb', fontSize: '0.86rem' }}>{currentSlot.holder || '—'}</span>
          </div>
          <div style={{ color: '#b9aecb', fontSize: '0.84rem', marginTop: '6px' }}>
            {currentSlot.window_payments} of {currentSlot.payment_cap} dockets · {money(currentSlot.window_amount)} of {money(currentSlot.amount_cap)} this round
            {nextSlot ? ` · next: ${nextSlot.holder || nextSlot.handle || 'empty slot'}` : ' · no other verified handle, so this one will start its count again'}
          </div>
          {usableSlots.length < 2 && (
            <div style={{ color: '#F5D77F', fontSize: '0.8rem', marginTop: '8px' }}>
              Only one verified handle right now. Add Kishore's or YUKTI's working UPI ID and tick Verified to spread the money across accounts.
            </div>
          )}
        </div>
      ) : (
        <div style={{ ...card, padding: '16px', marginBottom: '14px', borderColor: 'rgba(255,180,162,0.6)' }}>
          <div style={{ color: '#ffb4a2', fontSize: '0.9rem' }}>
            No verified handle is switched on, so a delegate cannot be shown a QR. Fill a slot below, tick Verified, and new dockets will pay into it.
          </div>
        </div>
      )}

      {handleSlots.length === 0 && (
        <div style={{ ...card, padding: '16px', color: '#b9aecb' }}>Could not read the handles. Reload the console.</div>
      )}
      {handleSlots.map(slotCard)}
    </div>
  )

  const reportDockets = report && Array.isArray(report.dockets) ? report.dockets : []
  const regById = new Map((registrations || []).map((row) => [row.reg_id, row]))
  const docketsFor = (handle) => reportDockets.filter((d) => String(d.handle || '').toLowerCase() === String(handle || '').toLowerCase())

  const accountCard = (slot) => {
    const rows = docketsFor(slot.handle)
    const collected = rows.filter((r) => String(r.status || '').toLowerCase().includes('verified'))
    return (
      <div key={`report-${slot.id}`} style={{ ...card, padding: '16px', marginBottom: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'baseline' }}>
          <div>
            <div style={{ fontSize: '1rem', fontWeight: 700 }}>{slot.holder || 'Unnamed slot'}</div>
            <div style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.85rem', color: '#F5D77F', wordBreak: 'break-all' }}>{slot.handle || 'no UPI ID'}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#9be3a8' }}>{money(slot.collected_amount)}</div>
            <div style={{ color: '#8d81a0', fontSize: '0.76rem' }}>{slot.collected_count} {Number(slot.collected_count) === 1 ? 'payment' : 'payments'} collected</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: '10px', marginTop: '12px' }}>
          {[
            ['Dockets handed out', slot.assigned_count, '#EDE6F5'],
            ['Awaiting verification', slot.pending_count, '#F5D77F'],
            ['Pending amount', money(slot.pending_amount), '#F5D77F'],
            ['Last collected', slot.last_collected_at ? when(slot.last_collected_at) : '—', '#b9aecb'],
          ].map(([label, value, color]) => (
            <div key={`${slot.id}-${label}`} style={{ border: '1px solid rgba(197,155,60,0.22)', borderRadius: '12px', padding: '10px 12px' }}>
              <div style={{ fontSize: '0.64rem', letterSpacing: '0.1em', textTransform: 'uppercase', color: '#C59B3C' }}>{label}</div>
              <div style={{ fontSize: '0.98rem', color, marginTop: '2px' }}>{value}</div>
            </div>
          ))}
        </div>

        {rows.length === 0 ? (
          <div style={{ color: '#8d81a0', fontSize: '0.82rem', marginTop: '12px' }}>No docket has been sent to this account.</div>
        ) : (
          <div style={{ overflowX: 'auto', marginTop: '12px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
              <thead>
                <tr>
                  <th style={headCell}>Docket</th>
                  <th style={headCell}>Delegate</th>
                  <th style={headCell}>Amount</th>
                  <th style={headCell}>Status</th>
                  <th style={headCell}>Collected</th>
                  <th style={headCell}>Screenshot</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const verified = String(d.status || '').toLowerCase().includes('verified')
                  return (
                    <tr
                      key={`${slot.id}-${d.reg_id}`}
                      onClick={() => openRow(regById.get(d.reg_id) || { ...d, payable_amount: d.amount })}
                      style={{ cursor: 'pointer' }}
                    >
                      <td style={{ ...cell, fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F' }}>{d.reg_id}</td>
                      <td style={cell}>{d.lead_name}{d.team_name ? <span style={{ color: '#8d81a0' }}> · {d.team_name}</span> : null}</td>
                      <td style={cell}>{money(d.amount)}</td>
                      <td style={{ ...cell, color: verified ? '#9be3a8' : '#F5D77F' }}>{d.status || 'Pending Payment'}</td>
                      <td style={cell}>{d.verified_at ? when(d.verified_at) : '—'}</td>
                      <td style={cell}>{d.has_proof ? 'On file' : verified ? 'Deleted at verification' : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <div style={{ color: '#8d81a0', fontSize: '0.74rem', marginTop: '6px' }}>
              {collected.length} of {rows.length} collected. Tap a docket to open its screenshot and details.
            </div>
          </div>
        )}
      </div>
    )
  }

  const missingHandles = (handles.missing_handles || []).filter(Boolean)

  const collectionsView = (
    <div>
      <div style={{ ...card, padding: '16px', marginBottom: '14px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}>Who collected what</div>
            <p style={{ color: '#b9aecb', fontSize: '0.86rem', margin: 0 }}>
              One block per account. Put it beside that account's UPI statement: the amount and the docket reference in the note are what a payment is
              matched on, and the screenshot is opened from the docket itself.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" style={ghostButton} disabled={reportBusy} onClick={loadReport}>
              {reportBusy ? 'Reading\u2026' : 'Refresh'}
            </button>
            {rolesWith(CAN_EXPORT) && (
              <button type="button" style={ghostButton} disabled={reportBusy || !report} onClick={downloadCollections}>
                Download the collections CSV
              </button>
            )}
          </div>
        </div>
      </div>

      {!report && (
        <div style={{ ...card, padding: '16px', color: '#b9aecb' }}>
          {reportBusy ? 'Reading the collections\u2026' : 'Open this tab again to read the collections.'}
        </div>
      )}

      {report && handleSlots.map(accountCard)}

      {report && missingHandles.length > 0 && (
        <div style={{ ...card, padding: '16px', marginBottom: '12px', borderColor: 'rgba(255,180,162,0.45)' }}>
          <div style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '4px' }}>Dockets on a handle that is not in the list</div>
          <p style={{ color: '#b9aecb', fontSize: '0.84rem', margin: '0 0 10px' }}>
            These were stamped before the rotation existed, or on a handle that has since been replaced. Their money is counted here so nothing goes
            missing from the report.
          </p>
          {missingHandles.map((handle) => {
            const rows = docketsFor(handle)
            const total = rows.reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
            const collectedTotal = rows
              .filter((r) => String(r.status || '').toLowerCase().includes('verified'))
              .reduce((sum, r) => sum + (Number(r.amount) || 0), 0)
            return (
              <div key={`missing-${handle}`} style={{ borderTop: '1px solid rgba(197,155,60,0.2)', paddingTop: '10px', marginTop: '10px' }}>
                <div style={{ fontFamily: "'JetBrains Mono',monospace", color: '#ffb4a2', fontSize: '0.9rem' }}>{handle}</div>
                <div style={{ color: '#b9aecb', fontSize: '0.82rem' }}>
                  {rows.length} dockets · {money(collectedTotal)} collected of {money(total)} handed out
                </div>
                {rows.map((d) => (
                  <div key={`missing-${handle}-${d.reg_id}`} style={{ color: '#cbb9a0', fontSize: '0.8rem', marginTop: '4px' }}>
                    <span style={{ color: '#F5D77F' }}>{d.reg_id}</span> · {d.lead_name} · {money(d.amount)} · {d.status}
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )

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
              <div style={{ height: '12px', background: 'rgba(197,155,60,0.10)', borderRadius: '6px', marginTop: '4px', display: 'flex', overflow: 'hidden' }}>
                {value > 0 && <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #C59B3C, #F5D77F)' }} />}
                {pending > 0 && <div style={{ width: `${pendingPct}%`, height: '100%', background: 'rgba(197,155,60,0.42)' }} />}
              </div>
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
        {isNarrow ? (
          <div style={{ display: 'grid', gap: '12px' }}>
            {audit.people.length === 0 && (
              <div style={{ color: '#8d81a0', fontSize: '0.84rem' }}>Nothing reviewed in this range yet. Press Show after picking the dates.</div>
            )}
            {audit.people.map((p, index) => (
              <div key={`${p.person}-${index}`} style={{ border: '1px solid rgba(197,155,60,0.28)', borderRadius: '14px', padding: '14px 16px', background: 'rgba(12,6,26,0.5)' }}>
                <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F5EDE0', wordBreak: 'break-word' }}>{p.person}</div>
                {[
                  ['Register no.', p.regno || '\u2014'],
                  ['Login', p.login],
                  ['Approved', p.approved],
                  ['Rejected', p.rejected],
                  ['Amount approved', money(p.amount)],
                ].map(([label, value]) => (
                  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '8px', fontSize: '0.84rem' }}>
                    <span style={{ color: '#8d81a0' }}>{label}</span>
                    <span style={{ color: '#E7DCF5', textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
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
        )}
      </div>

      <div style={{ ...card, marginBottom: '14px' }}>
        <h2 style={{ fontSize: '1rem', marginBottom: '6px' }}>Console actions</h2>
        <div style={{ color: '#8d81a0', fontSize: '0.78rem', marginBottom: '10px' }}>
          Every voided docket and every CSV taken out of the console, newest first.
        </div>
        {consoleLog.length === 0 && <div style={{ color: '#8d81a0', fontSize: '0.82rem' }}>Nothing voided or exported yet.</div>}
        <div style={{ display: 'grid', gap: '8px' }}>
          {consoleLog.map((entry) => (
            <div key={`${entry.at}-${entry.action}-${entry.target || ''}`} style={{ borderTop: '1px solid rgba(197,155,60,0.16)', paddingTop: '8px', fontSize: '0.84rem', color: '#b9aecb' }}>
              <span style={{ color: '#F5D77F' }}>{actionLabel(entry)}</span>
              {entry.detail && entry.detail.reason ? ` \u00b7 "${entry.detail.reason}"` : ''}
              <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                {entry.actor_name || entry.actor_email}
                {entry.actor_role ? ` (${ROLE_LABELS[entry.actor_role] || entry.actor_role})` : ''}{' \u00b7 '}{when(entry.at)}
              </div>
            </div>
          ))}
        </div>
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
      {rolesWith(CAN_EXPORT) && (
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', marginBottom: '14px' }}>
          <button type="button" style={ghostButton} disabled={exportBusy !== ''} onClick={() => runExport('finance')}>
            {exportBusy === 'finance' ? 'Building the file\u2026' : 'Download finance CSV'}
          </button>
          <span style={{ color: '#8d81a0', fontSize: '0.76rem' }}>
            Every money row, the voided ones included, with the same docket and delegate columns as the entries file.
          </span>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '14px' }}>
        {[
          ['Collected', finance?.totals?.collected, '#9be3a8'],
          ['Pending', finance?.totals?.pending, '#F5D77F'],
          ['Voided', finance?.totals?.voided, '#ff9b9b'],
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
          A docket sits here until someone looks at the screenshot. Verifying is what marks it paid and deletes the screenshot.
        </p>
        {awaiting.length === 0 ? (
          <p style={{ color: '#b9aecb' }}>Nothing waiting. Payments that arrive by UPI show up here.</p>
        ) : (
          awaiting.map((row) => (
            <div key={row.reg_id} style={{ borderTop: '1px solid rgba(197,155,60,0.18)', padding: '12px 0', display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: '0.9rem' }}>{row.lead_name} &middot; <span style={{ color: '#a99cbb' }}>{row.reg_id}</span></div>
                <div style={{ color: '#cbb9a0', fontSize: '0.8rem' }}>
                  {money(row.payable_amount)} &middot; code {row.payment_code || '\u2014'}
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
        These are the accounts that can open this page. To add one, create the auth user in Supabase and give it a row here. Last sign-in comes from the auth user, so a dash means the account has never signed in.
      </p>
      {roles.length === 0 ? (
        <p style={{ color: '#b9aecb' }}>No roles yet.</p>
      ) : isNarrow ? (
        // A phone cannot scroll a six-column table sideways and stay readable,
        // so each account becomes a card: the email is the heading and every
        // other field is a label with its value under it.
        <div style={{ display: 'grid', gap: '12px' }}>
          {roles.map((row) => (
            <div key={row.email} style={{ border: '1px solid rgba(197,155,60,0.28)', borderRadius: '14px', padding: '14px 16px', background: 'rgba(12,6,26,0.5)' }}>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F5EDE0', wordBreak: 'break-word' }}>{row.email}</div>
              {[
                ['Name', row.display_name || '\u2014'],
                ['Role', ROLE_LABELS[row.role] || row.role],
                ['Active', row.is_active === false ? 'No' : 'Yes'],
                ['Created', when(activity[String(row.email || '').toLowerCase()]?.created_at)],
                ['Last sign-in', when(activity[String(row.email || '').toLowerCase()]?.last_sign_in_at)],
              ].map(([label, value]) => (
                <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', marginTop: '8px', fontSize: '0.84rem' }}>
                  <span style={{ color: '#8d81a0' }}>{label}</span>
                  <span style={{ color: '#E7DCF5', textAlign: 'right', wordBreak: 'break-word' }}>{value}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
          <thead>
            <tr>
              <th style={headCell}>Email</th>
              <th style={headCell}>Name</th>
              <th style={headCell}>Role</th>
              <th style={headCell}>Active</th>
              <th style={headCell}>Created</th>
              <th style={headCell}>Last sign-in</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((row) => (
              <tr key={row.email}>
                <td style={cell}>{row.email}</td>
                <td style={cell}>{row.display_name || '\u2014'}</td>
                <td style={cell}>{ROLE_LABELS[row.role] || row.role}</td>
                <td style={cell}>{row.is_active === false ? 'No' : 'Yes'}</td>
                <td style={cell}>{when(activity[String(row.email || '').toLowerCase()]?.created_at)}</td>
                <td style={cell}>{when(activity[String(row.email || '').toLowerCase()]?.last_sign_in_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )

  const detailItems = detail ? (itemsByDocket[detail.reg_id] || []) : []

  // The drawer is rendered through a portal, straight into <body>. The console
  // page sits inside a wrapper that carries its own stacking context, so a
  // z-index here could never beat the site footer and the footer painted over
  // the panel: on a laptop the bottom buttons (Send pass) were unclickable.
  const drawer = detail && createPortal(
    (
    <div
      role="dialog"
      aria-label="Docket detail"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(6,3,14,0.72)',
        // Above the site topbar (100) and footer (20) now that the portal puts
        // this outside the page wrapper's stacking context.
        zIndex: 140,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) closeDetail() }}
    >
      <div style={{ width: 'min(520px, 100%)', height: '100%', overflowY: 'auto', background: '#120a1e', borderLeft: '1px solid rgba(197,155,60,0.35)', padding: '22px 20px 40px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '14px' }}>
          <div>
            <div style={{ fontSize: '0.68rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#C59B3C' }}>Docket</div>
            <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{detail.reg_id}</div>
          </div>
          <button type="button" style={{ ...ghostButton, padding: '8px 14px' }} onClick={closeDetail}>Close</button>
        </div>

        <div style={{ ...card, padding: '16px 16px', marginBottom: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '1rem' }}>{detail.lead_name}</div>
              <div style={{ color: '#cbb9a0', fontSize: '0.82rem' }}>{detail.college}{detail.academic_year ? ` \u00b7 ${detail.academic_year}` : ''}</div>
              {showTotals && (
                <div style={{ fontSize: '0.78rem', marginTop: '2px', color: detail.utr ? '#3ddc84' : '#e8a1a1' }}>
                  {detail.utr ? `UTR ${detail.utr}` : 'No UTR recorded for this docket'}
                </div>
              )}
              {[detail.level, detail.stream, detail.course].filter(Boolean).length > 0 && (
                <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                  {[
                    levelLabel(detail.level) || detail.level,
                    streamLabel(detail.level, detail.stream) || detail.stream,
                    detail.course,
                  ].filter(Boolean).join(' \u00b7 ')}
                </div>
              )}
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

        {showMoneyColumns && (
        <div style={{ ...card, padding: '16px', marginBottom: '12px' }}>
          <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>Money</div>
          <div style={{ display: 'grid', gap: '4px', fontSize: '0.85rem', color: '#cbb9a0' }}>
            <div>Amount <strong style={{ color: '#f4eefc' }}>{money(detail.payable_amount)}</strong></div>
            <div>Method {detail.payment_method || '\u2014'}</div>
            <div>Code <span style={{ fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F' }}>{detail.payment_code || '\u2014'}</span></div>
            <div>
              Paid to <span style={{ fontFamily: "'JetBrains Mono',monospace", color: '#F5D77F', wordBreak: 'break-all' }}>{detail.paid_to_handle || '\u2014'}</span>
              {slotFor(detail.paid_to_handle)?.holder ? ` \u00b7 ${slotFor(detail.paid_to_handle).holder}` : ''}
            </div>
            {slotFor(detail.paid_to_handle) ? (
              <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>
                On that account: {money(slotFor(detail.paid_to_handle).collected_amount)} collected in {slotFor(detail.paid_to_handle).collected_count}{' '}
                {Number(slotFor(detail.paid_to_handle).collected_count) === 1 ? 'payment' : 'payments'}
                {isVerified(detail) ? ' (this docket included)' : `; this docket's ${money(detail.payable_amount)} is not counted yet`}.
              </div>
            ) : null}
            {detail.verified_at && <div>Verified {when(detail.verified_at)} by {detail.verified_by || '\u2014'}</div>}
          </div>

          <div style={{ marginTop: '12px' }}>
            {proofUrl && !proofGone ? (
              <a href={proofUrl} target="_blank" rel="noreferrer">
                <img
                  src={proofUrl}
                  alt="Payment screenshot"
                  onError={() => setProofGone(true)}
                  style={{ width: '100%', borderRadius: '12px', border: '1px solid rgba(197,155,60,0.35)' }}
                />
              </a>
            ) : detail.proof_drive_url ? (
              <div style={{ color: '#cbb9a0', fontSize: '0.84rem', lineHeight: 1.5 }}>
                Screenshot archived to the committee&apos;s Drive
                {detail.proof_archived_at ? ` on ${when(detail.proof_archived_at)}` : ''}.{' '}
                <a href={detail.proof_drive_url} target="_blank" rel="noreferrer" style={{ color: '#C59B3C' }}>
                  Open in Drive
                </a>
              </div>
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
        )}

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
          {isVerified(detail) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
                Mail to the delegate
              </div>
              {[
                { key: 'receipt', label: 'Receipt' },
                { key: 'pass', label: 'Pass' },
              ].map((box) => (
                <label key={box.key} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(mailTicks[box.key])}
                    onChange={(e) => setMailTicks((prev) => ({ ...prev, [box.key]: e.target.checked }))}
                    style={{ width: '18px', height: '18px', accentColor: '#C59B3C' }}
                  />
                  <span style={{ color: '#cbb9a0', fontSize: '0.86rem' }}>{box.label}</span>
                </label>
              ))}
              <button
                type="button"
                style={{ ...ghostButton, width: '100%', marginTop: '8px' }}
                disabled={actionBusy === 'mail' || (!mailTicks.receipt && !mailTicks.pass)}
                onClick={sendTicked}
              >
                {actionBusy === 'mail'
                  ? 'Mailing\u2026'
                  : mailTicks.receipt && mailTicks.pass
                    ? 'Send 2 mails'
                    : mailTicks.pass
                      ? 'Send the pass'
                      : mailTicks.receipt
                        ? 'Send the receipt'
                        : 'Tick what to send'}
              </button>
            </div>
          )}

          {isVerified(detail) && rolesWith(CAN_CHECK_IN) && (
            <button type="button" style={ghostButton} disabled={actionBusy !== ''} onClick={() => doCheckIn(detail)}>
              {detail.checked_in_at ? 'Checked in already' : 'Mark checked in at the desk'}
            </button>
          )}

          {isVoided(detail) && (
            <div style={{ color: '#ffb4a2', fontSize: '0.82rem', borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '10px' }}>
              Voided {when(detail.voided_at)} by {detail.voided_by_name || detail.voided_by || 'the committee'}
              {detail.void_reason ? `: ${detail.void_reason}` : '.'}
              <div style={{ color: '#8d81a0', fontSize: '0.78rem', marginTop: '4px' }}>
                Out of every list, and its pass no longer opens the gate.
              </div>
            </div>
          )}

          {rolesWith(CAN_EDIT_DOCKET) && !isVoided(detail) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              {!editOpen ? (
                <>
                  <div style={{ color: '#b9aecb', fontSize: '0.78rem', lineHeight: 1.5, marginBottom: '8px' }}>
                    Fill in what the counter skipped: college, team, level, contact. Money and status are not touched here.
                  </div>
                  <button type="button" style={{ ...ghostButton, width: '100%' }} onClick={() => openEdit(detail)}>
                    Edit details
                  </button>
                </>
              ) : (
                <>
                  <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
                    Docket details
                  </div>
                  {[
                    { key: 'lead_name', label: 'Delegate name' },
                    { key: 'phone', label: 'Phone' },
                    { key: 'email', label: 'Email' },
                    { key: 'college', label: 'College' },
                    { key: 'team_name', label: 'Team name' },
                    { key: 'team_members', label: 'Team members (comma separated)' },
                  ].map((f) => (
                    <label key={f.key} style={{ display: 'block', marginBottom: '8px' }}>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>{f.label}</span>
                      <input
                        style={fieldStyle}
                        value={editForm?.[f.key] || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, [f.key]: e.target.value }))}
                      />
                    </label>
                  ))}
                  <label style={{ display: 'block', marginBottom: '8px' }}>
                    <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>Level</span>
                    <select
                      style={fieldStyle}
                      value={editForm?.level || ''}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, level: e.target.value, stream: '', course: '' }))}
                    >
                      <option value="">Not set</option>
                      {LEVELS.map((l) => (
                        <option key={l.id} value={l.id}>{l.label}</option>
                      ))}
                    </select>
                  </label>
                  {editForm?.level ? (
                    <label style={{ display: 'block', marginBottom: '8px' }}>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>Stream</span>
                      <select
                        style={fieldStyle}
                        value={editForm?.stream || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, stream: e.target.value, course: '' }))}
                      >
                        <option value="">Not set</option>
                        {streamsFor(editForm.level).map((st) => (
                          <option key={st.id} value={st.id}>{st.label}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {editForm?.stream ? (
                    <label style={{ display: 'block', marginBottom: '8px' }}>
                      <span style={{ display: 'block', fontSize: '0.68rem', color: '#8d81a0', marginBottom: '3px' }}>Course</span>
                      <select
                        style={fieldStyle}
                        value={editForm?.course || ''}
                        onChange={(e) => setEditForm((prev) => ({ ...prev, course: e.target.value }))}
                      >
                        <option value="">Not set</option>
                        {coursesFor(editForm.stream).map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {editError && <div style={{ color: '#ffb4a2', fontSize: '0.8rem', marginTop: '6px' }}>{editError}</div>}
                  <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                    <button type="button" style={{ ...button, flex: 1 }} disabled={editBusy} onClick={saveEdit}>
                      {editBusy ? 'Saving\u2026' : 'Save details'}
                    </button>
                    <button type="button" style={ghostButton} onClick={() => setEditOpen(false)} disabled={editBusy}>Cancel</button>
                  </div>
                </>
              )}
            </div>
          )}

          {!isVerified(detail) && !isVoided(detail) && rolesWith(CAN_SEND) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              <div style={{ fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '8px' }}>
                Payment reminder
              </div>
              <div style={{ color: '#b9aecb', fontSize: '0.78rem', lineHeight: 1.5, marginBottom: '8px' }}>
                Mails {detail.email || 'the delegate'} the pending-docket reminder: the same mail the 24-hour
                reminder sends, from the same address. Nothing goes out twice inside ten minutes.
              </div>
              {!reminderConfirm ? (
                <button
                  type="button"
                  style={{ ...ghostButton, width: '100%' }}
                  disabled={actionBusy !== ''}
                  onClick={() => { setReminderMsg(null); setReminderConfirm(true) }}
                >
                  Send email reminder
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    style={{ ...button, flex: 1 }}
                    disabled={actionBusy === 'reminder'}
                    onClick={() => doSendReminder(detail)}
                  >
                    {actionBusy === 'reminder' ? 'Mailing\u2026' : 'Yes, send it'}
                  </button>
                  <button type="button" style={ghostButton} disabled={actionBusy === 'reminder'} onClick={() => setReminderConfirm(false)}>
                    Cancel
                  </button>
                </div>
              )}
              {reminderMsg && (
                <div style={{ marginTop: '8px', fontSize: '0.8rem', color: reminderMsg.ok ? '#9be3a8' : '#ffb4a2' }}>
                  {reminderMsg.text}
                </div>
              )}
            </div>
          )}

          {rolesWith(CAN_VOID) && !isVoided(detail) && (
            <div style={{ borderTop: '1px solid rgba(197,155,60,0.25)', paddingTop: '12px', marginTop: '2px' }}>
              <div style={{ color: '#b9aecb', fontSize: '0.78rem', lineHeight: 1.5, marginBottom: '8px' }}>
                Void this docket. It leaves every list and its pass stops opening the gate. The row stays,
                with your name and this reason on it, and the money line stays in the finance CSV.
              </div>
              <input
                style={fieldStyle}
                placeholder="Why is this docket being voided?"
                value={voidReason}
                onChange={(e) => { setVoidReason(e.target.value); setVoidConfirm(false) }}
              />
              {!voidConfirm ? (
                <button
                  type="button"
                  style={{ ...ghostButton, width: '100%', marginTop: '10px' }}
                  onClick={() => {
                    if (!String(voidReason).trim()) {
                      setActionError('Say why first. That line goes on the record.')
                      return
                    }
                    setActionError('')
                    setVoidConfirm(true)
                  }}
                >
                  Void this docket
                </button>
              ) : (
                <div style={{ display: 'flex', gap: '8px', marginTop: '10px', flexWrap: 'wrap' }}>
                  <button type="button" style={{ ...button, flex: 1 }} disabled={actionBusy === 'void'} onClick={() => doVoid(detail)}>
                    {actionBusy === 'void' ? 'Voiding\u2026' : 'Yes, void it'}
                  </button>
                  <button type="button" style={ghostButton} onClick={() => setVoidConfirm(false)}>Keep it</button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
    ),
    document.body,
  )

  const voidRowItems = voidRow ? (itemsByDocket[voidRow.reg_id] || []) : []

  // The list's delete panel. Rendered through the same portal as the drawer, for
  // the same reason: the page wrapper's stacking context would otherwise let the
  // site footer paint over the buttons.
  const voidSheet = voidRow && createPortal(
    (
      <div
        role="dialog"
        aria-label="Delete docket"
        style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(6,3,14,0.78)',
          zIndex: 160,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
        }}
        onClick={(e) => { if (e.target === e.currentTarget) closeVoidForRow() }}
      >
        <div
          style={{
            width: 'min(440px, 100%)',
            maxHeight: '88vh',
            overflowY: 'auto',
            background: '#120a1e',
            border: '1px solid rgba(197,155,60,0.4)',
            borderRadius: '18px',
            padding: '20px 18px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px' }}>
            <div>
              <div style={{ fontSize: '0.66rem', letterSpacing: '0.14em', textTransform: 'uppercase', color: '#ffb4a2' }}>Delete docket</div>
              <div style={{ fontSize: '1.02rem', fontWeight: 700, marginTop: '2px' }}>{voidRow.reg_id}</div>
              <div style={{ color: '#cbb9a0', fontSize: '0.82rem' }}>{voidRow.lead_name}</div>
            </div>
            <button
              type="button"
              style={{ ...ghostButton, padding: '6px 12px', fontSize: '0.78rem' }}
              onClick={closeVoidForRow}
              disabled={actionBusy === 'void'}
            >
              Cancel
            </button>
          </div>

          <div
            style={{
              marginTop: '12px',
              padding: '12px 14px',
              borderRadius: '12px',
              border: '1px solid rgba(197,155,60,0.28)',
              background: 'rgba(255,255,255,0.03)',
              fontSize: '0.84rem',
              color: '#cbb9a0',
              display: 'grid',
              gap: '4px',
            }}
          >
            <div>{voidRowItems.length ? voidRowItems.map((item) => item.event_title).join(', ') : (voidRow.event_title || 'No arena recorded')}</div>
            <div>
              {showMoneyColumns ? <><strong style={{ color: '#f4eefc' }}>{money(voidRow.payable_amount)}</strong>{' \u00b7 '}</> : null}
              {voidRow.status || 'Status not set'}
            </div>
            <div style={{ color: '#8d81a0', fontSize: '0.78rem' }}>Received {when(voidRow.created_at)}</div>
          </div>

          <p style={{ color: '#b9aecb', fontSize: '0.8rem', lineHeight: 1.6, margin: '12px 0 10px' }}>
            It leaves every list and its pass stops opening the gate. Nothing is erased: the row stays with
            your name and this reason on it, and the money line stays in the finance CSV, marked Voided.
          </p>

          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '10px' }}>
            {VOID_REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                style={{
                  ...ghostButton,
                  padding: '7px 12px',
                  fontSize: '0.78rem',
                  ...(rowVoidReason === preset ? { background: 'rgba(197,155,60,0.18)' } : {}),
                }}
                onClick={() => { setRowVoidReason(preset); setRowVoidConfirm(false); setRowVoidError('') }}
              >
                {preset}
              </button>
            ))}
          </div>

          <input
            style={{ ...fieldStyle, width: '100%' }}
            placeholder="Why is this docket being deleted?"
            value={rowVoidReason}
            onChange={(e) => { setRowVoidReason(e.target.value); setRowVoidConfirm(false); setRowVoidError('') }}
          />

          {rowVoidError && <div style={{ color: '#ffb4a2', fontSize: '0.8rem', marginTop: '8px' }}>{rowVoidError}</div>}

          {!rowVoidConfirm ? (
            <button
              type="button"
              style={{
                ...button,
                width: '100%',
                marginTop: '12px',
                background: 'linear-gradient(180deg,#e08b7b,#b5543f)',
                borderColor: '#e08b7b',
                color: '#1F0E2C',
              }}
              disabled={actionBusy === 'void'}
              onClick={() => {
                if (!String(rowVoidReason).trim()) {
                  setRowVoidError('Say why first. That line goes on the record.')
                  return
                }
                setRowVoidError('')
                setRowVoidConfirm(true)
              }}
            >
              Delete this docket
            </button>
          ) : (
            <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                style={{
                  ...button,
                  flex: 1,
                  minWidth: '140px',
                  background: 'linear-gradient(180deg,#e08b7b,#b5543f)',
                  borderColor: '#e08b7b',
                  color: '#1F0E2C',
                }}
                disabled={actionBusy === 'void'}
                onClick={voidFromList}
              >
                {actionBusy === 'void' ? 'Deleting\u2026' : 'Yes, delete it'}
              </button>
              <button
                type="button"
                style={{ ...ghostButton, flex: 1, minWidth: '120px' }}
                onClick={() => setRowVoidConfirm(false)}
                disabled={actionBusy === 'void'}
              >
                Keep it
              </button>
            </div>
          )}
        </div>
      </div>
    ),
    document.body,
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

      <div style={{ marginBottom: '16px', maxWidth: '440px' }}>
        <label
          htmlFor="console-section"
          style={{ display: 'block', fontSize: '0.7rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#C59B3C', marginBottom: '6px' }}
        >
          Section
        </label>
        <select
          id="console-section"
          value={activeTab}
          onChange={(e) => {
            const next = e.target.value
            setTab(next)
            pushConsoleState({ tab: next, detailRegId: null })
            if (next === 'collections' && !report) loadReport()
          }}
          style={sectionSelectStyle}
        >
          {groupedTabs.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.items.map((t) => (
                <option key={t.id} value={t.id} style={{ background: '#1b1226', color: '#f3ecff' }}>
                  {TAB_TITLES[t.id]}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>

      {error && <p style={{ color: '#ff9b9b', fontSize: '0.88rem', marginBottom: '12px' }}>{error}</p>}
      {notice && <p style={{ color: '#9be3a8', fontSize: '0.88rem', marginBottom: '12px' }}>{notice}</p>}

      {tab !== 'accounts' && summaryCards}

      {activeTab === 'registrations' && (
        <>
          {rolesWith(CAN_EXPORT) && (
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '12px' }}>
              <button type="button" style={ghostButton} disabled={exportBusy !== ''} onClick={() => runExport('entries')}>
                {exportBusy === 'entries' ? 'Building the file\u2026' : 'Download entries CSV'}
              </button>
            </div>
          )}
          {registrationTable}
          {voidedRows.length > 0 && (
            <p style={{ color: '#8d81a0', fontSize: '0.76rem', marginTop: '10px' }}>
              {voidedRows.length} voided {voidedRows.length === 1 ? 'docket is' : 'dockets are'} out of this list.
              {' '}They are in the finance CSV, marked Voided, with who voided them and why.
            </p>
          )}
        </>
      )}
      {activeTab === 'events' && eventsView}
      {activeTab === 'money' && moneyView}
      {activeTab === 'handles' && handlesView}
      {activeTab === 'collections' && collectionsView}
      {activeTab === 'audit' && auditView}
      {activeTab === 'finance' && financeView}
      {activeTab === 'volunteers' && (
        <ConsoleVolunteerLogins
          token={session?.access_token}
          canEdit={role?.role === 'super_admin'}
          onNotice={setNotice}
        />
      )}
      {activeTab === 'accounts' && accountsView}
      {activeTab === 'settings' && <ConsoleSettings session={session} />}
      {activeTab === 'eventlist' && <ConsoleEventList session={session} />}
      {activeTab === 'bell' && <ConsoleBell session={session} />}
      {activeTab === 'sponsors' && <ConsoleSponsors session={session} />}
      {activeTab === 'videos' && <ConsoleVideoUploads session={session} />}

      {drawer}
      {voidSheet}

      <p style={{ color: '#6f6480', fontSize: '0.72rem', marginTop: '26px', textAlign: 'center' }}>
        Private committee page. Not indexed, not linked.
      </p>
    </>
  )
                                   }
