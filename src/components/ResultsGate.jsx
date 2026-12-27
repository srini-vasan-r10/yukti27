import React, { useEffect, useState } from 'react'
import { loadSession, fetchMyRole, signIn, signOut, requestEmailCode, verifyEmailCode } from '../utils/supabaseAuth'

/**
 * The way in to the results pages.
 *
 * The deck and the delegate cards are private until the fest opens. Their
 * addresses are unguessable, linked from nowhere, kept out of the sitemap and
 * noindex, and on top of that this card asks for a committee account: an
 * account with a row in public.roles, the super admin included, goes straight
 * through, and everyone else sees a sign-in form and nothing else.
 */
export default function ResultsGate({
  children,
  requireSuperAdmin = false,
  kicker = 'YUKTI ’27 · Results',
  title = 'Committee sign-in',
  note = 'This page is private. Sign in with a committee account to open it.',
  onSession,
}) {
  const [session, setSession] = useState(() => loadSession())
  const [role, setRole] = useState(null)
  const [checking, setChecking] = useState(() => Boolean(loadSession()))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('password')
  const [code, setCode] = useState('')
  const [codeSent, setCodeSent] = useState(false)

  // The page around the gate needs the session the gate found, so it can hand
  // it to the editors inside instead of each one reading the browser again.
  useEffect(() => {
    onSession?.(session)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session])

  useEffect(() => {
    if (!session) {
      setChecking(false)
      setRole(null)
      return undefined
    }
    let cancelled = false
    setChecking(true)
    fetchMyRole(session.access_token)
      .then((row) => {
        if (!cancelled) setRole(row && row.is_active === false ? null : row)
      })
      .catch(() => {
        if (!cancelled) setRole(null)
      })
      .finally(() => {
        if (!cancelled) setChecking(false)
      })
    return () => {
      cancelled = true
    }
  }, [session])

  if (checking) {
    return (
      <div className="wk-gate">
        <p className="wk-gate-note">Checking this browser…</p>
      </div>
    )
  }

  if (role && (!requireSuperAdmin || role.role === 'super_admin')) return children

  // A committee account that is not the super admin gets the door, not the
  // desk: the entry page is the one account's alone.
  if (role) {
    return (
      <div className="wk-gate">
        <div className="wk-gate-card">
          <span className="wk-gate-kicker">{kicker}</span>
          <h1 className="wk-gate-title">Not your desk</h1>
          <p className="wk-gate-note">
            This page belongs to the super admin. {role.display_name || session?.email || 'This account'} is
            signed in as {role.role ? role.role.replace(/_/g, ' ') : 'a committee member'}.
          </p>
          <button
            className="wk-gate-btn"
            type="button"
            onClick={async () => {
              await signOut(session)
              setSession(null)
              setRole(null)
            }}
          >
            Sign out
          </button>
        </div>
      </div>
    )
  }

  const mailCode = async () => {
    if (busy) return
    if (!email.trim()) {
      setError('Enter the email your committee account uses.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await requestEmailCode(email.trim())
      setCodeSent(true)
      setNotice(`A six-digit code is on its way to ${email.trim().toLowerCase()}.`)
    } catch (err) {
      setError((err && err.message) || 'The code could not be sent just now.')
    } finally {
      setBusy(false)
    }
  }

  const submitCode = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !code.trim()) {
      setError('Enter the email and the six-digit code.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const next = await verifyEmailCode(email.trim(), code.trim())
      setSession(next)
      setCode('')
    } catch (err) {
      setError((err && err.message) || 'That code did not work.')
    } finally {
      setBusy(false)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    if (busy) return
    if (!email.trim() || !password) {
      setError('Enter the email and password for your committee account.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const next = await signIn(email.trim(), password)
      setSession(next)
      setPassword('')
    } catch (err) {
      setError((err && err.message) || 'That email and password did not work.')
    } finally {
      setBusy(false)
    }
  }

  const field = (id, label, props) => (
    <>
      <label className="wk-gate-label" htmlFor={id}>{label}</label>
      <input id={id} className="wk-gate-field" {...props} />
    </>
  )

  if (mode === 'code') {
    return (
      <div className="wk-gate">
        <form className="wk-gate-card" onSubmit={submitCode}>
          <span className="wk-gate-kicker">{kicker}</span>
          <h1 className="wk-gate-title">{title}</h1>
          <p className="wk-gate-note">We will mail a six-digit code to the address your committee account uses.</p>
          {field('wk-gate-code-email', 'Email', {
            type: 'email',
            autoComplete: 'username',
            value: email,
            onChange: (e) => setEmail(e.target.value),
          })}
          {!codeSent ? (
            <button className="wk-gate-btn" type="button" onClick={mailCode} disabled={busy}>
              {busy ? 'Sending…' : 'Mail me a code'}
            </button>
          ) : (
            <>
              {field('wk-gate-code', 'Six-digit code', {
                type: 'text',
                inputMode: 'numeric',
                autoComplete: 'one-time-code',
                value: code,
                onChange: (e) => setCode(e.target.value),
              })}
              <button className="wk-gate-btn" type="submit" disabled={busy}>
                {busy ? 'Checking…' : 'Open the page'}
              </button>
            </>
          )}
          {notice && <p className="wk-gate-notice">{notice}</p>}
          {error && <p className="wk-gate-error">{error}</p>}
          <button
            className="wk-gate-switch"
            type="button"
            onClick={() => {
              setMode('password')
              setError('')
              setNotice('')
            }}
          >
            Use a password instead
          </button>
        </form>
      </div>
    )
  }

  return (
    <div className="wk-gate">
      <form className="wk-gate-card" onSubmit={submit}>
        <span className="wk-gate-kicker">{kicker}</span>
        <h1 className="wk-gate-title">{title}</h1>
        <p className="wk-gate-note">{note}</p>
        <label className="wk-gate-label" htmlFor="wk-gate-email">Email</label>
        <input
          id="wk-gate-email"
          className="wk-gate-field"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <label className="wk-gate-label" htmlFor="wk-gate-password">Password</label>
        <input
          id="wk-gate-password"
          className="wk-gate-field"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="wk-gate-error">{error}</p>}
        <button className="wk-gate-btn" type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <button
          className="wk-gate-switch"
          type="button"
          onClick={() => {
            setMode('code')
            setError('')
          }}
        >
          Mail me a sign-in code instead
        </button>
      </form>
    </div>
  )
}
