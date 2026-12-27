import React, { useEffect, useMemo, useState } from 'react'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS, HACKATHON_EVENT } from '../utils/confluenceData'
import { downloadEventIcs } from '../utils/ics'
import LiveOpenArenas from './LiveOpenArenas'

/**
 * Arena explorer.
 *
 * Every number on these cards is read from the same events.json the rest of
 * the site prints - fee, team size, prize, date, reporting time. Nothing here
 * is typed in by hand.
 */

const TABS = [
  { id: 'man', label: 'Management', events: MANAGEMENT_EVENTS },
  { id: 'cul', label: 'Cultural', events: CULTURAL_EVENTS },
  { id: 'hack', label: 'Hackathon', events: HACKATHON_EVENT ? [HACKATHON_EVENT] : [] },
]

const FEE_FILTERS = [
  { id: 'any', label: 'Any fee', test: () => true },
  { id: 'upto250', label: 'Up to \u20b9250', test: (e) => feeOf(e) <= 250 },
  { id: 'mid', label: '\u20b9251 - \u20b9350', test: (e) => feeOf(e) > 250 && feeOf(e) <= 350 },
  { id: 'high', label: '\u20b9351 and up', test: (e) => feeOf(e) > 350 },
]

const TEAM_FILTERS = [
  { id: 'any', label: 'Any team', test: () => true },
  { id: 'solo', label: 'Solo', test: (e) => maxTeam(e) === 1 },
  { id: 'small', label: '2 to 3', test: (e) => maxTeam(e) >= 2 && maxTeam(e) <= 3 },
  { id: 'large', label: '4 and up', test: (e) => maxTeam(e) >= 4 },
]

const PRIZE_FILTERS = [
  { id: 'any', label: 'Any prize', test: () => true },
  { id: 'p15', label: '\u20b915,000 and up', test: (e) => prizeOf(e) >= 15000 },
  { id: 'p18', label: '\u20b918,000 and up', test: (e) => prizeOf(e) >= 18000 },
]

function feeOf(ev) {
  const n = ev?.feeStructure?.amount
  if (typeof n === 'number') return n
  const m = /\d+/.exec(String(ev?.fee || ''))
  return m ? parseInt(m[0], 10) : 0
}
function prizeOf(ev) {
  const m = /[\d,]+/.exec(String(ev?.prizes || ''))
  return m ? parseInt(m[0].replace(/,/g, ''), 10) : 0
}
function maxTeam(ev) {
  return ev?.teamConstraints?.maxMembers || 1
}

