import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ensureFreshSession } from '../utils/supabaseAuth'
import { DENY_REASONS, dayLabel, deskLookup, markMember, normalizePassCode, reasonLabel, recordEntry } from '../utils/gateService'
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
const CARD = { background: 'linear-gradient(160deg, #1F0E2C 0%, #150A21 100%)', border: `1px solid ${LINE}`, borderRadius: '14px', clipPath: 'polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px))' }
const GREEN = '#9be3a8'
const RED = '#ffb4a2'

const label = {
  fontFamily: "'JetBrains Mono', 'JetBrains Mono Fallback', monospace",
  fontSize: '0.68rem',
  letterSpacing: '0.12em',
  textTransform: 'uppercase',
  color: '#F5D77F',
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

export default function GateScanDesk({ session, who, duty = '' }) {
  const [phase, setPhase] = useState('scan') // scan | found | unknown | deny | done
  const [scanned, setScanned] = useState('')
  const [pass, setPass] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [outcome, setOutcome] = useState(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [manual, setManual] = useState('')
  // The arena this login is scanning for. It is picked once when the volunteer
  // opens the desk and remembered on the device, because an events team stands
  // at one arena for the whole shift.
  const [arena, setArena] = useState(() => {
    try {
      const raw = localStorage.getItem('yk27.desk.arena')
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })
  const [arenaOptions, setArenaOptions] = useState([])
  const [marks, setMarks] = useState({ gate: true, arena: true, food: false })
  const lockedDuty = ['entry', 'food', 'arena'].includes(duty) ? duty : ''
  const [mode, setMode] = useState(lockedDuty || 'entry') // entry | food | arena
  // The counter is chosen at sign-in; when that lands, the desk follows it.
  useEffect(() => {
    if (lockedDuty) setMode(lockedDuty)
  }, [lockedDuty])
  const [memberMarks, setMemberMarks] = useState({})
  const [arenaTicks, setArenaTicks] = useState({})
  const [foodCount, setFoodCount] = useState(0)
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
        const found = await deskLookup(code, fresh.access_token, arena?.event_id)
        if (found) {
          setPass(found)
          const mine = arena ? (found.arenas || []).find((a) => String(a.event_id) === String(arena.event_id)) : null
          const eligible = Number(found.food?.eligible || 0)
          setFoodCount(eligible)
          setMarks({
            gate: !found.gate_today,
            arena: Boolean(mine) && !mine.today,
            food: eligible > 0 && !(found.food && found.food.any),
          })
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
    [arena, resume, session],
  )

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    start()
  }, [start])

  useEffect(() => {
    let live = true
    fetch(`${import.meta.env.BASE_URL || '/'}events.json`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (!live) return
        const rows = (Array.isArray(list) ? list : list.events || [])
          .filter((e) => e && e.id && e.title && !e.archived)
          .map((e) => ({ event_id: e.id, title: e.title }))
        setArenaOptions(rows)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])

  const pickArena = (next) => {
    setArena(next)
    try {
      if (next) localStorage.setItem('yk27.desk.arena', JSON.stringify(next))
      else localStorage.removeItem('yk27.desk.arena')
    } catch {
      /* private mode: the pick lasts for this visit */
    }
  }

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

  /**
   * One save, three facts. Each tick is its own row with its own volunteer, so
   * the committee can see who took the gate entry and who handed over the
   * tokens even when the same person did both.
   */
  const submitMarks = async () => {
    setError('')
    setBusy('marks')
    const code = pass?.code || normalizePassCode(scanned)
    const saved = []
    try {
      const fresh = (await ensureFreshSession(session)) || session
      const token = fresh.access_token

      for (const m of pass?.members || []) {
        const tick = memberMarks[m.id] || {}
        if (mode === 'entry' && tick.gate && !m.gate) {
          const r = await markMember({ code, memberId: m.id, kind: 'gate', who }, token)
          saved.push({ fact: `${m.name} \u00b7 gate`, already: Boolean(r.already), at: r.mark?.at })
        }
        if (mode === 'food' && tick.food && m.food_entitled && !m.food) {
          const r = await markMember({ code, memberId: m.id, kind: 'food', issued: 1, who }, token)
          saved.push({ fact: `${m.name} \u00b7 food token`, already: Boolean(r.already), at: r.mark?.at })
        }
      }

      for (const a of mode === 'arena' ? (pass?.arenas || []) : []) {
        if (arenaTicks[a.event_id] && !a.today) {
          const r = await recordEntry({ code, decision: 'allow', who, scanned, arena: a }, token)
          saved.push({ fact: `${a.title} entry`, already: Boolean(r.already), at: r.entry?.at })
        }
      }

      setOutcome({ kind: 'marks', name: pass?.name || '', code: code || '', marks: saved, day: pass?.day })
      setPhase('done')
      try {
        navigator.vibrate?.(80)
      } catch {
        /* not a phone, or vibration is off */
      }
    } catch (err) {
      setError(err.message || 'Those marks did not save.')
    } finally {
      setBusy('')
    }
  }

  const arenaBar = (
    <div style={{ ...CARD, padding: '14px', marginTop: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
        <div>
          <div style={label}>Scanning for</div>
          <div style={{ fontSize: '1.05rem', fontWeight: 700, marginTop: '4px', color: arena ? '#EDE6F5' : RED }}>
            {arena ? arena.title : 'Pick the arena you are at'}
          </div>
        </div>
        <select
          value={arena?.event_id || ''}
          onChange={(e) => pickArena(arenaOptions.find((a) => a.event_id === e.target.value) || null)}
          style={{ ...inputStyle, width: 'auto', minWidth: '220px' }}
        >
          <option value="">Pick an arena&hellip;</option>
          {arenaOptions.map((a) => (
            <option key={a.event_id} value={a.event_id}>{a.title}</option>
          ))}
        </select>
      </div>
      <div style={{ color: '#8f83a6', fontSize: '0.76rem', marginTop: '8px' }}>
        Every scan is recorded against this arena, and it stays for this login until you change it.
      </div>
    </div>
  )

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
      outcome.kind === 'marks'
        ? { color: GREEN, ring: 'rgba(155,227,168,0.55)', title: 'RECORDED' }
        : outcome.kind === 'allow'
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
        {outcome.kind === 'marks' && (
          <div style={{ margin: '14px auto 0', maxWidth: '380px', display: 'grid', gap: '6px', textAlign: 'left' }}>
            {(outcome.marks || []).length === 0 && (
              <div style={{ color: '#b9aecb', fontSize: '0.88rem', textAlign: 'center' }}>Nothing was ticked.</div>
            )}
            {(outcome.marks || []).map((m) => (
              <div key={m.fact} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '0.88rem', color: m.already ? GOLD : '#EDE6F5' }}>
                <span>{m.fact}</span>
                <span style={{ color: '#b9aecb' }}>{m.already ? `already ${clock(m.at)}` : `saved ${clock(m.at)}`}</span>
              </div>
            ))}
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
      {phase !== 'done' && !lockedDuty && (
        <div style={{ display: 'flex', gap: '8px', marginTop: '16px', flexWrap: 'wrap' }}>
          {[
            { id: 'entry', text: 'Entry' },
            { id: 'food', text: 'Food' },
            { id: 'arena', text: 'Arena' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => { setMode(m.id); setPhase('scan'); setPass(null); setOutcome(null) }}
              style={{
                padding: '9px 16px',
                borderRadius: '999px',
                border: `1px solid ${mode === m.id ? GOLD : LINE}`,
                background: mode === m.id ? 'rgba(245,215,127,0.12)' : 'transparent',
                color: mode === m.id ? GOLD : '#b9aecb',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
              }}
            >
              {m.text}
            </button>
          ))}
        </div>
      )}
      {phase !== 'done' && mode === 'arena' && arenaBar}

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
                {/void/i.test(String(pass.status || ''))
                  ? 'VOIDED \u00b7 NOT VALID'
                  : /cancel/i.test(String(pass.status || ''))
                    ? 'CANCELLED \u00b7 NOT VALID'
                    : pass.verified
                      ? 'PAID \u00b7 VERIFIED'
                      : String(pass.status || 'NOT VERIFIED').toUpperCase()}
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

          {pass.entered_today && mode !== 'arena' && (
            <div style={{ marginTop: '16px', padding: '12px 14px', borderRadius: '12px', border: '1px solid rgba(245,215,127,0.55)', background: 'rgba(245,215,127,0.08)', color: GOLD, fontSize: '0.88rem' }}>
              Already entered today at {clock(pass.entered_today.at)} by {pass.entered_today.volunteer || 'a volunteer'}. This pass cannot be recorded a second time today.
            </div>
          )}

          {error && <div style={{ color: RED, fontSize: '0.84rem', marginTop: '12px' }}>{error}</div>}

          {phase === 'found' && (
            <div style={{ display: 'flex', gap: '10px', marginTop: '18px', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 100%' }}>
                <div style={{ border: `1px solid ${LINE}`, borderRadius: '12px', overflow: 'hidden' }}>
                  {mode !== 'arena' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 64px', background: 'rgba(197,155,60,0.12)', padding: '7px 8px' }}>
                      <div style={{ ...label, fontSize: '0.55rem' }}>Member</div>
                      <div style={{ ...label, fontSize: '0.55rem', textAlign: 'center' }}>{mode === 'entry' ? 'Gatepass' : 'Food token'}</div>
                    </div>
                  )}

                  {mode === 'arena' && <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center', padding: '9px 8px', borderTop: `1px solid ${LINE}`, background: 'rgba(245,215,127,0.05)' }}>
                    <span style={{ ...label, fontSize: '0.52rem' }}>Team arenas</span>
                    {(pass.arenas || []).map((a) => {
                      const on = Boolean(arenaTicks[a.event_id])
                      const done = Boolean(a.today)
                      return (
                        <button
                          key={a.event_id}
                          type="button"
                          disabled={done || !!busy}
                          onClick={() => setArenaTicks((t) => ({ ...t, [a.event_id]: !t[a.event_id] }))}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '999px',
                            border: `1px solid ${done || on ? 'rgba(155,227,168,0.55)' : 'rgba(197,155,60,0.4)'}`,
                            background: done || on ? 'rgba(155,227,168,0.14)' : 'transparent',
                            color: done || on ? GREEN : '#b9aecb',
                            fontSize: '0.66rem',
                            fontWeight: 600,
                            cursor: done ? 'default' : 'pointer',
                          }}
                        >
                          {done || on ? '\u2713 ' : '\u25cb '}{a.title}
                          {done && a.today ? ` \u00b7 ${clock(a.today.at)}` : ''}
                        </button>
                      )
                    })}
                  </div>}

                  {mode !== 'arena' && (pass.members || []).map((m) => {
                    const gateDone = Boolean(m.gate)
                    const foodDone = Boolean(m.food)
                    const entitled = Boolean(m.food_entitled)
                    const foodOn = entitled && !foodDone && Boolean(memberMarks[m.id]?.food)
                    const gateOn = !gateDone && Boolean(memberMarks[m.id]?.gate)
                    return (
                      <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '1fr 64px', alignItems: 'center', padding: '9px 8px', borderTop: `1px solid ${LINE}` }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>{m.name}</div>
                          <div style={{ fontSize: '0.62rem', color: '#8f83a6', marginTop: '2px' }}>
                            {m.is_lead ? 'lead' : `member ${m.member_no}`}
                            {mode === 'entry'
                              ? (gateDone ? ` \u00b7 in at ${clock(m.gate.at)}` : ' \u00b7 not in yet')
                              : (foodDone ? ` \u00b7 token at ${clock(m.food.at)}` : entitled ? ' \u00b7 entitled' : ' \u00b7 hackathon only, no coupon')}
                          </div>
                        </div>

                        <div style={{ textAlign: 'center' }}>
                          {mode === 'entry' ? (
                            <input
                              type="checkbox"
                              checked={gateDone || gateOn}
                              disabled={gateDone || !!busy}
                              onChange={(e) => setMemberMarks((s2) => ({ ...s2, [m.id]: { ...s2[m.id], gate: e.target.checked } }))}
                              style={{ width: '20px', height: '20px', accentColor: GREEN }}
                            />
                          ) : entitled ? (
                            <input
                              type="checkbox"
                              checked={foodDone || foodOn}
                              disabled={foodDone || !!busy}
                              onChange={(e) => setMemberMarks((s2) => ({ ...s2, [m.id]: { ...s2[m.id], food: e.target.checked } }))}
                              style={{ width: '20px', height: '20px', accentColor: GREEN }}
                            />
                          ) : (
                            <span style={{ fontSize: '0.55rem', color: '#8f83a6', lineHeight: 1.2, display: 'block' }}>\u2014<br />no coupon</span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>

                {mode === 'arena' && (
                  <div style={{ fontSize: '0.7rem', color: '#8f83a6', marginTop: '8px' }}>
                    Arena ticks are team level: one per arena the docket holds, set when the team goes in.
                  </div>
                )}

                <button
                  type="button"
                  disabled={!!busy}
                  onClick={submitMarks}
                  style={{ marginTop: '10px', width: '100%', padding: '16px 18px', borderRadius: '12px', border: 'none', background: GREEN, color: '#0b0514', fontWeight: 800, fontSize: '1rem', letterSpacing: '0.06em', cursor: busy ? 'wait' : 'pointer' }}
                >
                  {busy === 'marks' ? 'Saving\u2026' : 'SAVE'}
                </button>
              </div>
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
