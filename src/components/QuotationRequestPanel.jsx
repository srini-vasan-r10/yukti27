import React, { useState } from 'react'
import { COMMITTEE_INBOX, quotationRows, quotationTotal, requestQuotation } from '../utils/quotation'
import { ensureFreshSession } from '../utils/supabaseAuth'

const rupees = (value) => `\u20b9${Number(value || 0).toLocaleString('en-IN')}`

/**
 * YUKTI '27 — the step a registration above ₹2,000 reaches instead of a QR.
 *
 * The delegate's selection is quoted by the committee, not sold by the site: the
 * button here mails the committee the arenas picked, each fee and the total, and
 * the committee answers with the quotation and how to pay. The docket stays open
 * as Pending Payment the whole time; nothing is charged.
 */
export default function QuotationRequestPanel({ regId, amount, items = [], email, session, onBack, onEdit }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(null)

  const rows = quotationRows(items)
  const total = quotationTotal(rows) || Number(amount || 0)

  const mail = async () => {
    setBusy(true)
    setError('')
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const token = fresh?.access_token
      if (!token) throw new Error('Your session ended. Sign in again and open this reference.')
      const out = await requestQuotation({ regId, token })
      setSent({ to: (out && out.to) || COMMITTEE_INBOX, at: new Date() })
    } catch (err) {
      setError(err.message || `The mail did not go out. Write to ${COMMITTEE_INBOX}.`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="upi-panel">
      <div className="upi-head">
        <span className="mono gold">Quotation</span>
        <h3>Above {rupees(2000)}: the committee quotes this</h3>
        <p className="upi-sub">
          Docket <span className="mono">{regId}</span>
        </p>
      </div>

      <div className="upi-note" style={{ marginBottom: '14px' }}>
        Our site takes payments up to {rupees(2000)}. Your selection comes to{' '}
        <strong>{rupees(total)}</strong>, so the committee quotes it by hand: mail them the selection below
        and they reply with the quotation and how to pay. Nothing is charged here.
      </div>

      <div
        style={{
          border: '1px solid rgba(245,215,127,0.45)',
          borderRadius: '10px',
          padding: '14px 16px',
          background: 'rgba(245,215,127,0.06)',
          marginBottom: '16px',
        }}
      >
        <div className="mono gold" style={{ fontSize: '0.74rem', letterSpacing: '0.08em', marginBottom: '10px' }}>
          YOUR SELECTION
        </div>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {rows.map((row) => (
            <li
              key={row.eventId || row.title}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '12px',
                padding: '7px 0',
                borderBottom: '1px dashed rgba(245,215,127,0.22)',
                fontSize: '0.92rem',
              }}
            >
              <span>
                {row.title}
                <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>
                  {' '}
                  &middot; {rupees(row.fee)} &times; {row.qty}
                </span>
                {row.members && (
                  <span style={{ display: 'block', color: '#94a3b8', fontSize: '0.78rem' }}>
                    {row.members}
                  </span>
                )}
              </span>
              <span className="mono">{rupees(row.amount)}</span>
            </li>
          ))}
        </ul>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            paddingTop: '10px',
            fontSize: '0.95rem',
          }}
        >
          <span>Total</span>
          <strong className="mono gold">{rupees(total)}</strong>
        </div>
      </div>

      {sent ? (
        <div
          role="status"
          style={{
            border: '1px solid rgba(140,220,160,0.5)',
            background: 'rgba(140,220,160,0.08)',
            borderRadius: '10px',
            padding: '12px 14px',
            color: '#bfe8c9',
            fontSize: '0.9rem',
            lineHeight: 1.5,
            marginBottom: '14px',
          }}
        >
          <strong>Sent to {sent.to}.</strong> The committee replies to{' '}
          <span className="mono">{email || 'the address on this docket'}</span>. Keep your reference{' '}
          <span className="mono">{regId}</span>.
          <div style={{ marginTop: '10px' }}>
            <button type="button" className="delegate-link" disabled={busy} onClick={mail}>
              {busy ? 'Sending again\u2026' : 'Mail it again'}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="btn upi-submit" disabled={busy} onClick={mail}>
          {busy ? 'Mailing the committee\u2026' : 'Mail this quotation to the committee'}
        </button>
      )}

      {error && <p className="reg-error">{error}</p>}

      {onEdit && (
        <div style={{ margin: '16px 0' }}>
          <button type="button" className="delegate-link" onClick={() => onEdit({})}>
            Edit arenas or details
          </button>
        </div>
      )}

      <p className="upi-fineprint">
        The mail carries every arena you picked, its fee and the total, and goes to {COMMITTEE_INBOX} with
        your reference number. Your docket stays open as <strong>Pending Payment</strong>: the committee
        marks it paid once you have both agreed on the quotation, and your pass follows.
      </p>

      {onBack && (
        <button type="button" className="upi-back" onClick={onBack}>
          Back to the reference
        </button>
      )}
    </div>
  )
}
