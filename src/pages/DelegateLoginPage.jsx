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
import {
  signIn,
  signUp,
  signOut,
  loadSession,
  requestPasswordReset,
  fetchMyDocket,
  resendConfirmation,
} from '../utils/supabaseAuth'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS } from '../utils/confluenceData'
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

export default function DelegateLoginPage({ onReceiptModalToggle }) {
  const [tab, setTab] = useState('signin') // 'signin' | 'signup'
  const [session, setSession] = useState(() => loadSession())
  const [docket, setDocket] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  const [college, setCollege] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // The address a confirmation mail was just sent to. While it is set, the
  // page shows what to do with that mail instead of the sign-in form.
  const [awaiting, setAwaiting] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const [payRow, setPayRow] = useState(null)
  const [docketTick, setDocketTick] = useState(0)

  useEffect(() => {
    document.title = "Delegate Registration | YUKTI ’27 · TSM Madurai"
  }, [])

  const reset = () => { setError(''); setNotice('') }

  // Back to the form, keeping the typed address, when the mail went to the wrong place.
  const useDifferentEmail = () => { setAwaiting(''); reset(); setTab('signup') }

  // A delegate who signs back in later sees the docket they already booked,
  // keyed to their own signed-in email. RLS does the filtering; if the read
  // fails the section simply stays out of the way.
  useEffect(() => {
    let cancelled = false
    if (!session) { setDocket(null); return undefined }
    fetchMyDocket(session).then((rows) => { if (!cancelled) setDocket(rows) })
    return () => { cancelled = true }
  }, [session, docketTick])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((n) => n - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const handleSignIn = async (e) => {
    e.preventDefault()
    reset()
    if (!email.trim() || !password) { setError('Enter your email and password.'); return }
    setBusy(true)
    try {
      const next = await signIn(email, password)
      setSession(next)
      setPassword('')
    } catch (err) {
      // Say what actually happened. An unconfirmed address used to read as a
      // wrong password, which sent people round the signup loop again.
      const code = (err && err.code) || ''
      const target = email.trim().toLowerCase()
      if (code === 'email_not_confirmed') {
        setAwaiting(target)
        setError('That address is not confirmed yet. Open the link in the mail we sent, or send it again below.')
      } else if (code === 'over_email_send_rate_limit' || code === 'over_request_rate_limit') {
        setError('Too many attempts just now. Wait a minute, then try again.')
      } else if (code === 'invalid_credentials') {
        setError('Email or password is wrong. If you signed up a moment ago, confirm your email first.')
      } else {
        setError((err && err.message) || 'Sign-in failed. Check your email and password.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSignUp = async (e) => {
    e.preventDefault()
    reset()
    if (!fullName.trim() || !email.trim() || !password) {
      setError('Name, email and password are required.')
      return
    }
    if (password.length < 8) { setError('Use at least 8 characters for the password.'); return }
    setBusy(true)
    try {
      const out = await signUp({ email, password, fullName, phone, college })
      if (out && out.access_token) {
        setSession(out)
      } else {
        // Confirmation is on: the account exists but nobody is signed in until
        // the link in the mail is opened, so say exactly that.
        setAwaiting(email.trim().toLowerCase())
        setCooldown(60)
        setTab('signin')
      }
      setPassword('')
    } catch (err) {
      setError(err.message || 'Could not create the account.')
    } finally {
      setBusy(false)
    }
  }

  const handleReset = async () => {
    reset()
    if (!email.trim()) { setError('Enter your email first, then choose Forgot password.'); return }
    try {
      await requestPasswordReset(email)
      setNotice('If that address has an account, a reset link is on its way.')
    } catch (err) {
      setError(err.message || 'Could not send the reset link.')
    }
  }

  const handleResend = async () => {
    const target = (awaiting || email).trim().toLowerCase()
    setError('')
    setNotice('')
    if (!target) {
      setError('Enter your email address first.')
      return
    }
    setBusy(true)
    try {
      await resendConfirmation(target)
      setAwaiting(target)
      setNotice(`Sent again. Open the mail at ${target} and click "Confirm email address".`)
      setCooldown(60)
    } catch (err) {
      const code = (err && err.code) || ''
      if (code === 'over_email_send_rate_limit') {
        setError('A mail went out moments ago. Wait a minute, then ask for another.')
        setCooldown(60)
      } else if (code === 'user_not_found' || code === 'email_not_found') {
        setError('No account uses that address yet. Create one below.')
      } else {
        setError((err && err.message) || 'Could not send the confirmation mail.')
      }
    } finally {
      setBusy(false)
    }
  }

  const handleSignOut = async () => {
    try { await signOut(session) } catch { /* the session is dropped locally either way */ }
    setSession(null)
    setEmail('')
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
          {Array.isArray(docket) && docket.length > 0 && (
            <div className="about-frosted-container" style={{ marginBottom: '26px', padding: '26px 28px' }}>
              <span className="mono gold">Your docket</span>
              <p style={{ color: '#cbd5e1', fontSize: '0.85rem', margin: '6px 0 18px' }}>
                What you have already registered for, on this account.
              </p>
              {docket.map((row) => (
                <div key={row.reg_id} style={{ borderTop: '1px solid rgba(197,155,60,0.22)', padding: '14px 0' }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'baseline', justifyContent: 'space-between' }}>
                    <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.72rem', letterSpacing: '0.1em', color: '#F5D77F' }}>
                      {row.reg_id}
                    </span>
                    <span style={{ fontFamily: "'JetBrains Mono',monospace", fontSize: '0.62rem', letterSpacing: '0.12em', textTransform: 'uppercase', color: '#cbb9a0' }}>
                      {row.status || 'Pending Payment'}
                    </span>
                  </div>
                  <div style={{ color: '#f8fafc', fontSize: '0.9rem', marginTop: '6px' }}>
                    {(row.items && row.items.length ? row.items : [{ event_title: row.event_title, quantity: 1 }])
                      .map((i) => (i.quantity > 1 ? `${i.event_title} x${i.quantity}` : i.event_title))
                      .filter(Boolean)
                      .join(' · ') || 'No arena recorded'}
                  </div>
                  <div style={{ color: '#cbd5e1', fontSize: '0.78rem', marginTop: '4px' }}>
                    {row.team_name ? `${row.team_name} · ` : ''}
                    ₹{Number(row.total_amount ?? row.payable_amount ?? 0).toLocaleString('en-IN')}
                    {row.participants ? ` · ${row.participants} participant${row.participants > 1 ? 's' : ''}` : ''}
                  </div>
                  {!String(row.status || '').toLowerCase().includes('verified') && (
                    <div style={{ marginTop: '10px' }}>
                      <button
                        type="button"
                        className="btn ghost"
                        onClick={() => setPayRow(payRow === row.reg_id ? null : row.reg_id)}
                      >
                        {payRow === row.reg_id
                          ? 'Close payment'
                          : String(row.status || '').toLowerCase().includes('submitted')
                            ? 'Send the proof again'
                            : `Pay \u20b9${Number(row.total_amount ?? row.payable_amount ?? 0).toLocaleString('en-IN')} and send the proof`}
                      </button>
                    </div>
                  )}
                  {payRow === row.reg_id && (
                    <div style={{ marginTop: '14px' }}>
                      <UpiPaymentPanel
                        regId={row.reg_id}
                        amount={Number(row.total_amount ?? row.payable_amount ?? 0)}
                        email={row.email || session.email}
                        session={session}
                        onDone={() => { setPayRow(null); setDocketTick((n) => n + 1) }}
                        onBack={() => setPayRow(null)}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {REGISTRATION_OPEN ? (
            <RegistrationSection
              delegate={session}
              headingLevel={1}
              onReceiptModalToggle={onReceiptModalToggle}
            />
          ) : (
            <p style={{ color: '#cbd5e1' }}>Registration is closed at the moment.</p>
          )}
        </div>
      </div>
    )
  }

  /* ── signed out: what registration is, then sign in or create one ── */
  return (
    <div className="page-container reveal in" style={{ position: 'relative', zIndex: 10, paddingTop: '120px', paddingBottom: '90px' }}>
      {/* Someone arriving from a search result for "YUKTI 27 registration" gets
          the page search promised, not only a sign-in box: what registration
          covers, how it works, what it costs. The sign-in below is the first
          step of it. */}
      <div className="about-frosted-container" style={{ maxWidth: '760px', margin: '0 auto 24px', padding: '32px 34px' }}>
        <span className="mono gold">YUKTI ’27 · DELEGATE REGISTRATION</span>
        <h1 style={{ fontSize: 'clamp(1.5rem, 3.6vw, 2rem)', lineHeight: 1.15, margin: '10px 0 12px' }}>
          Register for <span className="gold">YUKTI ’27</span>
        </h1>
        <p style={{ color: '#cbd5e1', fontSize: '0.92rem', lineHeight: 1.65, margin: '0 0 14px' }}>
          Registration is open. {MANAGEMENT_EVENTS.length + 1} management tracks
          ({MANAGEMENT_EVENTS.length} arenas plus the flagship hackathon) and {CULTURAL_EVENTS.length} cultural
          events. Pick every arena you want to enter and pay once for the total.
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

        <div className="delegate-tabs">
          <button
            type="button"
            className={`delegate-tab ${tab === 'signin' ? 'is-on' : ''}`}
            onClick={() => { setTab('signin'); setAwaiting(''); reset() }}
          >
            Sign In
          </button>
          <button
            type="button"
            className={`delegate-tab ${tab === 'signup' ? 'is-on' : ''}`}
            onClick={() => { setTab('signup'); setAwaiting(''); reset() }}
          >
            Create Account
          </button>
        </div>

        {error && <p className="delegate-msg is-error">{error}</p>}
        {notice && <p className="delegate-msg is-ok">{notice}</p>}

        {awaiting ? (
          <div>
            <p style={{ color: '#f8fafc', fontSize: '0.95rem', lineHeight: 1.6, margin: '0 0 12px' }}>
              Check your email. We sent a confirmation link to{' '}
              <strong style={{ color: '#F5D77F' }}>{awaiting}</strong>.
            </p>
            <ol style={{ color: '#cbd5e1', fontSize: '0.88rem', lineHeight: 1.7, paddingLeft: '20px', margin: '0 0 16px' }}>
              <li>Open the mail from YUKTI ’27 (noreply@yuktitsm.com).</li>
              <li>Click “Confirm email address”. You land back on this site, confirmed and signed in.</li>
              <li>Then pick your arenas and pay once for the docket.</li>
            </ol>
            <p style={{ color: '#94a3b8', fontSize: '0.8rem', lineHeight: 1.6, margin: '0 0 18px' }}>
              Nothing in the inbox? Look in spam, or send it again below.
            </p>
            <button
              type="button"
              className="btn"
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={handleResend}
              disabled={busy || cooldown > 0}
            >
              {busy ? 'Sending…' : cooldown > 0 ? `Send it again in ${cooldown}s` : 'Send the confirmation email again'}
            </button>
            <div style={{ textAlign: 'center', marginTop: '14px' }}>
              <button type="button" className="delegate-link" onClick={useDifferentEmail}>
                Wrong address? Use a different one
              </button>
            </div>
          </div>
        ) : tab === 'signin' ? (
          <form onSubmit={handleSignIn} noValidate>
            <div style={{ marginBottom: '16px' }}>
              <label style={labelStyle} htmlFor="dl-email">Email</label>
              <input id="dl-email" style={fieldStyle} type="email" autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@institution.edu" />
            </div>
            <div style={{ marginBottom: '10px' }}>
              <label style={labelStyle} htmlFor="dl-pass">Password</label>
              <input id="dl-pass" style={fieldStyle} type="password" autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '12px', marginBottom: '20px' }}>
              <button type="button" className="delegate-link" onClick={handleResend} disabled={busy}>
                Resend confirmation email
              </button>
              <button type="button" className="delegate-link" onClick={handleReset}>Forgot password?</button>
            </div>
            <button type="submit" className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
              {busy ? 'Signing in…' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignUp} noValidate>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle} htmlFor="dl-name">Full name</label>
              <input id="dl-name" style={fieldStyle} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" />
            </div>
            <div style={{ marginBottom: '14px' }}>
              <label style={labelStyle} htmlFor="dl-email2">Email</label>
              <input id="dl-email2" style={fieldStyle} type="email" autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@institution.edu" />
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
              <div>
                <label style={labelStyle} htmlFor="dl-phone">Phone</label>
                <input id="dl-phone" style={fieldStyle} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="10-digit number" />
              </div>
              <div>
                <label style={labelStyle} htmlFor="dl-college">College</label>
                <input id="dl-college" style={fieldStyle} value={college} onChange={(e) => setCollege(e.target.value)} placeholder="Your college" />
              </div>
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={labelStyle} htmlFor="dl-pass2">Password</label>
              <input id="dl-pass2" style={fieldStyle} type="password" autoComplete="new-password"
                value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
            </div>
            <button type="submit" className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy}>
              {busy ? 'Creating…' : 'Create Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
