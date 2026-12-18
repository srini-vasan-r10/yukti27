import React, { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ensurePaymentCode,
  buildUpiUri,
  uploadProof,
  fetchDocketPayments,
  submitInstalment,
  PROOF_ACCEPT_ATTR,
} from '../utils/paymentProofService'
import { ensureFreshSession } from '../utils/supabaseAuth'
import { claimHandle } from '../utils/upiHandleService'
import { canReadUtr, readUtrFromImage } from '../utils/utrOcr'

const rupees = (value) => `\u20b9${Number(value || 0).toLocaleString('en-IN')}`

// No I, O, 0 or 1: a code meant to be read off a screen and typed back should
// never be ambiguous about which character it is.
const CHECK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** Six characters from the browser's random source, not from a pattern. */
function makeCheckCode(length = 6) {
  const bytes = new Uint32Array(length)
  try {
    window.crypto.getRandomValues(bytes)
  } catch {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 4294967296)
  }
  let out = ''
  for (let i = 0; i < length; i += 1) out += CHECK_CODE_ALPHABET[bytes[i] % CHECK_CODE_ALPHABET.length]
  return out
}

/**
 * YUKTI '27 — the payment step of a docket.
 *
 * Two ways to pay sit side by side. Online is not switched on until the gateway
 * keys arrive, so UPI is the live one: pay to the committee handle with the
 * docket number in the note, then send the screenshot and the UTR. Nothing here
 * marks anything paid. A committee member does that after looking at the proof.
 */
