import React, { useMemo, useState } from 'react'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'

/**
 * Event finder: three questions, about thirty seconds, then three arenas that
 * fit. Every recommendation is scored against the real event data - team
 * limits, fees and domains come from events.json, nothing is hard-coded.
 */

const ALL = [...MANAGEMENT_EVENTS, ...CULTURAL_EVENTS, ...(HACKATHON_EVENT ? [HACKATHON_EVENT] : [])]

const WANTS = [
  {
    id: 'lead',
    label: 'Lead and decide',
    hint: 'Strategy, people, pressure',
    words: ['leadership', 'strategy', 'strategic', 'negotiation', 'hr', 'human', 'crisis', 'management', 'boardroom', 'yukti'],
  },
  {
    id: 'numbers',
    label: 'Numbers and markets',
    hint: 'Finance, data, analysis',
    words: ['finance', 'financial', 'data', 'analytics', 'analysis', 'supply', 'wealth', 'market', 'quant'],
  },
  {
    id: 'create',
    label: 'Create and perform',
    hint: 'Stage, sound, screen',
    words: [],
    cultural: true,
  },
  {
    id: 'build',
    label: 'Build something',
    hint: 'Code, product, AI',
    words: ['hack', 'tech', 'ai', 'build', 'product', 'innovation'],
    hack: true,
  },
]

const TEAMS = [
  { id: 'solo', label: 'Just me', size: 1 },
  { id: 'small', label: '2 to 3', size: 3 },
  { id: 'big', label: '4 or more', size: 4 },
]

const FEES = [
  { id: 'low', label: 'Under ₹250', test: (n) => n < 250 },
  { id: 'mid', label: '₹250 to ₹350', test: (n) => n >= 250 && n <= 350 },
  { id: 'high', label: 'Above ₹350', test: (n) => n > 350 },
  { id: 'any', label: 'Any fee', test: () => true },
]

function feeOf(ev) {
  return (ev && ev.feeStructure && ev.feeStructure.amount) || 0
}

function score(ev, want, team, fee) {
  let s = 0
  const domain = String(ev.domain || '').toLowerCase()
  const title = String(ev.title || '').toLowerCase()

  if (want.cultural && ev.type === 'cul') s += 6
  if (want.hack && ev.type === 'hack') s += 6
  if (want.words && want.words.length) {
    if (want.words.some((w) => domain.includes(w) || title.includes(w))) s += 5
  }
  if (!want.cultural && !want.hack && ev.type === 'man') s += 1

  const min = (ev.teamConstraints && ev.teamConstraints.minMembers) || 1
  const max = (ev.teamConstraints && ev.teamConstraints.maxMembers) || 1
  if (team.size >= min && team.size <= max) s += 4
  else if (team.size > max) s -= 3
  else s += 1

  if (fee.test(feeOf(ev))) s += 2

  return s
}

export default function EventFinder() {
  const [step, setStep] = useState(0)
  const [want, setWant] = useState(null)
  const [team, setTeam] = useState(null)
  const [fee, setFee] = useState(null)

  const answers = [want, team, fee]
  const done = step >= 3

  const picks = useMemo(() => {
    if (!done || !want || !team || !fee) return []
    return ALL
      .map((ev) => ({ ev, s: score(ev, want, team, fee) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, 3)
  }, [done, want, team, fee])

  const reset = () => { setStep(0); setWant(null); setTeam(null); setFee(null) }

  const openArena = (id) => {
    window.dispatchEvent(new CustomEvent('yukti:arena', { detail: { arenaId: id } }))
  }

  return (
    <section className="section finder" id="finder">
      <div className="finder-head">
        <div className="mono finder-kicker">Find your arena</div>
        <h2 className="finder-title">Three questions, then three arenas</h2>
        <p className="finder-sub">Thirty seconds. Everything it suggests comes from the real event list.</p>
      </div>

      <div className="finder-card">
        <div className="finder-dots" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <span key={i} className={'finder-dot' + (answers[i] ? ' is-done' : step === i ? ' is-now' : '')} />
          ))}
        </div>

        {step === 0 && (
          <>
            <h3 className="finder-q">What do you want out of the two days?</h3>
            <div className="finder-options">
              {WANTS.map((o) => (
                <button key={o.id} type="button" className="finder-option" onClick={() => { setWant(o); setStep(1) }}>
                  <span className="finder-option-label">{o.label}</span>
                  <span className="finder-option-hint mono">{o.hint}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <h3 className="finder-q">How many are on your team?</h3>
            <div className="finder-options">
              {TEAMS.map((o) => (
                <button key={o.id} type="button" className="finder-option" onClick={() => { setTeam(o); setStep(2) }}>
                  <span className="finder-option-label">{o.label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <h3 className="finder-q">Entry fee per person?</h3>
            <div className="finder-options">
              {FEES.map((o) => (
                <button key={o.id} type="button" className="finder-option" onClick={() => { setFee(o); setStep(3) }}>
                  <span className="finder-option-label">{o.label}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {done && (
          <>
            <h3 className="finder-q">Your three arenas</h3>
            <div className="finder-results">
              {picks.map(({ ev }) => (
                <button key={ev.id} type="button" className="finder-result" onClick={() => openArena(ev.id)}>
                  <span className="finder-result-title">{ev.title}</span>
                  <span className="finder-result-domain">{ev.domain}</span>
                  <span className="finder-result-meta mono">
                    <span>{ev.feeStructure ? ev.feeStructure.displayFee : ''}</span>
                    <span>
                      {ev.teamConstraints
                        ? ev.teamConstraints.maxMembers === 1
                          ? 'Solo entry'
                          : ev.teamConstraints.minMembers + ' to ' + ev.teamConstraints.maxMembers + ' members'
                        : ''}
                    </span>
                  </span>
                  <span className="finder-result-go mono">Open arena →</span>
                </button>
              ))}
            </div>
            <button type="button" className="btn ghost finder-again" onClick={reset}>Start again</button>
          </>
        )}
      </div>
    </section>
  )
}
