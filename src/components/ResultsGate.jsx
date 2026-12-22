import React, { useEffect, useState } from 'react'
import { loadSession, fetchMyRole, signIn } from '../utils/supabaseAuth'

/**
 * The way in to the results pages.
 *
 * The deck and the delegate cards are private until the fest opens. Their
 * addresses are unguessable, linked from nowhere, kept out of the sitemap and
 * noindex, and on top of that this card asks for a committee account: an
 * account with a row in public.roles, the super admin included, goes straight
 * through, and everyone else sees a sign-in form and nothing else.
 */
export default function ResultsGate({ children }) {
  const [session, setSession] = useState(() => loadSession())
  const [role, setRole] = useState(null)
  const [checking, setChecking] = useState(() => Boolean(loadSession()))
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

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

  if (role) return children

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

  return (
    <div className="wk-gate">
      <form className="wk-gate-card" onSubmit={submit}>
        <span className="wk-gate-kicker">YUKTI ’27 · Results</span>
        <h1 className="wk-gate-title">Committee sign-in</h1>
        <p className="wk-gate-note">This page is private. Sign in with a committee account to open it.</p>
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
      </form>
    </div>
  )
}
