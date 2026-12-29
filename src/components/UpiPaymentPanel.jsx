import React, { useEffect, useMemo, useState } from 'react'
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

const rupees = (value) => `\u20b9${Number(value || 0).toLocaleString('en-IN')}`

/**
 * YUKTI '27 — the payment step of a registration.
 *
 * One way to pay: UPI. The delegate pays the committee's collection QR, then
 * sends the payment screenshot. Nothing here marks anything paid. A committee
 * member opens the screenshot and marks the docket paid by hand.
 */
export default function UpiPaymentPanel({ regId, amount, email, session, onDone, onBack, onEdit }) {
  const [choice, setChoice] = useState('upi')
  const [upiHandle, setUpiHandle] = useState(null)
  const [payee, setPayee] = useState('')
  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(true)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      // The backend picks the handle: the one still under its 24-hour cap, and
      // the same one this reference already holds if it has one.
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
    // The note carries this delegate's reference number, so the payment shows up in
    // the committee's UPI statement against that reference. The payee name is the
    // committee's collection account.
    return buildUpiUri({ vpa: upiHandle, amount, note: regId, payee: payee || 'YUKTI 27 TSM' })
  }, [upiHandle, code, amount, payee, regId])

  // The UTR is read off the screenshot in the background, with no field for the
  // delegate to fill. It is a convenience for the committee, never a gate: a
  // read that fails or times out sends the proof with no UTR, exactly as today.
  const [utrRead, setUtrRead] = useState({ state: 'idle', value: '' })

  const readUtr = async (picked) => {
    if (!picked || !canReadUtr(picked)) {
      setUtrRead({ state: 'idle', value: '' })
      return
    }
    setUtrRead({ state: 'reading', value: '' })
    try {
      const found = await readUtrFromImage(picked)
      setUtrRead({ state: found && found.value ? 'found' : 'none', value: (found && found.value) || '' })
    } catch {
      setUtrRead({ state: 'none', value: '' })
    }
  }

  const pickFile = (event) => {
    const picked = event.target.files && event.target.files[0]
    setError('')
    if (!picked) {
      setFile(null)
      return
    }
    if (picked.size > 5 * 1024 * 1024) {
      setError('That file is larger than 5 MB. Send a smaller screenshot.')
      setFile(null)
      return
    }
    setFile(picked)
    readUtr(picked)
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    if (!file) { setError('Attach the screenshot of your payment first.'); return }

    setBusy(true)
    try {
      // A read that is still running gets a few seconds to finish, so a delegate
      // who picks the file and presses send at once still carries the UTR. It
      // never blocks the proof: past the wait the proof goes without it.
      if (utrRead.state === 'reading') {
        const deadline = Date.now() + 6000
        while (utrRead.state === 'reading' && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 250))
        }
      }
      const fresh = (await ensureFreshSession(session)) || session
      const token = fresh?.access_token
      if (!token) throw new Error('Your session expired. Sign in again and open this reference.')
      const path = await uploadProof({ file, regId, email: email || fresh.email, token })
      // Whatever the reader found goes with the proof. Blank when it found
      // nothing, which the console shows plainly rather than guessing.
      await attachProof({ regId, path, utr: utrRead.value || '', token })
      if (onDone) onDone({ status: 'Payment Submitted', code })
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
      </div>

      {choice === 'upi' && loading && <div className="upi-note">Preparing your payment code&hellip;</div>}

      {choice === 'upi' && !loading && !upiHandle && (
        <div className="upi-note">
          UPI collection is not switched on yet, so no QR is shown. Your reference number is saved as Pending
          Payment: you pay by UPI QR and upload the screenshot. Keep this reference number.
        </div>
      )}

      {choice === 'upi' && !loading && upiHandle && (
        <>
          <div className="upi-code-block">
            <div className="upi-code-label mono">Your payment code</div>
            <div className="upi-code">{code || '\u2014'}</div>
            <div className="upi-code-line">
              Your reference number goes into the UPI note where your app keeps it. If your app drops the
              note, nothing is lost: the committee matches your payment on the amount and the screenshot
              you send below.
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
                The link carries the amount and your reference number. If your app asks, confirm the
                payee name before paying.
              </p>
              <p className="upi-fineprint">
                You are paying YUKTI &rsquo;27 at TSM, to the committee&rsquo;s collection QR. A
                committee member checks every payment against the screenshot you send before your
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
            <strong>Pay, then screenshot the payment.</strong> Pay with any UPI app. Take a screenshot of
            the confirmation screen before you leave the app, and upload it below. Your reference number
            stays pending until a volunteer verifies it.
          </div>

          <ol className="upi-steps">
            <li><strong>Pay {rupees(amount)}</strong> to {upiHandle} from any UPI app. Your reference number <span className="mono">{regId}</span> rides in the note when your app keeps it.</li>
            <li><strong>Take a screenshot</strong> of the payment confirmation screen.</li>
            <li><strong>Upload the screenshot below</strong> and send it for verification.</li>
            <li>A committee member checks the screenshot against the bank credit and marks it verified. <strong>That</strong> is what makes it paid.</li>
          </ol>

          {onEdit && (
            <div style={{ marginBottom: '18px' }}>
              <button
                type="button"
                onClick={() => onEdit({})}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: '8px',
                  padding: '12px 22px', borderRadius: '999px',
                  border: '1.5px solid rgba(245,215,127,0.75)',
                  background: 'rgba(197,155,60,0.12)',
                  color: '#F5D77F', fontWeight: 700, fontSize: '0.86rem',
                  cursor: 'pointer',
                }}
              >
                Edit team or details
              </button>
            </div>
          )}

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

            {error && <p className="reg-error">{error}</p>}

            <button type="submit" className="btn upi-submit" disabled={busy}>
              {busy ? 'Sending the proof\u2026' : 'Send for verification'}
            </button>

            <p className="upi-fineprint">
              Nothing confirms automatically. Your reference number stays <strong>Payment Submitted</strong> until
              a committee member opens your screenshot and marks it verified. The screenshot is deleted the
              moment it is verified.
            </p>
          </form>
        </>
      )}

      {onBack && (
        <button type="button" className="upi-back" onClick={onBack}>
          Back to the reference
        </button>
      )}
    </div>
  )
}
