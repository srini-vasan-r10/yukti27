import React, { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ensurePaymentCode,
  buildUpiUri,
  uploadProof,
  attachProof,
  PROOF_ACCEPT_ATTR,
} from '../utils/paymentProofService'
import { ensureFreshSession } from '../utils/supabaseAuth'
import { claimHandle } from '../utils/upiHandleService'
import { canReadUtr, readUtrFromImage } from '../utils/utrOcr'

const rupees = (value) => `\u20b9${Number(value || 0).toLocaleString('en-IN')}`

/**
 * YUKTI '27 — the payment step of a docket.
 *
 * Two ways to pay sit side by side. Online is not switched on until the gateway
 * keys arrive, so UPI is the live one: pay to the committee handle with the
 * docket number in the note, then send the screenshot and the UTR. Nothing here
 * marks anything paid. A committee member does that after looking at the proof.
 */
export default function UpiPaymentPanel({ regId, amount, email, session, onDone, onBack }) {
  const [choice, setChoice] = useState('upi')
  const [upiHandle, setUpiHandle] = useState(null)
  const [payee, setPayee] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [file, setFile] = useState(null)
  const [utr, setUtr] = useState('')
  const [read, setRead] = useState({ state: 'idle', note: '' })
  const [codeEcho, setCodeEcho] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      // The backend picks the handle: the one still under its 24-hour cap, and
      // the same one this docket already holds if it has one.
      let handle = ''
      let member = ''
      try {
        const fresh = (await ensureFreshSession(session)) || session
        const claimed = await claimHandle(regId, fresh?.access_token)
        handle = claimed?.handle || ''
        member = claimed?.member_name || ''
      } catch (err) {
        if (!cancelled) setError(err.message || 'No UPI handle is free right now. Tell the committee.')
      }
      if (cancelled) return
      setUpiHandle(handle || '')
      setPayee(member)
      if (handle) {
        try {
          const fresh = (await ensureFreshSession(session)) || session
          const issued = await ensurePaymentCode(regId, fresh?.access_token)
          if (!cancelled) setCode(issued)
        } catch (err) {
          if (!cancelled) setError(err.message || 'Could not issue your payment code.')
        }
      }
      if (!cancelled) setLoading(false)
    })()
    return () => { cancelled = true }
  }, [regId, session])

  const upiUri = useMemo(() => {
    if (!upiHandle || !code) return ''
    // The note carries this delegate's docket number, so the payment shows up in
    // the committee's UPI statement against that docket. The payee name is the
    // committee's collection account.
    return buildUpiUri({ vpa: upiHandle, amount, note: regId, payee: payee || 'YUKTI 27 TSM' })
  }, [upiHandle, code, amount, payee, regId])

  // The read runs beside the form, never in front of it: the delegate can type
  // the UTR and send while it is still going, exactly as before this existed.
  const readRun = useRef(0)
  const utrTyped = useRef(false)

  const readScreenshot = async (picked) => {
    const run = readRun.current + 1
    readRun.current = run
    if (!canReadUtr(picked)) {
      setRead({
        state: 'skipped',
        note: 'For a PDF, type the UTR from your UPI app. We can only read it out of a picture.',
      })
      return
    }
    setRead({ state: 'reading', note: 'Reading the UTR from your screenshot\u2026' })
    let found = null
    try {
      found = await readUtrFromImage(picked)
    } catch {
      found = null
    }
    if (readRun.current !== run) return
    if (found && found.value) {
      // A number the delegate has already typed themselves is never overwritten.
      setUtr((current) => (current.trim() && utrTyped.current ? current : found.value))
      setRead({
        state: 'filled',
        note: `Read from your screenshot: ${found.value}. Check it against your app before sending.`,
      })
      return
    }
    setRead({
      state: 'empty',
      note: 'Could not read the UTR from this screenshot. Type it from your app \u2014 it is on the same screen.',
    })
  }

  const pickFile = (event) => {
    const picked = event.target.files && event.target.files[0]
    setError('')
    if (!picked) {
      setFile(null)
      readRun.current += 1
      setRead({ state: 'idle', note: '' })
      return
    }
    if (picked.size > 5 * 1024 * 1024) {
      setError('That file is larger than 5 MB. Send a smaller screenshot.')
      setFile(null)
      setRead({ state: 'idle', note: '' })
      return
    }
    setFile(picked)
    readScreenshot(picked)
  }

  /** Copies the payment code, so nobody has to read it off the top of the panel
   *  and retype it from memory. Falls back to a selectable range where the
   *  clipboard API is blocked. */
  const copyCode = async () => {
    const value = String(code || '')
    if (!value) return
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value)
      } else {
        const box = document.createElement('textarea')
        box.value = value
        box.style.position = 'fixed'
        box.style.opacity = '0'
        document.body.appendChild(box)
        box.select()
        document.execCommand('copy')
        box.remove()
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError(`Could not copy. The code is ${value}`)
    }
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!file) { setError('Attach the screenshot of your payment first.'); return }
    if (utr.trim().length < 6) { setError('Type the UTR or reference number from your UPI app.'); return }
    if (code && codeEcho.trim().toUpperCase() !== code.toUpperCase()) {
      setError(`Type the code exactly as shown above: ${code}`)
      return
    }

    setBusy(true)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const token = fresh?.access_token
      if (!token) throw new Error('Your session expired. Sign in again and open this docket.')
      const path = await uploadProof({ file, regId, email: email || fresh.email, token })
      await attachProof({ regId, path, utr: utr.trim(), token })
      if (onDone) onDone({ status: 'Payment Submitted', utr: utr.trim(), code })
    } catch (err) {
      setError(err.message || 'Could not send the payment proof.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="upi-panel">
      <div className="upi-head">
        <span className="mono gold">Payment</span>
        <h3>Pay {rupees(amount)}</h3>
        <p className="upi-sub">
          Docket <span className="mono">{regId}</span>
        </p>
      </div>

      <div className="upi-choice">
        <button
          type="button"
          className={`upi-choice-btn${choice === 'upi' ? ' is-on' : ''}`}
          onClick={() => setChoice('upi')}
        >
          <span className="mono">Pay by UPI QR</span>
          <em>Any UPI app &middot; instant</em>
        </button>
        <button
          type="button"
          className={`upi-choice-btn${choice === 'online' ? ' is-on' : ''}`}
          onClick={() => setChoice('online')}
        >
          <span className="mono">Pay online</span>
          <em>Card, netbanking &middot; being switched on</em>
        </button>
      </div>

      {choice === 'online' && (
        <div className="upi-note">
          Card and netbanking open once the payment gateway keys are in place. Until then, pay by UPI
          below, or at the campus registration desk. Your docket is already saved.
        </div>
      )}

      {choice === 'upi' && loading && <div className="upi-note">Preparing your payment code&hellip;</div>}

      {choice === 'upi' && !loading && !upiHandle && (
        <div className="upi-note">
          UPI collection is not switched on yet. Your docket is saved as Pending Payment, and the fee
          is collected at the campus registration desk.
        </div>
      )}

      {choice === 'upi' && !loading && upiHandle && (
        <>
          <div className="upi-code-block">
            <div className="upi-code-label mono">Your payment code</div>
            <div className="upi-code">{code || '\u2014'}</div>
            {code && (
              <button type="button" className="upi-copy" onClick={copyCode}>
                {copied ? 'Copied' : 'Copy this code'}
              </button>
            )}
            <div className="upi-code-line">
              Your docket number goes into the UPI note where your app keeps it. Some apps drop the
              note, so the UTR / reference number you type below is what the committee matches your
              payment on.
            </div>
          </div>

          <div className="upi-pay">
            <div className="upi-qr">
              {upiUri ? (
                <QRCodeSVG value={upiUri} size={172} bgColor="#ffffff" fgColor="#0b0514" level="M" />
              ) : (
                <div className="upi-qr-empty mono">QR pending</div>
              )}
            </div>
            <div className="upi-pay-side">
              <div className="upi-amount">{rupees(amount)}</div>
              <div className="upi-handle mono">{upiHandle}</div>
              <a className="btn upi-open" href={upiUri || '#'}>Open my UPI app</a>
              <p className="upi-fineprint">
                The link carries the amount and your docket number. If your app asks, confirm the
                payee name before paying. If the note does not show up in your app, nothing is lost:
                your UTR below is what we match on.
              </p>
              <p className="upi-fineprint">
                You are paying YUKTI &rsquo;27 at TSM, to the committee&rsquo;s collection QR. A
                committee member checks every payment against your screenshot and UTR before your
                seat is confirmed.
              </p>
            </div>
          </div>

          <ol className="upi-steps">
            <li><strong>Pay {rupees(amount)}</strong> to {upiHandle} from any UPI app. Your docket number <span className="mono">{regId}</span> rides in the note when your app keeps it.</li>
            <li><strong>Take a screenshot</strong> of the payment confirmation.</li>
            <li><strong>Upload the screenshot below</strong>, then type the UTR / reference number from your app and your payment code. The UTR is how the committee finds your payment.</li>
            <li>A committee member checks it and marks it verified. <strong>That</strong> is what makes it paid.</li>
          </ol>

          <form className="upi-form" onSubmit={submit}>
            <div className="upi-form-head">
              <span className="mono gold">Send the payment for verification</span>
            </div>

            <label className="upi-file">
              <input type="file" accept={PROOF_ACCEPT_ATTR} onChange={pickFile} />
              <span className="upi-file-btn">Choose screenshot</span>
              <span className="upi-file-name">
                {file ? `${file.name} \u00b7 ${Math.round(file.size / 1024)} KB` : 'PNG, JPG or PDF, up to 5 MB'}
              </span>
            </label>

            <div className="fields-row-2">
              <div className="field-group">
                <label className="mono">UTR / reference number *</label>
                <input
                  className="portal-input"
                  value={utr}
                  onChange={(e) => { utrTyped.current = true; setUtr(e.target.value) }}
                  placeholder="The 12-digit UTR from your UPI app"
                  inputMode="numeric"
                />
                {read.note && (
                  <p className={`upi-fineprint upi-utr-read is-${read.state}`} role="status" aria-live="polite">
                    {read.note}
                  </p>
                )}
              </div>
              <div className="field-group">
                <label className="mono">Your payment code *</label>
                {/* The code itself sits on the field it is typed into, so nobody
                    scrolls up to read it and back down to type it. */}
                <div className="upi-code-echo">
                  <span className="mono">{code || '\u2014'}</span>
                  {code && (
                    <button type="button" className="upi-copy" onClick={copyCode}>
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
                <input
                  className="portal-input mono"
                  value={codeEcho}
                  onChange={(e) => setCodeEcho(e.target.value)}
                  placeholder={code || 'YKT-XXXXXX'}
                  aria-label="Type your payment code to confirm"
                />
              </div>
            </div>

            {error && <p className="reg-error">{error}</p>}

            <button type="submit" className="btn upi-submit" disabled={busy}>
              {busy ? 'Sending the proof\u2026' : 'Send for verification'}
            </button>

            <p className="upi-fineprint">
              Nothing confirms automatically. Your docket stays <strong>Payment Submitted</strong> until
              a committee member opens your screenshot and UTR and marks it verified. The screenshot is
              deleted the moment it is verified.
            </p>
          </form>
        </>
      )}

      {onBack && (
        <button type="button" className="upi-back" onClick={onBack}>
          Back to the docket
        </button>
      )}
    </div>
  )
}
