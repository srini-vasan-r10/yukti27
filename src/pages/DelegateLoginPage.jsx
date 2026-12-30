/**
 * YUKTI '27 — Delegate Login (/register).
 *
 * Registration lives here, not on the homepage. The page opens on a delegate's
 * own sign-in: nothing about a delegate, their docket, their arenas or their fee
 * is on screen until an account is signed in. Sign In and Create Account sit
 * side by side, so someone who has never registered is not sent hunting for a
 * second page.
 */
import React, { useEffect, useState } from 'react'
import RegistrationSection from '../components/RegistrationSection'
import UpiPaymentPanel from '../components/UpiPaymentPanel'
import QuotationRequestPanel from '../components/QuotationRequestPanel'
import { needsQuotation } from '../utils/quotation'
import {
  signOut,
  loadSession,
  ensureFreshSession,
  fetchMyDocket,
  requestEmailCode,
  verifyEmailCode,
  updateProfile,
  saveContactConsent,
  hydrateProfile,
  cancelDocket,
  signIn,
} from '../utils/supabaseAuth'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import { downloadArenaIcs } from '../utils/festIcs'
import { createTeamInvite, inviteUrl } from '../utils/teamJoinService'
import { eventById, REGISTRATION_EVENTS, teamRange } from '../utils/registrationEvents'
import { EDITION_DEFAULTS } from '../utils/editionStore'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS } from '../utils/confluenceData'
import VideoUploadCard from '../components/VideoUploadCard'
import TeamNameEditor from '../components/TeamNameEditor'
import DigitCodeField from '../components/DigitCodeField'
import '../styles/screen-slide.css'
import { isTestAccount } from '../utils/testAccount'
import { isTeamNameOpen, teamNameWindow, formatDay } from '../utils/teamNameWindow'
import { videoEventsOn, fetchMyVideos, whoAmI, VIDEO_EVENTS } from '../utils/videoUploadService'
import { REGISTRATION_OPEN } from '../utils/featureFlags'

const fieldStyle = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.35)',
  background: 'rgba(11,5,20,0.55)',
  color: '#f8fafc',
  fontSize: '0.92rem',
}

const labelStyle = {
  display: 'block',
  fontFamily: "'JetBrains Mono',monospace",
  fontSize: '0.62rem',
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  color: '#F5D77F',
  marginBottom: '7px',
}

// Supabase Auth mails eight-digit sign-in codes for this project. The number
// lives here once, and the field, its placeholder and the check all read it, so
// the box can never be shorter than the code the mail carries.
const CODE_LENGTH = 8
// A sign-in code lives an hour. Judged with a little room to spare, so a code
// typed at 59 minutes is not called expired a second before it is.
const CODE_LIFETIME_MS = 55 * 60 * 1000