export default function UpiPaymentPanel({ regId, amount, email, session, onDone, onBack, onEdit, initialUtr = '' }) {
  const [choice, setChoice] = useState('upi')
  const [upiHandle, setUpiHandle] = useState(null)
  const [payee, setPayee] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [file, setFile] = useState(null)
  const [utr, setUtr] = useState(initialUtr || '')
  const [read, setRead] = useState({ state: 'idle', note: '' })
  const [codeEcho, setCodeEcho] = useState('')
  // A short code the delegate has to read off the panel and type in, so a
  // payment cannot be followed by a mindless fast submit. Generated once per
  // open panel, from the browser's own random source.
  const [captcha] = useState(() => makeCheckCode())
  const [busy, setBusy] = useState(false)
  const [ledger, setLedger] = useState(null) // { payable, paid, balance, cap, payments }
  // What this QR asks for: the whole balance when it fits under the UPI cap,
  // otherwise one instalment at the cap. Kept above the QR memo so the code and
  // the link can never disagree.
  const balance = ledger ? Number(ledger.balance) : Number(amount || 0)
  const cap = ledger ? Number(ledger.cap) : 0
  const payable = ledger ? Number(ledger.payable) : Number(amount || 0)
  const paidSoFar = ledger ? Number(ledger.paid) : 0
  const splits = cap > 0 && balance > cap
  const instalmentForQr = splits ? cap : balance
  const instalment = instalmentForQr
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
    return buildUpiUri({ vpa: upiHandle, amount: instalmentForQr, note: regId, payee: payee || 'YUKTI 27 TSM' })
  }, [upiHandle, code, instalmentForQr, payee, regId])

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

  const loadLedger = async () => {
    try {
      const fresh = (await ensureFreshSession(session)) || session
      if (!fresh?.access_token) return
      const data = await fetchDocketPayments({ regId, token: fresh.access_token })
      setLedger(data)
    } catch {
      /* the panel still works; the balance line simply stays hidden */
    }
  }

  useEffect(() => { loadLedger() }, [regId])

  const paidCount = (ledger?.payments || []).filter((p) => p.status === 'Verified').length
  const awaiting = (ledger?.payments || []).filter((p) => p.status === 'Awaiting verification')
  const rejected = (ledger?.payments || []).filter((p) => p.status === 'Rejected')

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!file) { setError('Attach the screenshot of your payment first.'); return }
    if (utr.trim().length < 6) { setError('Type the UTR or reference number from your UPI app.'); return }
    if (codeEcho.trim().toUpperCase() !== captcha) {
      setError('Type the six-character code exactly as it is shown above the field.')
      return
    }

    setBusy(true)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const token = fresh?.access_token
      if (!token) throw new Error('Your session expired. Sign in again and open this docket.')
      const path = await uploadProof({ file, regId, email: email || fresh.email, token })
      const sent = await submitInstalment({ regId, amount: instalment, path, utr: utr.trim(), token })
      setFile(null)
      setUtr('')
      setRead({ state: 'idle', note: '' })
      await loadLedger()
      if (onDone) onDone({ status: 'Payment Submitted', utr: utr.trim(), code, balance: sent.balance })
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
        <h3>Pay {rupees(instalment)}</h3>
        <p className="upi-sub">
          Docket <span className="mono">{regId}</span>
          {splits && (
            <> &middot; {rupees(paidSoFar)} of {rupees(payable)} already paid &middot; {rupees(balance)} left</>
          )}
        </p>
        {splits && (
          <p className="upi-split">
            UPI takes {rupees(cap)} at a time, so this docket is paid in instalments. This is
            instalment {paidCount + 1}: pay {rupees(instalment)} now, and the remaining {rupees(balance - instalment)} after this one is
            approved. Nothing is lost between them: every instalment sits against this same docket.
          </p>
        )}
        {!splits && paidSoFar > 0 && (
          <p className="upi-split">{rupees(paidSoFar)} of this docket is already approved. {rupees(balance)} is left.</p>
        )}
      </div>

      {awaiting.length > 0 && (
        <p className="upi-split">
          {awaiting.length === 1 ? 'One instalment is' : `${awaiting.length} instalments are`} with the committee
          for approval. {balance > 0 ? `${rupees(balance)} is still due on this docket` : 'Nothing is left to pay'}, and
          the pass issues once the last instalment is approved.
        </p>
      )}

      {(paidSoFar > 0 || awaiting.length > 0 || rejected.length > 0) && (
        <ul className="upi-ledger">
          {(ledger?.payments || []).map((p) => (
            <li key={p.id} className={`upi-ledger-row is-${p.status.replace(/\s+/g, '-').toLowerCase()}`}>
              <span className="upi-ledger-amount">{rupees(p.amount)}</span>
              <span className="upi-ledger-state">
                {p.status === 'Verified' ? 'Approved' : p.status === 'Rejected' ? 'Rejected' : 'Waiting for approval'}
              </span>
              {p.status === 'Rejected' && p.reject_reason && (
                <span className="upi-ledger-why">{p.reject_reason}</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {rejected.length > 0 && (
        <p className="upi-split">
          A rejected instalment does not count towards the balance. Send it again below with the right
          screenshot or UTR, and it goes back to the committee.
        </p>
      )}

      <div className="upi-choice">
        <button
          type="button"
          className={`upi-choice-btn${choice === 'upi' ? ' is-on' : ''}`}
          onClick={() => setChoice('upi')}
        >
          <span className="mono">Pay by UPI QR</span>
          <em>Any UPI app &middot; instant</em>
        </button>
      </div>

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
              <div className="upi-amount">{rupees(instalment)}</div>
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

          <div
            style={{
              margin: '16px 0 6px',
              padding: '12px 14px',
              border: '1px solid rgba(245,215,127,0.6)',
              borderRadius: '10px',
              background: 'rgba(245,215,127,0.09)',
              color: '#F5D77F',
              fontSize: '0.92rem',
              lineHeight: 1.5,
            }}
            role="note"
          >
            <strong>Pay, note the UTR, then screenshot the payment.</strong> Pay with any UPI app.
            Before you leave the app, note or copy the UTR / reference number of that transaction.
            Then screenshot the confirmation and upload it below with the UTR. Your docket stays
            pending until a volunteer verifies it.
          </div>

          <ol className="upi-steps">
            <li><strong>Pay {rupees(instalment)}</strong> to {upiHandle} from any UPI app. Your docket number <span className="mono">{regId}</span> rides in the note when your app keeps it.</li>
            <li><strong>Note the UTR / reference number</strong> of that transaction before you leave the UPI app. It is on the payment confirmation screen.</li>
            <li><strong>Take a screenshot</strong> of the payment confirmation.</li>
            <li><strong>Upload the screenshot below</strong>, then type the UTR / reference number from your app and the six-character code shown beside it. The UTR is how the committee finds your payment.</li>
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
                <label className="mono">Type the code shown *</label>
                {/* The code to type sits on the field it is typed into, so
                    nobody scrolls up to read it and back down to type it. */}
                <div className="upi-code-echo">
                  <span className="mono upi-check-code">{captcha}</span>
                </div>
                <input
                  className="portal-input mono"
                  value={codeEcho}
                  onChange={(e) => setCodeEcho(e.target.value.toUpperCase())}
                  placeholder="Six characters, as shown"
                  aria-label="Type the six-character code shown above the field"
                  autoComplete="off"
                  maxLength={captcha.length}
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

      {onEdit && (
        <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid rgba(197,155,60,0.22)' }}>
          <button
            type="button"
            className="btn ghost"
            onClick={() => onEdit({ utr: utr.trim() })}
          >
            Edit team / Edit details
          </button>
          <p className="upi-fineprint" style={{ marginTop: '8px' }}>
            Nothing has been charged yet. Change the team or the arenas and come back to this
            payment page; it stays the same docket, with the same payment code.
          </p>
        </div>
      )}

      {onBack && (
        <button type="button" className="upi-back" onClick={onBack}>
          Back to the docket
        </button>
      )}
    </div>
  )
}
