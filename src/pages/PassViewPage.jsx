import React, { useEffect, useState } from 'react'
import TicketPass from '../components/TicketPass'
import { fetchPassByCode, passUrl, sendPass } from '../utils/passService'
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
            <p>That code does not match a docket. Check the link in the mail, or ask at the registration desk.</p>
          </div>
        )}
        {state.pass && (
          <>
            <TicketPass pass={state.pass} passUrl={state.url} />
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
                {busy === 'pdf' ? 'Drawing the PDF…' : 'Download PDF'}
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
                    const out = await sendPass(state.pass.reg_id, session && session.access_token, state.pass.email)
                    if (out && out.sent) setNote(`Sent to ${out.to || state.pass.email}.`)
                    else if (out && out.already) setNote(`Already mailed to ${state.pass.email}.`)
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