export default function DelegateLoginPage({ onReceiptModalToggle, onSessionChange }) {
  // No passwords on this page: an email, an eight-digit code, and the profile a
  // first-time delegate fills in before their docket opens.
  const [step, setStep] = useState('email') // 'email' | 'code' | 'profile'
  const [session, setSession] = useState(() => loadSession())
  const [pending, setPending] = useState(null)
  const [docket, setDocket] = useState(null)
  const [videos, setVideos] = useState([])
  // One tester account, named in the Apps Script, may open an upload whenever it
  // likes. The answer comes from the endpoint; the site cannot grant it.
  const [tester, setTester] = useState(false)
  // A mail from the committee lands here with the reference in the query, so the
  // delegate arrives at the right docket instead of hunting for it.
  // The test delegate signs in with a password instead of a mailed code. Only
  // this one route shows a password box, and the account it opens is the tester
  // the video box recognises. A real delegate has no password at all.
  const testLogin =
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('testlogin') === '1'
  const [testEmail, setTestEmail] = useState('tester@yuktitsm.com')
  const [testPassword, setTestPassword] = useState('')
  const [testBusy, setTestBusy] = useState(false)
  const [testError, setTestError] = useState('')

  const uploadTarget =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('videoupload') || '' : ''
  const [email, setEmail] = useState('')
  const [otpEmail, setOtpEmail] = useState('')
  const [code, setCode] = useState('')
  // 'idle' | 'checking' | 'ok' | 'error' - drives the digit field's colours.
  const [codeStatus, setCodeStatus] = useState('idle')
  const [cooldown, setCooldown] = useState(0)
  // When this code was asked for. Supabase answers the same way for a wrong code
  // and an expired one, so the age of the request is the only thing that can
  // tell them apart.
  const [codeSentAt, setCodeSentAt] = useState(0)
  const [fullName, setFullName] = useState('')
  const [contactConsent, setContactConsent] = useState(false)
  const [phone, setPhone] = useState('')
  const [college, setCollege] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [payRow, setPayRow] = useState(null)
  const [docketTick, setDocketTick] = useState(0)
  const [editDocket, setEditDocket] = useState(null)
  const [cancelConfirm, setCancelConfirm] = useState('')
  const [cancelBusy, setCancelBusy] = useState(false)
  // Bumped to remount the registration form, so a cancelled docket's payment
  // panel cannot stay open under the cancelled row.
  const [formKey, setFormKey] = useState(0)
  // Set while the delegate is adding arenas to a docket they already paid for.
  const [addRoot, setAddRoot] = useState('')
  // The docket whose team name is being changed, if the window is open.
  const [teamEdit, setTeamEdit] = useState(null)

  useEffect(() => {
    document.title = "Delegate Registration | YUKTI ’27 · TSM Madurai"
  }, [])

  // The top bar says "Login" only when nobody is signed in, so every change of
  // session here is passed up to the shell.
  useEffect(() => {
    if (onSessionChange) onSessionChange(session)
  }, [session])

  const reset = () => { setError(''); setNotice('') }


  // A delegate who signs back in later sees the docket they already booked,
  // keyed to their own signed-in email. RLS does the filtering; if the read
  // fails the section simply stays out of the way.
  useEffect(() => {
    let cancelled = false
    if (!session) { setDocket(null); return undefined }
    fetchMyDocket(session).then((rows) => { if (!cancelled) setDocket(rows) })
    return () => { cancelled = true }
  }, [session, docketTick])

  // Meltyrag and Riff Rumbles take a video. The delegate only ever sees size and
  // date here: the file id and the Drive folder stay with the committee.
  useEffect(() => {
    let cancelled = false
    if (!session || !session.access_token) { setVideos([]); setTester(false); return undefined }
    fetchMyVideos(session.access_token).then((rows) => { if (!cancelled) setVideos(rows) })
    whoAmI(session.access_token).then((who) => { if (!cancelled) setTester(who.tester === true) })
    return () => { cancelled = true }
  }, [session, docketTick])

  // The stored session is what keeps a delegate signed in between visits; a
  // stale access token is refreshed here rather than dropped.
  useEffect(() => {
    let cancelled = false
    if (!session) return undefined
    ;(async () => {
      const fresh = (await ensureFreshSession(session)) || session
      // A session opened from the mailed link carries no profile, and one from
      // the code carries tokens only. Read the name, phone and college off the
      // account so a returning delegate is never asked for them again.
      const complete = fresh.fullName && fresh.phone && fresh.college ? fresh : await hydrateProfile(fresh)
      if (!cancelled && complete) setSession(complete)
    })()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!uploadTarget || !session || !Array.isArray(docket) || !docket.length) return undefined
    const timer = setTimeout(() => {
      const node = document.getElementById(`video-${uploadTarget}`)
      if (node) node.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 400)
    return () => clearTimeout(timer)
  }, [uploadTarget, session, docket])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((n) => n - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const sendCode = async (event) => {
    if (event) event.preventDefault()
    setError('')
    setNotice('')
    // The address typed on this screen is the one that gets the code. otpEmail
    // only stands in when the request comes from the code screen, where there is
    // no address field: a resend keeps going to the inbox already waiting.
    const target = (step === 'code' ? (otpEmail || email) : email).trim().toLowerCase()
    if (!target) { setError('Enter your email address.'); return }
    setBusy(true)
    try {
      await requestEmailCode(target)
      setOtpEmail(target)
      setStep('code')
      setCode('')
      setCodeSentAt(Date.now())
      setCooldown(60)
      // The code step carries this line itself, next to the code box. A notice
      // here repeated the same sentence in different wording above it.
      setNotice('')
    } catch (err) {
      const c = (err && err.code) || ''
      if (c === 'over_email_send_rate_limit' || c === 'over_request_rate_limit') {
        setError('A code went out moments ago. Wait a minute, then ask for another.')
        setCooldown(60)
      } else {
        setError((err && err.message) || 'Could not send the code.')
      }
    } finally {
      setBusy(false)
    }
  }

  // Called by the digit field the moment the last digit lands: there is no
  // verify button. `override` is that completed code.
  const verifyCode = async (event, override) => {
    if (event && event.preventDefault) event.preventDefault()
    const entered = String(override || code).replace(/\D/g, '')
    setError('')
    setNotice('')
    if (entered.length !== CODE_LENGTH) {
      setError(`Type all ${CODE_LENGTH} digits from the mail.`)
      return
    }
    setCodeStatus('checking')
    setBusy(true)
    // The test account answers instantly from a local constant, so hold the
    // checking state long enough to read like a real check (owner's ask).
    const startedAt = Date.now()
    const settle = async () => {
      if (!isTestAccount(otpEmail)) return
      const left = 2300 - (Date.now() - startedAt)
      if (left > 0) await new Promise((resolve) => setTimeout(resolve, left))
    }
    try {
      const next = await verifyEmailCode(otpEmail, entered)
      await settle()
      if (next.fullName) {
        setCodeStatus('ok')
        // Three green pulses before the app opens (owner's ask).
        await new Promise((resolve) => setTimeout(resolve, 1150))
        setSession(next)
        setCode('')
      } else {
        // First time here: the docket and pass need a name, a phone and a college.
        setPending(next)
        setStep('profile')
      }
    } catch (err) {
      await settle()
      const c = (err && err.code) || ''
      // A wrong code clears the boxes and puts the cursor back on the first
      // one, so the next try is one keystroke away.
      setCodeStatus('error')
      setCode('')
      // The message offers a new code, so the resend cannot be locked behind
      // the cooldown the last send started.
      setCooldown(0)
      if (c === 'otp_expired') {
        // The same answer covers a wrong code and an expired one. The test
        // account's code never expires, so with it the code was simply wrong;
        // otherwise the age of the request decides.
        const ageMs = codeSentAt ? Date.now() - codeSentAt : 0
        const expired = !isTestAccount(otpEmail) && ageMs > CODE_LIFETIME_MS
        setError(
          expired
            ? 'That code has expired. Send a new one below.'
            : 'That code is not right. Check it and type it again.',
        )
      } else if (c === 'over_request_rate_limit' || c === 'over_email_send_rate_limit') {
        setError('Too many tries. Wait a minute, then send a new code.')
      } else {
        setError((err && err.message) || 'That code did not work. Ask for a new one.')
      }
    } finally {
      setBusy(false)
    }
  }

  const saveProfile = async (event) => {
    event.preventDefault()
    setError('')
    if (!fullName.trim() || !phone.trim()) { setError('Name and phone are required.'); return }
    setBusy(true)
    try {
      const next = await updateProfile(pending, { fullName, phone, college, contactConsent })
      // Never blocks: the account is saved first, this only stamps the dockets.
      saveContactConsent(next, contactConsent).catch(() => {})
      setPending(null)
      setSession(next)
      setStep('email')
      setCode('')
    } catch (err) {
      setError((err && err.message) || 'Could not save your details.')
    } finally {
      setBusy(false)
    }
  }

  const startAddEvents = (row) => {
    setEditDocket(null)
    setAddRoot(row.root_reg_id || row.reg_id)
    setFormKey((n) => n + 1)
    if (typeof document !== 'undefined') {
      const panel = document.getElementById('register')
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const startEdit = (row) => {
    setError('')
    setNotice('')
    setEditDocket(row)
    setPayRow(null)
    if (typeof document !== 'undefined') {
      const form = document.getElementById('register')
      if (form) form.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }

  const doCancel = async (regId) => {
    setError('')
    setCancelBusy(true)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      await cancelDocket(regId, fresh)
      setCancelConfirm('')
      setNotice('Reference cancelled. Nothing was charged for it, and the committee can still see it.')
      if (editDocket && editDocket.reg_id === regId) setEditDocket(null)
      setPayRow(null)
      setFormKey((n) => n + 1)
      setDocketTick((n) => n + 1)
    } catch (err) {
      setError(err.message || 'Could not cancel this reference.')
    } finally {
      setCancelBusy(false)
    }
  }

  const handleSignOut = async () => {
    try { await signOut(session) } catch { /* the session is dropped locally either way */ }
    setSession(null)
    // Nothing about the last delegate may survive a sign-out. A leftover
    // otpEmail here is what sent the next delegate's code to the old address.
    setEmail('')
    setOtpEmail('')
    setCode('')
    setStep('email')
    setCooldown(0)
    setPending(null)
    setFullName('')
    setPhone('')
    setCollege('')
    setDocket(null)
    reset()
  }

  const runTestSignIn = async (event) => {
    if (event) event.preventDefault()
    setTestError('')
    setTestBusy(true)
    try {
      const next = await signIn(testEmail, testPassword)
      const who = await whoAmI(next.access_token)
      if (!who.tester) {
        await signOut(next)
        throw new Error('This password route is only for the test account.')
      }
      setSession(next)
    } catch (err) {
      setTestError(err.message || 'Could not sign in.')
    } finally {
      setTestBusy(false)
    }
  }

  const createTestAccount = async () => {
    setTestError('')
    setTestBusy(true)
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
        method: 'POST',
        headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: testEmail.trim().toLowerCase(), password: testPassword }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok && !/already/i.test(body.msg || body.error_description || body.message || '')) {
        throw new Error(body.msg || body.error_description || body.message || `Signup failed (HTTP ${res.status})`)
      }
      await runTestSignIn()
    } catch (err) {
      setTestError(err.message || 'Could not create the test account.')
      setTestBusy(false)
    }
  }

  /* ── the test delegate's password door ──────────────────────────── */
  if (!session && testLogin) {
    return (
      <div key="app" className="page-container reveal in screen-slide" style={{ position: 'relative', zIndex: 10, paddingTop: '130px', paddingBottom: '140px' }}>
        <div style={{ maxWidth: '520px', margin: '0 auto', padding: '0 5vw' }}>
          <div className="about-frosted-container" style={{ padding: '28px 26px' }}>
            <span className="mono gold">TEST DELEGATE</span>
            <h2 style={{ fontFamily: 'Georgia, serif', color: '#f8fafc', fontSize: '1.5rem', margin: '8px 0 6px' }}>
              Sign in with a password
            </h2>
            <p style={{ color: '#cbd5e1', fontSize: '0.84rem', marginBottom: '18px' }}>
              This page is for the committee&apos;s test account only. Real delegates sign in with the code mailed to
              their address, on the normal registration page.
            </p>
            <form onSubmit={runTestSignIn}>
              <label style={labelStyle} htmlFor="test-email">Email</label>
              <input
                id="test-email"
                type="email"
                autoComplete="username"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                style={fieldStyle}
              />
              <div style={{ height: '12px' }} />
              <label style={labelStyle} htmlFor="test-password">Password</label>
              <input
                id="test-password"
                type="password"
                autoComplete="current-password"
                value={testPassword}
                onChange={(e) => setTestPassword(e.target.value)}
                style={fieldStyle}
              />
              {testError && <p style={{ color: '#ff9b9b', fontSize: '0.84rem', marginTop: '12px' }}>{testError}</p>}
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '18px' }}>
                <button type="submit" className="btn" disabled={testBusy}>
                  {testBusy ? 'Signing in\u2026' : 'Sign in'}
                </button>
                <button type="button" className="btn ghost" disabled={testBusy} onClick={createTestAccount}>
                  Create the test account
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    )
  }

  /* ── signed in: the delegate's own registration ─────────────────── */
  if (session) {
    return (
      <div className="page-container reveal in" style={{ position: 'relative', zIndex: 10, paddingTop: '110px', paddingBottom: '140px' }}>
        <div style={{ maxWidth: '1180px', margin: '0 auto', padding: '0 5vw' }}>
          <div className="delegate-bar">
            <div>
              <span className="mono gold">Signed in</span>
              <div className="delegate-bar-name">{session.fullName || session.email}</div>
            </div>
            <button type="button" className="btn ghost" onClick={handleSignOut}>Sign out</button>
          </div>
          {uploadTarget && Array.isArray(docket) && docket.some((r) => r.reg_id === uploadTarget) && (
            <div
              className="about-frosted-container"
              style={{ marginBottom: '18px', padding: '16px 18px', borderColor: 'rgba(245,215,127,0.45)' }}
            >
              <span className="mono gold" style={{ fontSize: '0.62rem', letterSpacing: '0.14em' }}>
                VIDEO UPLOAD
              </span>
              <p style={{ color: '#f8fafc', fontSize: '0.9rem', margin: '6px 0 0' }}>
                Reference {uploadTarget}. The video box is just below, on that reference.
                You can replace the video until 20 January.
              </p>
            </div>
          )}
          {tester && (
            <div className="about-frosted-container" style={{ marginBottom: '18px', padding: '22px 24px' }}>
              <span className="mono gold" style={{ fontSize: '0.62rem', letterSpacing: '0.14em' }}>
                TESTER ACCOUNT
              </span>
              <p style={{ color: '#cbd5e1', fontSize: '0.82rem', margin: '6px 0 0' }}>
                This account can send a test video at any time, whatever the payment state or the date.
                Test files go to the TEST folder in the committee&apos;s Drive, never into the Meltyrag or
                Riff Rumbles folders, and nothing is recorded against a docket.
              </p>
              {Object.keys(VIDEO_EVENTS).map((id) => (
                <VideoUploadCard
                  key={`tester-${id}`}
                  regId="TEST"
                  eventId={id}
                  token={session.access_token}
                  tester
                />
              ))}
            </div>
          )}
          {Array.isArray(docket) && docket.length > 0 && (
            <div id="my-docket" className="about-frosted-container" style={{ marginBottom: '26px', padding: '26px 28px' }}>
              <span className="mono gold">Your reference</span>
              <p style={{ color: '#cbd5e1', fontSize: '0.85rem', margin: '6px 0 18px' }}>
                What you have already registered for, on this account.
              </p>
              {docket.map((row) => {
                // A voided or cancelled docket is closed: nothing on it is live.
                const dead = /void|cancel/i.test(String(row.status || ''))
                const verified = String(row.status || '').toLowerCase().includes('verified')
                return (
                <div key={row.reg_id} style={{ borderTop: '1px solid rgba(197,155,60,0.22)', padding: '14px 0' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'baseline', justifyContent: 'space-between' }}>
                    <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.72rem', letterSpacing: '0.1em', color: '#F5D77F' }}>
                      {row.reg_id}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#cbb9a0' }}>
                      {row.status || 'Pending Payment'}
                    </span>
                  </div>
                  <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {(() => {
                      const items = (row.items && row.items.length ? row.items : [{ event_title: row.event_title, quantity: 1 }])
                        .filter((i) => i && i.event_title)
                      if (!items.length) {
                        return <span style={{ color: '#f8fafc', fontSize: '0.9rem' }}>No arena recorded</span>
                      }
                      return items.map((i, idx) => {
                        const ev = eventById(i.event_id) || REGISTRATION_EVENTS.find((e) => e.title === i.event_title)
                        const arena = {
                          id: (ev && ev.id) || i.event_id || i.event_title,
                          title: i.event_title,
                          date: ev && ev.scheduleMeta ? ev.scheduleMeta.date : null,
                          reportingTime: ev && ev.scheduleMeta ? ev.scheduleMeta.reportingTime : null,
                        }
                        return (
                          <div
                            key={`${arena.id}-${idx}`}
                            style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', justifyContent: 'space-between', gap: '6px 18px' }}
                          >
                            <span style={{ color: '#f8fafc', fontSize: '0.9rem' }}>
                              {i.quantity > 1 ? `${i.event_title} x${i.quantity}` : i.event_title}
                            </span>
                            <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '16px', marginLeft: 'auto' }}>
                              {teamRange(ev || { teamSize: '' }).isTeam && (
                                <button
                                  type="button"
                                  className="delegate-link"
                                  style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}
                                  onClick={async () => {
                                    try {
                                      const token = await createTeamInvite(session, row.reg_id, arena.id)
                                      if (token) {
                                        await navigator.clipboard.writeText(inviteUrl(token)).catch(() => {})
                                        setNotice('Team link copied. Send it to your members; each one fills only their own row.')
                                      }
                                    } catch {
                                      setError('Could not make a team link right now.')
                                    }
                                  }}
                                >
                                  Invite your team
                                </button>
                              )}
                              <button
                                type="button"
                                className="delegate-link"
                                style={{ fontSize: '0.72rem', whiteSpace: 'nowrap' }}
                                onClick={() => downloadArenaIcs(arena, { start: EDITION_DEFAULTS.start_date, end: EDITION_DEFAULTS.end_date })}
                              >
                                Add to calendar
                              </button>
                            </span>
                          </div>
                        )
                      })
                    })()}
                  </div>
                  <div style={{ color: '#cbd5e1', fontSize: '0.78rem', marginTop: '4px' }}>
                    {row.team_name ? `${row.team_name} · ` : ''}
                    ₹{Number(row.total_amount ?? row.payable_amount ?? 0).toLocaleString('en-IN')}
                    {row.participants ? ` · ${row.participants} participant${row.participants > 1 ? 's' : ''}` : ''}
                  </div>
                  {(row.items || []).some((item) => teamRange(eventById(item && item.event_id) || {}).isTeam) && (
                    <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px' }}>
                      {isTeamNameOpen(row.items) ? (
                        <>
                          <button type="button" className="delegate-link" style={{ fontSize: '0.76rem' }} onClick={() => setTeamEdit(row)}>
                            {row.team_name ? 'Change team name' : 'Name your team'}
                          </button>
                          <span style={{ color: '#8b7fa6', fontSize: '0.72rem' }}>
                            Open until 11:59 PM, {formatDay(teamNameWindow(row.items).day)}
                          </span>
                        </>
                      ) : (
                        <span style={{ color: '#8b7fa6', fontSize: '0.72rem' }}>
                          Team name locked: the window closed at 11:59 PM on {formatDay(teamNameWindow(row.items).day)}.
                        </span>
                      )}
                    </div>
                  )}
                  {verified && !dead && row.payment_code && (
                    <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
                      <a className="btn" href={`/p/${encodeURIComponent(row.payment_code)}`} style={{ textDecoration: 'none' }}>
                        Open your pass
                      </a>
                      <button type="button" className="btn ghost" onClick={() => startAddEvents(row)}>
                        Add more events
                      </button>
                      <span style={{ color: '#94a3b8', fontSize: '0.76rem', alignSelf: 'center' }}>
                        Download it as a PDF there, or ask for it by mail.
                      </span>
                    </div>
                  )}
                  {!verified && !dead && (
                    <div style={{ marginTop: '10px', display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => setPayRow(payRow === row.reg_id ? null : row.reg_id)}
                      >
                        {payRow === row.reg_id
                          ? 'Close payment'
                          : String(row.status || '').toLowerCase().includes('submitted')
                            ? 'Send the proof again'
                            : needsQuotation(row.total_amount ?? row.payable_amount ?? 0)
                              ? `Ask the committee to quote \u20b9${Number(row.total_amount ?? row.payable_amount ?? 0).toLocaleString('en-IN')}`
                              : `Pay \u20b9${Number(row.total_amount ?? row.payable_amount ?? 0).toLocaleString('en-IN')} and send the proof`}
                      </button>
                      <button type="button" className="btn ghost" onClick={() => startEdit(row)}>
                        {row.payment_proof_path ? 'Edit team or details' : 'Resume this docket'}
                      </button>
                      {cancelConfirm === row.reg_id ? (
                        <>
                          <button type="button" className="btn ghost" disabled={cancelBusy} onClick={() => doCancel(row.reg_id)}>
                            {cancelBusy ? 'Cancelling\u2026' : 'Yes, cancel it'}
                          </button>
                          <button type="button" className="delegate-link" onClick={() => setCancelConfirm('')}>
                            Keep it
                          </button>
                        </>
                      ) : (
                        <button type="button" className="delegate-link" onClick={() => setCancelConfirm(row.reg_id)}>
                          Cancel reference
                        </button>
                      )}
                    </div>
                  )}
                  {dead && (
                    <p style={{ color: '#94a3b8', fontSize: '0.78rem', marginTop: '8px' }}>
                      {/void/i.test(String(row.status || ''))
                        ? 'Voided by the committee. Nothing on this docket is live: no payment, no proof, no pass. Start a new docket below if you want to enter again, or write to yukti@tsm.ac.in.'
                        : 'Cancelled by you. Nothing was charged; start a new docket below if you want to enter again.'}
                    </p>
                  )}
                  {payRow === row.reg_id && (
                    <div style={{ marginTop: '14px' }}>
                      {needsQuotation(row.total_amount ?? row.payable_amount ?? 0) ? (
                        <QuotationRequestPanel
                          regId={row.reg_id}
                          amount={Number(row.total_amount ?? row.payable_amount ?? 0)}
                          items={row.items}
                          email={row.email || session.email}
                          session={session}
                          onEdit={() => { setPayRow(null); startEdit(row) }}
                          onBack={() => setPayRow(null)}
                        />
                      ) : (
                      <UpiPaymentPanel
                        regId={row.reg_id}
                        amount={Number(row.total_amount ?? row.payable_amount ?? 0)}
                        email={row.email || session.email}
                        session={session}
                        onDone={() => {
                          setPayRow(null)
                          setDocketTick((n) => n + 1)
                          // read the row again a moment later, so the chip
                          // cannot stay on "pending" while the write settles
                          setTimeout(() => setDocketTick((n) => n + 1), 1500)
                        }}
                        onEdit={() => { setPayRow(null); startEdit(row) }}
                        onBack={() => setPayRow(null)}
                      />
                      )}
                    </div>
                  )}
                  {videoEventsOn(row.items)
                    .filter(() => !row.email || !session.email || String(row.email).toLowerCase() === String(session.email).toLowerCase())
                    .map((eventId) => (
                    <div key={eventId} id={`video-${row.reg_id}`}>
                    <VideoUploadCard
                      regId={row.reg_id}
                      eventId={eventId}
                      token={session.access_token}
                      existing={videos.find((v) => v.reg_id === row.reg_id && v.event_id === eventId) || null}
                      lockedReason={
                        dead
                          ? 'This docket is closed, so its video box is closed too. Start a new docket to enter again.'
                          : String(row.status || '').toLowerCase().includes('verified')
                            ? ''
                            : 'The video box opens once the committee approves this payment. Pay, send the proof, then come back here.'
                      }
                      onUploaded={() => setDocketTick((n) => n + 1)}
                    />
                    </div>
                  ))}
                </div>
                )
              })}
            </div>
          )}

          {teamEdit && (
            <TeamNameEditor
              session={session}
              row={teamEdit}
              onClose={() => setTeamEdit(null)}
              onSaved={() => { setTeamEdit(null); setDocketTick((n) => n + 1) }}
            />
          )}

          {REGISTRATION_OPEN ? (
            <RegistrationSection
              key={formKey}
              delegate={session}
              headingLevel={1}
              onReceiptModalToggle={onReceiptModalToggle}
              editDocket={editDocket}
              rootRegId={addRoot}
              onDocketEdited={() => { setEditDocket(null); setDocketTick((n) => n + 1) }}
              onBackToDockets={() => {
                setAddRoot('')
                setDocketTick((n) => n + 1)
                if (typeof document !== 'undefined') {
                  const panel = document.getElementById('my-docket')
                  if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
                }
              }}
            />
          ) : (
            <p style={{ color: '#cbd5e1' }}>Registration is closed at the moment.</p>
          )}
        </div>
      </div>
    )
  }

  /* ── signed out: what registration is, then sign in or create one ── */
  // Development only: ?preview=arenas renders the arena list on its own, so the
  // closed hackathon row can be captured without signing a delegate in. It is
  // stripped from the production build.
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'arenas') {
    return (
      <div className="page-container reveal in" style={{ position: 'relative', zIndex: 10, paddingTop: '110px', paddingBottom: '60px' }}>
        <RegistrationSection
          delegate={null}
          headingLevel={1}
          onReceiptModalToggle={() => {}}
          editDocket={null}
          rootRegId=""
          onDocketEdited={() => {}}
          onBackToDockets={() => {}}
        />
      </div>
    )
  }

  return (
    <div key="signin" className="page-container reveal in screen-slide" style={{ position: 'relative', zIndex: 10, paddingTop: '120px', paddingBottom: '90px' }}>
      {/* Someone arriving from a search result for "YUKTI 27 registration" gets
          the page search promised, not only a sign-in box: what registration
          covers, how it works, what it costs. The sign-in below is the first
          step of it. */}
      <div className="about-frosted-container" style={{ maxWidth: '760px', margin: '0 auto 24px', padding: '32px 34px' }}>
        <span className="mono gold">YUKTI ’27 · DELEGATE ACCESS</span>
        {/* The header's Login button lands on this same page (via /login), so the
            heading has to read correctly for someone coming to sign in as well as
            for someone coming to register for the first time. */}
        <h1 style={{ fontSize: 'clamp(1.5rem, 3.6vw, 2rem)', lineHeight: 1.15, margin: '10px 0 12px' }}>
          Register or sign in for <span className="gold">YUKTI ’27</span>
        </h1>
        <p style={{ color: '#cbd5e1', fontSize: '0.92rem', lineHeight: 1.65, margin: '0 0 14px' }}>
          Registration is open. {MANAGEMENT_EVENTS.length} management events and{' '}
          {CULTURAL_EVENTS.length} cultural events, and the hackathon in its own section.
          Pick every arena you want to enter and pay once for the total.
        </p>
        <ol style={{ color: '#cbd5e1', fontSize: '0.9rem', lineHeight: 1.7, paddingLeft: '20px', margin: '0 0 14px' }}>
          <li>Create an account with your name, email, phone and college. The account is how your docket, receipt and delegate pass stay yours.</li>
          <li>Pick your events. Team arenas collect the roster in the same form.</li>
          <li>Pay once for the whole docket by UPI or card, and your receipt and gate pass appear in the account.</li>
        </ol>
        <p style={{ color: '#cbd5e1', fontSize: '0.9rem', lineHeight: 1.65, margin: 0 }}>
          Fees are charged per event, and per participant for the cultural events, exactly as printed in the
          committee brochures. Every registered participant gets a complimentary ₹50 food coupon.
        </p>
      </div>

      <div className="about-frosted-container" style={{ maxWidth: '560px', margin: '0 auto', padding: '38px 34px' }}>
        <div style={{ textAlign: 'center', marginBottom: '26px' }}>
          <span className="mono gold">YUKTI ’27 · DELEGATE ACCESS</span>
          <h2 style={{ fontSize: 'clamp(1.5rem, 3.6vw, 2rem)', lineHeight: 1.15, margin: '10px 0 8px' }}>
            Delegate <span className="gold">Login</span>
          </h2>
        </div>

        {error && <p className="delegate-msg is-error">{error}</p>}
        {notice && <p className="delegate-msg is-ok">{notice}</p>}

        {step === 'email' && (
          <form onSubmit={sendCode} noValidate>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle} htmlFor="dl-email">Email</label>
              <input
                id="dl-email"
                style={fieldStyle}
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@institution.edu"
              />
            </div>
            <p style={{ color: '#94a3b8', fontSize: '0.8rem', lineHeight: 1.6, margin: '0 0 18px' }}>
              No password. We mail a sign-in code to that address; type it on the next screen and you are in.
              A new address creates the account in the same step.
            </p>
            <button type="submit" className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
              {busy ? 'Sending…' : 'Email me a sign-in code'}
            </button>
          </form>
        )}

        {step === 'code' && (
          <div>
            <p style={{ color: '#f8fafc', fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 10px' }}>
              Check your email. We sent a sign-in code to{' '}
              <strong style={{ color: '#F5D77F' }}>{otpEmail}</strong>.
            </p>
            <div style={{ marginBottom: '16px' }}>
              <label style={labelStyle}>Code from the mail</label>
              <DigitCodeField
                length={CODE_LENGTH}
                value={code}
                onChange={(digits) => {
                  setCode(digits)
                  if (codeStatus === 'error') setCodeStatus('idle')
                }}
                onComplete={(digits) => verifyCode(null, digits)}
                status={codeStatus}
                disabled={busy}
              />
              {/* One message at a time: while a code has been refused the banner
                  above says why (expired, too many tries, wrong), so this line
                  stays out of the way instead of saying it twice. */}
              {codeStatus !== 'error' && (
                <p style={{ color: '#94a3b8', fontSize: '0.78rem', lineHeight: 1.55, margin: '10px 0 0' }}>
                  {codeStatus === 'checking'
                    ? 'Checking the code…'
                    : codeStatus === 'ok'
                      ? 'Code accepted.'
                      : `All ${CODE_LENGTH} digits and you are in; there is nothing else to press.`}
                </p>
              )}
              <p style={{ color: '#94a3b8', fontSize: '0.78rem', lineHeight: 1.55, margin: '6px 0 0' }}>
                If the code has not arrived in a minute or two, check your spam or junk folder.
              </p>
            </div>
            <p style={{ color: '#94a3b8', fontSize: '0.8rem', lineHeight: 1.6, margin: '0 0 16px' }}>
              A code works once and expires within the hour. Still nothing? Send a new code below.
            </p>
            <button
              type="button"
              className="btn"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={sendCode}
              disabled={busy || cooldown > 0}
            >
              {busy ? 'Sending…' : cooldown > 0 ? `New code in ${cooldown}s` : 'Send a new code'}
            </button>
            <div style={{ textAlign: 'center', marginTop: '14px' }}>
              <button
                type="button"
                className="delegate-link"
                onClick={() => { setStep('email'); setCode(''); setOtpEmail(''); reset() }}
              >
                Use a different email
              </button>
            </div>
          </div>
        )}

        {step === 'profile' && (
          <form onSubmit={saveProfile} noValidate>
            <p style={{ color: '#cbd5e1', fontSize: '0.9rem', lineHeight: 1.65, margin: '0 0 16px' }}>
              One last step. These three go on your docket and your gate pass.
            </p>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle} htmlFor="dl-name">Full name</label>
              <input id="dl-name" style={fieldStyle} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '18px' }}>
              <div>
                <label style={labelStyle} htmlFor="dl-phone">Phone</label>
                <input id="dl-phone" style={fieldStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" />
              </div>
              <div>
                <label style={labelStyle} htmlFor="dl-college">College</label>
                <input id="dl-college" style={fieldStyle} value={college} onChange={(e) => setCollege(e.target.value)} placeholder="Your college" />
              </div>
            </div>
            <label
              htmlFor="dl-consent"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '10px',
                margin: '0 0 18px',
                color: '#cbd5e1',
                fontSize: '0.82rem',
                lineHeight: 1.55,
                cursor: 'pointer',
              }}
            >
              <input
                id="dl-consent"
                type="checkbox"
                checked={contactConsent}
                onChange={(e) => setContactConsent(e.target.checked)}
                style={{ marginTop: '3px', width: '16px', height: '16px', accentColor: '#C59B3C', flex: '0 0 auto' }}
              />
              <span>I'm okay to be contacted in the future (regarding certifications, awards, marketing and event updates)</span>
            </label>
            <button type="submit" className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
              {busy ? 'Saving…' : 'Save and continue'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
