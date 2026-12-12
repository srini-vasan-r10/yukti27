import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ensureFreshSession } from '../utils/supabaseAuth'
import { DENY_REASONS, dayLabel, deskLookup, normalizePassCode, reasonLabel, recordEntry } from '../utils/gateService'
import useQrScanner from '../hooks/useQrScanner'

/**
 * YUKTI '27 — the gate desk.
 *
 * A volunteer points a phone at a delegate's pass. The QR holds
 * https://www.yuktitsm.com/p/YKT-XXXXXX; the page reads the docket behind that
 * code and shows the name, team, college, arenas, money and whether the pass is
 * paid — then two buttons: ALLOW or DENY. Denying asks why.
 *
 * The pass is good for all three days, but the entry is recorded per day. If
 * this pass already came in today the desk says so before the volunteer presses
 * anything, and pressing ALLOW again cannot write a second entry: the database
 * refuses it and the page shows the first scan instead.
 */

const GOLD = '#F5D77F'
const LINE = 'rgba(197,155,60,0.35)'
const CARD = { background: 'linear-gradient(160deg, #1F0E2C 0%, #150A21 100%)', border: `1px solid ${LINE}`, borderRadius: '16px' }
const GREEN = '#9be3a8'
const RED = '#ffb4a2'

const label = {
  fontFamily: "'Space Grotesk', 'Helvetica Neue', Arial, sans-serif",
  fontSize: '0.68rem',
  letterSpacing: '0.14em',
  textTransform: 'uppercase',
  color: '#C59B3C',
}

const inputStyle = {
  width: '100%',
  padding: '12px 14px',
  borderRadius: '10px',
  border: '1px solid rgba(197,155,60,0.35)',
  background: 'rgba(255,255,255,0.04)',
  color: '#EDE6F5',
  fontSize: '0.92rem',
  outline: 'none',
  boxSizing: 'border-box',
}

const money = (value) => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? `\u20b9${n.toLocaleString('en-IN')}` : '\u2014'
}

const clock = (iso) => {
  if (!iso) return '\u2014'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '\u2014'
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
}

