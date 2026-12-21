import React, { useEffect, useState } from 'react'
import SEOHead from '../utils/SEOHead'
import { fetchPassByCode } from '../utils/passService'
import { loadSession } from '../utils/supabaseAuth'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import '../styles/pass.css'

/**
 * YUKTI '27 — finding a pass.
 *
 * /pass used to answer with the "reference not found" error, which read as if the
 * visitor had done something wrong. It is now a lookup with two ways in:
 *
 *   pass number  the code under the QR, or in the mail. The code is the secret,
 *                so entering it is the same act as opening the link.
 *   docket email the address the docket was registered with. A pass code is
 *                what opens the gate, so it is never handed to anyone who only
 *                knows an address: the address has to be signed in first, and
 *                then the lookup reads that account's own docket.
 *
 * A real miss still says so, in the same voice as the pass page itself.
 */
const normaliseCode = (raw) => {
  let v = String(raw || '').trim().toUpperCase().replace(/\s+/g, '')
  if (!v) return ''
  v = v.replace(/^.*\/P\//, '')
  if (!v.startsWith('YKT-') && /^[A-Z0-9]{6}$/.test(v)) v = `YKT-${v}`
  return v
}

export default function PassLookupPage({ onBackToHome }) {
  const [code, setCode] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')

  useEffect(() => {
    document.title = "Find your pass | YUKTI '27 · TSM Madurai"
  }, [])

  const openPass = (passCode) => {
    window.location.assign(`/p/${encodeURIComponent(passCode)}`)
  }

  const submitCode = async (event) => {
    event.preventDefault()
    const wanted = normaliseCode(code)
    if (!wanted) {
      setNote('Type the pass number from your mail, or the one under the QR on the pass.')
      return
    }
    setNote('')
    setBusy('code')
    const pass = await fetchPassByCode(wanted)
    setBusy('')
    if (pass && pass.code) {
      openPass(pass.code)
      return
    }
    setNote('That pass number does not match a reference. Check the mail we sent when the payment was verified, or ask at the registration desk.')
  }

  const submitEmail = async (event) => {
    event.preventDefault()
    const wanted = String(email || '').trim().toLowerCase()
    if (!wanted) {
      setNote('Type the address the reference was registered with.')
      return
    }
    const session = loadSession()
    if (!session || !session.access_token) {
      setNote('Sign in first with the address on the reference, on the register page, then come back here. A pass code opens the gate, so the address has to be proved before the pass is shown.')
      return
    }
    setNote('')
    setBusy('email')
    try {
      const meRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` },
      })
      const me = meRes.ok ? await meRes.json() : null
      const signedIn = String((me && me.email) || '').toLowerCase()
      if (signedIn && signedIn !== wanted) {
        setNote(`You are signed in as ${signedIn}. Sign in with the address on the reference to open its pass.`)
        return
      }
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/registrations?select=payment_code,status&email=eq.${encodeURIComponent(signedIn || wanted)}`,
        { headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${session.access_token}` } },
      )
      if (!res.ok) {
        setNote('The lookup could not run just now. Try again in a moment, or use the pass number.')
        return
      }
      const rows = await res.json()
      const live = (Array.isArray(rows) ? rows : []).filter(
        (r) => r && r.payment_code && String(r.status || '').toLowerCase() !== 'voided',
      )
      if (!live.length) {
        setNote('No pass on that address yet. A pass appears once the committee has verified the payment.')
        return
      }
      openPass(live[0].payment_code)
    } catch (err) {
      setNote((err && err.message) || 'The lookup could not run just now. Try again in a moment.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="pass-page">
      <SEOHead
        title="Find your pass | YUKTI ’27 · TSM Madurai"
        description="Find your YUKTI '27 delegate pass by pass number, or with the email on your reference."
        path="/pass"
      />
      <div className="pass-shell">
        <div className="pass-lookup">
          <span className="mono gold">YUKTI ’27 · DELEGATE PASS</span>
          <h1 className="pass-lookup-title">Find your pass</h1>
          <p className="pass-lookup-lede">
            Two ways in: the pass number from your mail, or the email the reference was registered with.
          </p>

          <form className="pass-lookup-form" onSubmit={submitCode}>
            <label className="pass-lookup-label" htmlFor="pass-code">TXN / UTR or pass number</label>
            <div className="pass-lookup-row">
              <input
                id="pass-code"
                className="pass-lookup-input"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="423198765432"
                autoComplete="off"
                spellCheck="false"
              />
              <button type="submit" className="btn" disabled={busy === 'code'}>
                {busy === 'code' ? 'Looking…' : 'Open my pass'}
              </button>
            </div>
            <p className="pass-lookup-hint">It is printed under the QR on your pass, and in the mail we sent you.</p>
          </form>

          <div className="pass-lookup-or"><span>or</span></div>

          <form className="pass-lookup-form" onSubmit={submitEmail}>
            <label className="pass-lookup-label" htmlFor="pass-email">Email on the reference</label>
            <div className="pass-lookup-row">
              <input
                id="pass-email"
                className="pass-lookup-input"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@college.edu"
                autoComplete="email"
              />
              <button type="submit" className="btn ghost" disabled={busy === 'email'}>
                {busy === 'email' ? 'Looking…' : 'Find my pass'}
              </button>
            </div>
            <p className="pass-lookup-hint">
              A pass code opens the gate, so we only show it to that address signed in. Not signed in yet? Sign in on the
              register page with this address, then come back.
            </p>
          </form>

          {note && <p className="pass-note pass-lookup-note">{note}</p>}

          <button type="button" className="pass-lookup-back" onClick={onBackToHome}>
            Back to YUKTI ’27
          </button>
        </div>
      </div>
    </div>
  )
}