function FilterRow({ title, options, value, onChange }) {
  return (
    <div className="arena-filter">
      <span className="arena-filter-title mono">{title}</span>
      <div className="arena-filter-chips" role="group" aria-label={title}>
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            className={'arena-chip' + (value === o.id ? ' is-on' : '')}
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function ArenaExplorer({ onRegister }) {
  const [tab, setTab] = useState('man')
  const [fee, setFee] = useState('any')
  const [team, setTeam] = useState('any')
  const [prize, setPrize] = useState('any')
  const [open, setOpen] = useState(null)

  const active = TABS.find((t) => t.id === tab) || TABS[0]

  const shown = useMemo(() => {
    const f = FEE_FILTERS.find((x) => x.id === fee)?.test || (() => true)
    const t = TEAM_FILTERS.find((x) => x.id === team)?.test || (() => true)
    const p = PRIZE_FILTERS.find((x) => x.id === prize)?.test || (() => true)
    return active.events.filter((e) => f(e) && t(e) && p(e))
  }, [active, fee, team, prize])

  // Anything on the page can ask for a specific arena: the finder does, and so
  // could a share link.
  useEffect(() => {
    const ask = (e) => {
      const id = e && e.detail && e.detail.arenaId
      if (!id) return
      const ev = TABS.flatMap((t) => t.events).find((x) => x.id === id)
      if (!ev) return
      setOpen(ev)
      const el = document.getElementById('arenas')
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    window.addEventListener('yukti:arena', ask)
    return () => window.removeEventListener('yukti:arena', ask)
  }, [])

  useEffect(() => {
    if (!open) return undefined
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(null)
    }
    document.addEventListener('keydown', onKey)
    document.body.classList.add('arena-sheet-open')
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.classList.remove('arena-sheet-open')
    }
  }, [open])

  return (
    <section className="section arena-explorer" id="arenas">
      <div className="arena-head">
        <div className="mono arena-kicker">Arena explorer</div>
        <h2 className="arena-title">Every arena, filterable</h2>
        <p className="arena-sub">
          Fees, team sizes and prizes as printed on this year&rsquo;s posters. Tap any card for its rounds.
        </p>
        <LiveOpenArenas />
      </div>

      <div className="arena-tabs" role="tablist" aria-label="Arena category">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={'arena-tab' + (tab === t.id ? ' is-on' : '')}
            onClick={() => { setTab(t.id); setOpen(null) }}
          >
            {t.label}
            <span className="arena-tab-count">{t.events.length}</span>
          </button>
        ))}
      </div>

      <div className="arena-filters">
        <FilterRow title="Fee" options={FEE_FILTERS} value={fee} onChange={setFee} />
        <FilterRow title="Team size" options={TEAM_FILTERS} value={team} onChange={setTeam} />
        <FilterRow title="Prize" options={PRIZE_FILTERS} value={prize} onChange={setPrize} />
      </div>

      <div className="arena-count mono">
        {shown.length} of {active.events.length} arenas
      </div>

      <div className="arena-grid">
        {shown.map((ev) => (
          <button type="button" key={ev.id} className="arena-card" onClick={() => setOpen(ev)}>
            <span className="arena-card-num mono">{ev.num}</span>
            <span className="arena-card-title">{ev.title}</span>
            <span className="arena-card-domain">{ev.domain || ev.category || ''}</span>
            <span className="arena-card-meta mono">{ev.fee}</span>
            <span className="arena-card-meta mono">{ev.teamSize}</span>
            <span className="arena-card-prize mono">{ev.prizes}</span>
          </button>
        ))}
        {shown.length === 0 && (
          <p className="arena-empty">No arena matches those three filters. Widen one of them.</p>
        )}
      </div>

      {open && (
        <>
          <div className="arena-scrim" onClick={() => setOpen(null)} />
          <aside className="arena-sheet" role="dialog" aria-modal="true" aria-label={open.title}>
            <div className="arena-sheet-top">
              <span className="mono arena-sheet-num">Arena {open.num}</span>
              <button type="button" className="arena-sheet-close" onClick={() => setOpen(null)} aria-label="Close">&#215;</button>
            </div>
            <h3 className="arena-sheet-title">{open.title}</h3>
            <div className="arena-sheet-domain">{open.domain || open.category || ''}</div>
            <p className="arena-sheet-desc">{open.shortDesc}</p>

            <dl className="arena-facts">
              <div><dt className="mono">Fee</dt><dd>{open.fee}</dd></div>
              <div><dt className="mono">Team</dt><dd>{open.teamSize}</dd></div>
              <div><dt className="mono">Prize</dt><dd>{open.prizes}</dd></div>
              <div><dt className="mono">Date</dt><dd>{open.scheduleMeta?.date || 'To be announced'}</dd></div>
              <div><dt className="mono">Reporting</dt><dd>{open.scheduleMeta?.reportingTime || 'To be announced'}</dd></div>
              <div><dt className="mono">Mode</dt><dd>{open.scheduleMeta?.mode || 'Offline On-Campus'}</dd></div>
            </dl>

            {Array.isArray(open.rounds) && open.rounds.length > 0 && (
              <div className="arena-rounds">
                <div className="mono arena-rounds-title">Rounds</div>
                <ol>
                  {open.rounds.map((r) => (
                    <li key={r.name}>
                      <strong>{r.name}</strong>
                      <span>{r.desc}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}

            <div className="arena-sheet-actions">
              <button type="button" className="btn" onClick={() => downloadEventIcs(open)}>
                Add to calendar
              </button>
              <button
                type="button"
                className="btn ghost"
                onClick={() => { setOpen(null); if (onRegister) onRegister() }}
              >
                Register
              </button>
            </div>
            <p className="arena-sheet-note mono">
              Hall to be confirmed by the committee. The calendar file carries the date and reporting time only.
            </p>
          </aside>
        </>
      )}
    </section>
  )
}