export default function GateScanDesk({ session, who }) {
  const [phase, setPhase] = useState('scan') // scan | found | unknown | deny | done
  const [scanned, setScanned] = useState('')
  const [pass, setPass] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [outcome, setOutcome] = useState(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [manual, setManual] = useState('')
  const startedRef = useRef(false)

  const scanner = useQrScanner({
    onCode: (raw) => resolveScan(raw),
    onError: () => {},
  })
  const { videoRef, canvasRef, status, engine, message, start, stop, pause, resume } = scanner

  const resolveScan = useCallback(
    async (raw) => {
      const code = normalizePassCode(raw)
      if (!code) return
      setError('')
      setOutcome(null)
      setReason('')
      setNote('')
      setScanned(raw)
      setPass(null)
      setPhase('found')
      setBusy('lookup')
      try {
        const fresh = (await ensureFreshSession(session)) || session
        const found = await deskLookup(code, fresh.access_token)
        if (found) {
          setPass(found)
        } else {
          setPhase('unknown')
        }
      } catch (err) {
        setError(err.message || 'Could not read that pass.')
        setPhase('scan')
        resume()
      } finally {
        setBusy('')
      }
    },
    [resume, session],
  )

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    start()
  }, [start])

  useEffect(() => () => stop(), [stop])

  // The camera keeps running between scans so the next delegate is instant, but
  // it stops decoding while a result is on screen: one scan, one decision.
  useEffect(() => {
    if (phase === 'scan') resume()
    else pause()
  }, [pause, phase, resume])

  const scanNext = () => {
    setPhase('scan')
    setPass(null)
    setScanned('')
    setOutcome(null)
    setReason('')
    setNote('')
    setError('')
    setManual('')
  }

  const submitDecision = async (decision, chosen) => {
    setError('')
    setBusy(decision)
    const code = pass?.code || normalizePassCode(scanned)
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const result = await recordEntry(
        { code, decision, reason: chosen, note, who, scanned },
        fresh.access_token,
      )
      setOutcome({
        kind: decision === 'allow' ? (result.already ? 'already' : 'allow') : 'deny',
        reason: chosen,
        name: pass?.name || '',
        code: code || '',
        entry: result.entry || null,
        day: result.day,
      })
      setPhase('done')
      try {
        navigator.vibrate?.(decision === 'allow' ? 80 : [60, 50, 60])
      } catch {
        /* not a phone, or vibration is off */
      }
    } catch (err) {
      setError(err.message || 'That decision did not save.')
    } finally {
      setBusy('')
    }
  }

  const cameraBox = (
    <div style={{ ...CARD, padding: '14px', marginTop: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <div style={label}>Scan the pass QR</div>
        <div style={{ color: '#8f83a6', fontSize: '0.72rem' }}>
          {status === 'running' ? `camera live${engine ? ` \u00b7 ${engine}` : ''}` : status === 'starting' ? 'starting the camera\u2026' : 'camera off'}
        </div>
      </div>

      <div
        style={{
          position: 'relative',
          marginTop: '10px',
          borderRadius: '12px',
          overflow: 'hidden',
          background: '#0b0514',
          border: `1px solid ${LINE}`,
          aspectRatio: '4 / 3',
        }}
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          style={{ width: '100%', height: '100%', objectFit: 'cover', display: status === 'running' ? 'block' : 'none' }}
        />
        <canvas ref={canvasRef} style={{ display: 'none' }} aria-hidden="true" />
        {status === 'running' && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: '16%',
              border: `2px solid ${GOLD}`,
              borderRadius: '14px',
              boxShadow: '0 0 0 999px rgba(11,5,20,0.35)',
              pointerEvents: 'none',
            }}
          />
        )}
        {status !== 'running' && (
          <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', padding: '18px', textAlign: 'center' }}>
            <div style={{ color: '#b9aecb', fontSize: '0.86rem', maxWidth: '320px' }}>
              {status === 'starting' ? 'Asking the phone for the camera\u2026' : message || 'The camera is off.'}
            </div>
            {status !== 'starting' && (
              <button
                type="button"
                onClick={start}
                style={{ padding: '11px 20px', borderRadius: '10px', border: 'none', background: GOLD, color: '#0b0514', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer' }}
              >
                Start the camera
              </button>
            )}
          </div>
        )}
      </div>

      <div style={{ display: 'flex', gap: '8px', marginTop: '12px', flexWrap: 'wrap' }}>
        <input
          value={manual}
          onChange={(e) => setManual(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && manual.trim()) resolveScan(manual)
          }}
          placeholder="Or type the code: YKT-XXXXXX"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck="false"
          style={{ ...inputStyle, flex: '1 1 200px', width: 'auto' }}
        />
        <button
          type="button"
          onClick={() => manual.trim() && resolveScan(manual)}
          disabled={!manual.trim() || busy === 'lookup'}
          style={{
            padding: '12px 18px',
            borderRadius: '10px',
            border: `1px solid ${LINE}`,
            background: 'transparent',
            color: GOLD,
            fontWeight: 700,
            fontSize: '0.88rem',
            cursor: manual.trim() ? 'pointer' : 'not-allowed',
            opacity: manual.trim() ? 1 : 0.5,
          }}
        >
          Check
        </button>
      </div>
      <div style={{ color: '#8f83a6', fontSize: '0.74rem', marginTop: '8px' }}>
        A pass link works too — paste it whole. The camera is only a shortcut.
      </div>
    </div>
  )

  if (phase === 'done' && outcome) {
    const tone =
      outcome.kind === 'allow'
        ? { color: GREEN, ring: 'rgba(155,227,168,0.55)', title: 'ENTRY ALLOWED' }
        : outcome.kind === 'already'
          ? { color: GOLD, ring: 'rgba(245,215,127,0.55)', title: 'ALREADY ENTERED TODAY' }
          : { color: RED, ring: 'rgba(255,180,162,0.55)', title: 'ENTRY DENIED' }
    return (
      <div style={{ ...CARD, padding: '28px 22px', marginTop: '18px', textAlign: 'center', borderColor: tone.ring }}>
        <div
          style={{
            width: '96px',
            height: '96px',
            margin: '0 auto',
            borderRadius: '50%',
            border: `3px solid ${tone.color}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(255,255,255,0.03)',
          }}
        >
          {outcome.kind === 'deny' ? (
            <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
              <path d="M15 15 L37 37 M37 15 L15 37" stroke={tone.color} strokeWidth="5" strokeLinecap="round" fill="none" />
            </svg>
          ) : (
            <svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true">
              <path d="M12 27 L22 37 L40 16" stroke={tone.color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
          )}
        </div>

        <div style={{ ...label, color: tone.color, marginTop: '16px' }}>{dayLabel(outcome.day)}</div>
        <h2 style={{ fontSize: '1.5rem', margin: '6px 0 2px', color: tone.color, letterSpacing: '0.02em' }}>{tone.title}</h2>
        <div style={{ fontSize: '1.1rem', fontWeight: 600, marginTop: '8px' }}>{outcome.name || 'No docket'}</div>
        <div style={{ color: '#b9aecb', fontSize: '0.9rem', marginTop: '2px' }}>{outcome.code || normalizePassCode(scanned) || '\u2014'}</div>

        {outcome.kind === 'already' && outcome.entry && (
          <div style={{ color: '#b9aecb', fontSize: '0.88rem', marginTop: '12px' }}>
            First entry today was {clock(outcome.entry.at)} by {outcome.entry.volunteer || 'a volunteer'}. No second entry was written.
          </div>
        )}
        {outcome.kind === 'allow' && outcome.entry && (
          <div style={{ color: '#b9aecb', fontSize: '0.88rem', marginTop: '12px' }}>
            Recorded at {clock(outcome.entry.at)} by {outcome.entry.volunteer || 'a volunteer'}.
          </div>
        )}
        {outcome.kind === 'deny' && (
          <div style={{ color: '#b9aecb', fontSize: '0.88rem', marginTop: '12px' }}>
            Denied: {reasonLabel(outcome.reason)}{note.trim() ? ` \u2014 ${note.trim()}` : ''}
          </div>
        )}

        <button
          type="button"
          onClick={scanNext}
          style={{ marginTop: '22px', width: '100%', maxWidth: '320px', padding: '14px 18px', borderRadius: '10px', border: 'none', background: GOLD, color: '#0b0514', fontWeight: 700, fontSize: '0.95rem', cursor: 'pointer' }}
        >
          Scan the next pass
        </button>
      </div>
    )
  }

  // The docket card stays up while the reason is being picked, so the
  // volunteer can still see who they are about to deny.
  const found = (phase === 'found' || phase === 'deny') && pass
  const unknown = phase === 'unknown'

  return (
    <div>
      {phase === 'scan' && cameraBox}

      {phase === 'found' && busy === 'lookup' && (
        <div style={{ ...CARD, padding: '22px', marginTop: '18px', color: '#b9aecb' }}>Reading {normalizePassCode(scanned)}&hellip;</div>
      )}

      {found && (
        <div style={{ ...CARD, padding: '20px', marginTop: '18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '14px', flexWrap: 'wrap' }}>
            <div>
              <div style={{ ...label, color: GOLD, letterSpacing: '0.1em' }}>{pass.code}</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '4px' }}>{pass.name || '\u2014'}</div>
              <div style={{ color: '#b9aecb', fontSize: '0.88rem', marginTop: '2px' }}>
                {[pass.team_name, pass.college].filter(Boolean).join(' \u00b7 ') || '\u2014'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: '5px 10px',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  letterSpacing: '0.06em',
                  border: `1px solid ${pass.verified ? 'rgba(155,227,168,0.6)' : 'rgba(255,180,162,0.6)'}`,
                  color: pass.verified ? GREEN : RED,
                }}
              >
                {pass.verified ? 'PAID \u00b7 VERIFIED' : String(pass.status || 'NOT VERIFIED').toUpperCase()}
              </div>
              <div style={{ color: GOLD, fontSize: '1.2rem', fontWeight: 700, marginTop: '8px' }}>{money(pass.amount)}</div>
              <div style={{ color: '#8f83a6', fontSize: '0.74rem' }}>total paid</div>
            </div>
          </div>

          <div style={{ marginTop: '16px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
            <div>
              <div style={{ ...label, marginBottom: '6px' }}>Arenas</div>
              <div style={{ fontSize: '0.9rem', color: '#EDE6F5' }}>
                {(pass.arenas || []).length
                  ? pass.arenas.map((a) => a.title).filter(Boolean).join(', ')
                  : '\u2014'}
              </div>
              <div style={{ color: '#8f83a6', fontSize: '0.78rem', marginTop: '6px' }}>
                {pass.participants ? `${pass.participants} participant${pass.participants > 1 ? 's' : ''}` : ''}
              </div>
            </div>
            <div>
              <div style={{ ...label, marginBottom: '6px' }}>Days already in</div>
              <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                {(pass.entry_days || []).length ? (
                  pass.entry_days.map((d) => (
                    <span key={d} style={{ padding: '4px 9px', borderRadius: '999px', border: `1px solid ${LINE}`, fontSize: '0.76rem', color: '#EDE6F5' }}>
                      {dayLabel(d)}
                    </span>
                  ))
                ) : (
                  <span style={{ color: '#8f83a6', fontSize: '0.82rem' }}>Not in yet.</span>
                )}
              </div>
            </div>
          </div>

          {pass.entered_today && (
            <div style={{ marginTop: '16px', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(245,215,127,0.55)', background: 'rgba(245,215,127,0.08)', color: GOLD, fontSize: '0.88rem' }}>
              Already entered today at {clock(pass.entered_today.at)} by {pass.entered_today.volunteer || 'a volunteer'}. This pass cannot be recorded a second time today.
            </div>
          )}

          {error && <div style={{ color: RED, fontSize: '0.84rem', marginTop: '12px' }}>{error}</div>}

          {phase === 'found' && (
            <div style={{ display: 'flex', gap: '10px', marginTop: '18px', flexWrap: 'wrap' }}>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => submitDecision('allow')}
                style={{ flex: '1 1 160px', padding: '16px 18px', borderRadius: '12px', border: 'none', background: GREEN, color: '#0b0514', fontWeight: 800, fontSize: '1rem', letterSpacing: '0.06em', cursor: busy ? 'wait' : 'pointer' }}
              >
                {busy === 'allow' ? 'Recording\u2026' : 'ALLOW'}
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  setError('')
                  setPhase('deny')
                }}
                style={{ flex: '1 1 160px', padding: '16px 18px', borderRadius: '12px', border: `1px solid rgba(255,180,162,0.7)`, background: 'transparent', color: RED, fontWeight: 800, fontSize: '1rem', letterSpacing: '0.06em', cursor: 'pointer' }}
              >
                DENY
              </button>
            </div>
          )}

          {phase === 'deny' && (
            <div style={{ marginTop: '18px', borderTop: `1px solid ${LINE}`, paddingTop: '16px' }}>
              <div style={{ ...label, marginBottom: '8px' }}>Why is this delegate being denied?</div>
              <div style={{ display: 'grid', gap: '8px', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
                {DENY_REASONS.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setReason(r.id)}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: `1px solid ${reason === r.id ? RED : LINE}`,
                      background: reason === r.id ? 'rgba(255,180,162,0.12)' : 'transparent',
                      color: '#EDE6F5',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{r.label}</div>
                    <div style={{ color: '#8f83a6', fontSize: '0.72rem', marginTop: '2px' }}>{r.hint}</div>
                  </button>
                ))}
              </div>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="Note (optional, but say what you saw)"
                style={{ ...inputStyle, marginTop: '10px', resize: 'vertical', minHeight: '56px' }}
              />
              {error && <div style={{ color: RED, fontSize: '0.84rem', marginTop: '10px' }}>{error}</div>}
              <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  disabled={!reason || !!busy}
                  onClick={() => submitDecision('deny', reason)}
                  style={{ flex: '1 1 180px', padding: '14px 18px', borderRadius: '12px', border: 'none', background: reason ? RED : 'rgba(255,180,162,0.35)', color: '#0b0514', fontWeight: 800, fontSize: '0.95rem', cursor: reason ? 'pointer' : 'not-allowed' }}
                >
                  {busy === 'deny' ? 'Recording\u2026' : 'Record the denial'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReason('')
                    setPhase('found')
                  }}
                  style={{ padding: '14px 18px', borderRadius: '12px', border: `1px solid ${LINE}`, background: 'transparent', color: '#b9aecb', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer' }}
                >
                  Back
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {unknown && (
        <div style={{ ...CARD, padding: '20px', marginTop: '18px', borderColor: 'rgba(255,180,162,0.5)' }}>
          <div style={{ ...label, color: RED }}>No docket carries this code</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: '6px' }}>{normalizePassCode(scanned) || 'Nothing readable'}</div>
          <div style={{ color: '#b9aecb', fontSize: '0.88rem', marginTop: '4px' }}>
            Nothing in the registrations matches it. It is not a YUKTI pass, or the QR is damaged.
          </div>
          {error && <div style={{ color: RED, fontSize: '0.84rem', marginTop: '10px' }}>{error}</div>}
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="Note (optional)"
            style={{ ...inputStyle, marginTop: '12px', resize: 'vertical', minHeight: '56px' }}
          />
          <div style={{ display: 'flex', gap: '10px', marginTop: '12px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={!!busy}
              onClick={() => submitDecision('deny', 'not_a_delegate')}
              style={{ flex: '1 1 180px', padding: '14px 18px', borderRadius: '12px', border: 'none', background: RED, color: '#0b0514', fontWeight: 800, fontSize: '0.95rem', cursor: 'pointer' }}
            >
              {busy === 'deny' ? 'Recording\u2026' : 'Record the denial'}
            </button>
            <button
              type="button"
              onClick={scanNext}
              style={{ padding: '14px 18px', borderRadius: '12px', border: `1px solid ${LINE}`, background: 'transparent', color: '#b9aecb', fontWeight: 700, fontSize: '0.9rem', cursor: 'pointer' }}
            >
              Scan again
            </button>
          </div>
        </div>
      )}

      {phase !== 'scan' && phase !== 'done' && (
        <button
          type="button"
          onClick={scanNext}
          style={{ marginTop: '14px', width: '100%', padding: '12px 18px', borderRadius: '10px', border: `1px solid ${LINE}`, background: 'transparent', color: '#b9aecb', fontWeight: 700, fontSize: '0.88rem', cursor: 'pointer' }}
        >
          Cancel and scan another pass
        </button>
      )}
    </div>
  )
}
