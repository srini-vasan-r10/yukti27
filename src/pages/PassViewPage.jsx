import React, { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import TicketPass from '../components/TicketPass'
import PassWindow from '../components/PassWindow'
import { fetchPassByCode, passUrl, emailMyPass } from '../utils/passService'
import { downloadPassPdf } from '../utils/passPdf'
import { loadSession } from '../utils/supabaseAuth'
import '../styles/pass.css'

/**
 * YUKTI '27 — the public side of a delegate pass.
 *
 * The QR on a pass points at /p/<code>. This page reads exactly one pass by its
 * code and shows nothing else: no list, no search, no other delegate. The code
 * is the only key, so a pass link is not a way into the registrations.
 */
export default function PassViewPage() {
  const [state, setState] = useState({ loading: true, pass: null, url: '' })
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const code = decodeURIComponent((window.location.pathname.split('/p/')[1] || '').replace(/\/+$/, ''))

  useEffect(() => {
    document.title = "Delegate Pass | YUKTI '27 \u00b7 TSM"
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'robots')
    meta.setAttribute('content', 'noindex, nofollow, noarchive')
    document.head.appendChild(meta)
    return () => {
      if (meta.parentNode) meta.parentNode.removeChild(meta)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    if (!code) {
      setState({ loading: false, pass: null, url: '' })
      return undefined
    }
    fetchPassByCode(code).then(async (pass) => {
      if (cancelled) return
      setState({ loading: false, pass: pass || null, url: pass && pass.code ? await passUrl(pass.code) : '' })
    })
    return () => { cancelled = true }
  }, [code])

  return (
    <div className="pass-page">
      <div className="pass-shell">
        {state.loading && <p className="pass-note">{'Reading the pass…'}</p>}
        {!state.loading && !state.pass && (
          <div className="pass-empty">
            <span className="mono gold">No pass found</span>
            <p>That code does not match a reference. Check the link in the mail, or ask at the registration desk.</p>
          </div>
        )}
        {state.pass && (
          <>
            <div className="pass-ticket-view">
              <PassWindow>
                <TicketPass pass={state.pass} passUrl={state.url} />
              </PassWindow>
            </div>
            <section className="pass-mobile-view" aria-label="Digital delegate pass">
              <div className="pass-mobile-heading mono gold">YUKTI '27 · DELEGATE PASS</div>
              <div className="pass-mobile-qr">
                <QRCodeSVG
                  value={state.url}
                  size={280}
                  bgColor="#ffffff"
                  fgColor="#0b0514"
                  level="M"
                  title="Scan to open this delegate pass"
                />
              </div>
              <div className="pass-mobile-code-label">PASS CODE</div>
              <div className="pass-mobile-code">{state.pass.code || state.pass.reg_id}</div>
              {String(state.pass.utr || '').trim() && (
                <div className="pass-mobile-utr">UTR {String(state.pass.utr).trim()}</div>
              )}
            </section>
            <div className="pass-actions">
              <button
                type="button"
                className="btn"
                disabled={busy === 'pdf'}
                onClick={async () => {
                  setNote('')
                  setBusy('pdf')
                  try {
                    await downloadPassPdf(state.pass, state.url)
                  } catch (err) {
                    setNote((err && err.message) || 'The PDF could not be drawn.')
                  } finally {
                    setBusy('')
                  }
                }}
              >
                {busy === 'pdf' ? 'Drawing the PDF…' : <><span className="pass-desktop-label">Download PDF</span><span className="pass-mobile-label">Download pass</span></>}
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={busy === 'mail'}
                onClick={async () => {
                  setNote('')
                  setBusy('mail')
                  try {
                    const session = loadSession()
                    const out = await emailMyPass(state.pass, state.url, session && session.access_token)
                    if (out && out.sent) setNote(`Sent to ${out.to || state.pass.email}. It should arrive in a minute.`)
                    else if (out && out.reason === 'signed_out') setNote('Sign in with your email on the registration page, then press this again. The pass goes to the address that signed in.')
                    else if (out && out.reason === 'wait') setNote('A pass just went out to you. Give it a minute, then try again.')
                    else if (out && out.reason === 'not_your_pass') setNote('This pass belongs to a different address. Sign in with the email you registered with.')
                    else if (out && out.reason === 'not_verified') setNote('The pass goes out once the committee verifies the payment.')
                    else setNote('The pass could not be mailed just now. Download the PDF instead.')
                  } catch (err) {
                    setNote((err && err.message) || 'The pass could not be mailed just now.')
                  } finally {
                    setBusy('')
                  }
                }}
              >
                {busy === 'mail' ? 'Sending…' : 'Email me the pass'}
              </button>
            </div>
            {note && <p className="pass-note">{note}</p>}
          </>
        )}
      </div>
    </div>
  )
}
