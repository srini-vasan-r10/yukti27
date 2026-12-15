/**
 * YUKTI '27 — Email confirmation landing (/confirm).
 *
 * The confirmation mail brings a delegate back here with the tokens in the URL
 * fragment. This page turns them into a session and says, in words, that the
 * address is confirmed. Opened without a link, it is where a missed mail gets
 * sent again, so nobody has to sign up a second time to receive a second one.
 */
import React, { useEffect, useState } from 'react'
import { clearAuthHash, loadSession, readEmailConfirmation, resendConfirmation } from '../utils/supabaseAuth'

const RESEND_COOLDOWN = 60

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

export default function ConfirmEmailPage({ navigateTo }) {
  // 'checking' while the fragment is read, then one of the three real states.
  const [state, setState] = useState('checking')
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    document.title = "Confirm your email | YUKTI ’27 · TSM Madurai"
    const result = readEmailConfirmation()
    if (result && result.session) {
      clearAuthHash()
      setEmail(result.session.email || '')
      setState('confirmed')
      return
    }
    if (result && result.error) {
      clearAuthHash()
      setError(
        /expired/i.test(result.error) || /expired/i.test(result.description)
          ? 'That confirmation link has expired. Send a fresh one below.'
          : result.description || 'That confirmation link did not work. Send a fresh one below.',
      )
      setState('expired')
      return
    }
    const existing = loadSession()
    if (existing && existing.email) setEmail(existing.email)
    setState('waiting')
  }, [])

  useEffect(() => {
    if (cooldown <= 0) return undefined
    const timer = setTimeout(() => setCooldown((n) => n - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const handleResend = async (e) => {
    if (e) e.preventDefault()
    const target = email.trim().toLowerCase()
    setError('')
    setNote('')
    if (!target) {
      setError('Enter the email address you signed up with.')
      return
    }
    setBusy(true)
    try {
      await resendConfirmation(target)
      setNote(`Sent. Open the mail at ${target} and click "Confirm email address".`)
      setCooldown(RESEND_COOLDOWN)
      setState('waiting')
    } catch (err) {
      const code = (err && err.code) || ''
      if (code === 'over_email_send_rate_limit') {
        setError('A mail went out moments ago. Wait a minute, then ask for another.')
        setCooldown(RESEND_COOLDOWN)
      } else if (code === 'user_not_found' || code === 'email_not_found') {
        setError('No account uses that address yet. Create one on the registration page.')
      } else {
        setError((err && err.message) || 'Could not send the confirmation mail.')
      }
    } finally {
      setBusy(false)
    }
  }

  const goToRegister = (e) => {
    if (e) e.preventDefault()
    if (navigateTo) navigateTo('portal')
    else window.location.assign('/register')
  }

  return (
    <div
      className="page-container reveal in"
      style={{ position: 'relative', zIndex: 10, paddingTop: '120px', paddingBottom: '90px' }}
    >
      <div className="about-frosted-container" style={{ maxWidth: '600px', margin: '0 auto', padding: '36px 34px' }}>
        <span className="mono gold">YUKTI ’27 · EMAIL CONFIRMATION</span>

        {state === 'checking' && (
          <>
            <h1 style={{ fontSize: 'clamp(1.4rem, 3.4vw, 1.9rem)', lineHeight: 1.15, margin: '10px 0 10px' }}>
              Checking your link…
            </h1>
            <p style={{ color: '#cbd5e1', fontSize: '0.9rem', margin: 0 }}>One moment.</p>
          </>
        )}

        {state === 'confirmed' && (
          <>
            <h1 style={{ fontSize: 'clamp(1.4rem, 3.4vw, 1.9rem)', lineHeight: 1.15, margin: '10px 0 10px' }}>
              Email <span className="gold">confirmed</span>
            </h1>
            <p style={{ color: '#cbd5e1', fontSize: '0.92rem', lineHeight: 1.65, margin: '0 0 8px' }}>
              {email ? <><strong style={{ color: '#f8fafc' }}>{email}</strong> is confirmed and you are signed in on this browser.</> : 'Your address is confirmed and you are signed in on this browser.'}
            </p>
            <p style={{ color: '#cbd5e1', fontSize: '0.9rem', lineHeight: 1.65, margin: '0 0 22px' }}>
              Next: pick your arenas, pay once for the docket, and your receipt and gate pass stay in this account.
            </p>
            <button type="button" className="btn" style={{ width: '100%', justifyContent: 'center' }} onClick={goToRegister}>
              Go to registration
            </button>
            <p style={{ color: '#94a3b8', fontSize: '0.78rem', lineHeight: 1.6, margin: '14px 0 0' }}>
              On another device, sign in with the same email and password.
            </p>
          </>
        )}

        {(state === 'expired' || state === 'waiting') && (
          <>
            <h1 style={{ fontSize: 'clamp(1.4rem, 3.4vw, 1.9rem)', lineHeight: 1.15, margin: '10px 0 10px' }}>
              {state === 'expired' ? 'That link has expired' : 'Open the link in your inbox'}
            </h1>
            <p style={{ color: '#cbd5e1', fontSize: '0.9rem', lineHeight: 1.65, margin: '0 0 16px' }}>
              The confirmation mail comes from <strong style={{ color: '#f8fafc' }}>noreply@yuktitsm.com</strong> with
              the subject “Confirm your email address”. Click the button in it and you land back here, confirmed and
              signed in. Check spam if it is not in the inbox.
            </p>
            {error && <p className="delegate-msg is-error">{error}</p>}
            {note && <p className="delegate-msg is-ok">{note}</p>}
            <form onSubmit={handleResend} noValidate>
              <div style={{ marginBottom: '16px' }}>
                <label style={labelStyle} htmlFor="cf-email">Email address</label>
                <input
                  id="cf-email"
                  style={fieldStyle}
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@institution.edu"
                />
              </div>
              <button type="submit" className="btn" style={{ width: '100%', justifyContent: 'center' }} disabled={busy || cooldown > 0}>
                {busy ? 'Sending…' : cooldown > 0 ? `Send again in ${cooldown}s` : 'Send the confirmation email again'}
              </button>
            </form>
            <p style={{ color: '#94a3b8', fontSize: '0.8rem', lineHeight: 1.6, margin: '16px 0 0' }}>
              Already confirmed? <a className="delegate-link" href="/register" onClick={goToRegister}>Sign in</a>.
              Not signed up yet? <a className="delegate-link" href="/register" onClick={goToRegister}>Create an account</a>.
            </p>
          </>
        )}
      </div>
    </div>
  )
}
