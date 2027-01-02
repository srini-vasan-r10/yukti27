import React, { useMemo, useState } from 'react'
import { MADURAI_PLACES, MADURAI_CATEGORIES } from '../data/maduraiPlaces'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'
import YuktiSelect from '../components/YuktiSelect'

/**
 * YUKTI '27 — Explore Madurai.
 *
 * The committee's own list of places, grouped by the ten categories it came
 * with. One filter row narrows the page to temples, or food, or day trips; the
 * cards keep the same dark-and-gold language as the rest of the site. Where a
 * real photograph of the place exists it is shown; where it does not, the tile
 * is drawn from the category, so nothing ever renders as a broken image.
 */

const CATEGORY_MARK = {
  'non-veg': 'NV',
  'veg and drinks': 'V',
  temple: '\u25C8',
  church: '\u271D',
  mosque: '\u263E',
  heritage: '\u25A4',
  market: '\u25A6',
  park: '\u2767',
  'place to see': '\u25C9',
  'day trip': '\u27A4',
}

const CATEGORY_TINT = {
  'non-veg': 'rgba(214,120,90,0.22)',
  'veg and drinks': 'rgba(140,200,140,0.20)',
  temple: 'rgba(245,215,127,0.20)',
  church: 'rgba(170,190,235,0.20)',
  mosque: 'rgba(150,215,200,0.20)',
  heritage: 'rgba(205,165,235,0.20)',
  market: 'rgba(240,190,120,0.20)',
  park: 'rgba(150,210,160,0.20)',
  'place to see': 'rgba(200,200,235,0.20)',
  'day trip': 'rgba(235,190,140,0.20)',
}

const label = (id) => (MADURAI_CATEGORIES.find((c) => c.id === id) || {}).label || id

const BUDGET_PRESETS = [1000, 2000, 3000, 5000, 8000, 12000, 20000]

const CATEGORY_NOTE = {
  'non-veg': 'Madurai\u2019s own cooking, best at lunch.',
  'veg and drinks': 'Vegetarian kitchens and the sweet, cold things.',
  temple: 'The town is built around these.',
  church: 'One of the old churches of the city.',
  mosque: 'The oldest mosque in Madurai.',
  heritage: 'Palaces, mandapams and the museum.',
  market: 'Flowers, cloth and the everyday.',
  park: 'Somewhere to sit down for an hour.',
  'place to see': 'Worth the walk on its own.',
  'day trip': 'A half day or a full one, out of town.',
}

export default function ExploreMaduraiPage() {
  const [filter, setFilter] = useState(() => {
    try {
      const wanted = new URLSearchParams(window.location.search).get('category')
      return MADURAI_CATEGORIES.some((c) => c.id === wanted) ? wanted : 'all'
    } catch {
      return 'all'
    }
  })

  // The itinerary builder: how long, how much, what for.
  const [days, setDays] = useState(2)
  const [budget, setBudget] = useState(2000)
  // The budget is picked from the amounts people actually spend, with an
  // "other amount" that opens a plain number field for anything else.
  const isCustomBudget = !BUDGET_PRESETS.includes(Number(budget))
  const [picked, setPicked] = useState([])
  const [plan, setPlan] = useState('')
  const [planBusy, setPlanBusy] = useState(false)
  const [planError, setPlanError] = useState('')

  // The plan is built by the site's own assistant, on the same edge function the
  // chat uses, with the places on this page as the only thing it may pick from.
  const buildPlan = async () => {
    if (planBusy) return
    setPlanBusy(true)
    setPlanError('')
    setPlan('')
    try {
      const pool = picked.length ? MADURAI_PLACES.filter((p) => picked.includes(p.category)) : MADURAI_PLACES
      const payload = JSON.stringify({
        mode: 'itinerary',
        days: Number(days) || 1,
        budget: Number(budget) || 0,
        interests: picked.map((id) => label(id)),
        places: pool.slice(0, 60).map((p) => ({
          name: p.name,
          category: p.category,
          area: p.area,
          timings: p.timings,
          fee: p.fee,
          distance_km: p.distance_km,
          drive_time_min: p.drive_time_min,
        })),
      })
      // A request that never answers used to sit there until the browser gave
      // up, and the visitor saw "could not reach the server". It now gives up
      // on its own and asks once more before saying anything.
      const ask = async () => {
        const controller = new AbortController()
        const timer = window.setTimeout(() => controller.abort(), 32000)
        try {
          const res = await fetch(`${SUPABASE_URL}/functions/v1/ai-chat`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: SUPABASE_ANON_KEY,
              Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
            },
            body: payload,
            signal: controller.signal,
          })
          return { res, body: await res.json().catch(() => ({})) }
        } finally {
          window.clearTimeout(timer)
        }
      }
      let answer = null
      for (let attempt = 0; attempt < 2 && !answer; attempt += 1) {
        try {
          answer = await ask()
        } catch {
          answer = null
        }
      }
      if (!answer) throw new Error('no answer')
      if (answer.res.ok && answer.body.reply) setPlan(String(answer.body.reply))
      else setPlanError(answer.body.error || 'The planner did not answer. Try again in a minute.')
    } catch {
      setPlanError('Could not reach the planner. Check your connection and try again.')
    } finally {
      setPlanBusy(false)
    }
  }

  const counts = useMemo(() => {
    const map = { all: MADURAI_PLACES.length }
    MADURAI_PLACES.forEach((p) => { map[p.category] = (map[p.category] || 0) + 1 })
    return map
  }, [])

  const shown = useMemo(
    () => (filter === 'all' ? MADURAI_PLACES : MADURAI_PLACES.filter((p) => p.category === filter)),
    [filter],
  )

  return (
    <section className="section madurai-page" id="explore-madurai">
      <style>{`
        .madurai-page { padding-top: 120px; padding-bottom: 90px; }
        .madurai-wrap { max-width: 1180px; margin: 0 auto; padding: 0 20px; }
        .madurai-head { max-width: 760px; }
        .madurai-head h1 { font-size: clamp(2rem, 5vw, 3.4rem); line-height: 1.05; margin: 10px 0 14px; }
        .madurai-lead { color: #cbd5e1; font-size: 1rem; line-height: 1.6; margin: 0 0 8px; }
        .madurai-filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 26px 0 8px; }
        .madurai-chip { border: 1px solid rgba(245,215,127,0.35); background: rgba(245,215,127,0.06); color: #e7dcc2;
          border-radius: 999px; padding: 8px 15px; font-size: 0.82rem; cursor: pointer; transition: all .16s ease; }
        .madurai-chip:hover { border-color: rgba(245,215,127,0.7); color: #F5D77F; }
        .madurai-chip.is-on { background: #F5D77F; border-color: #F5D77F; color: #1a0d22; font-weight: 700; }
        .madurai-chip .n { opacity: 0.7; font-size: 0.74rem; margin-left: 5px; }
        .madurai-count { color: #94a3b8; font-size: 0.78rem; margin: 10px 0 18px; }
        .madurai-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 18px; }
        .madurai-card { border: 1px solid rgba(197,155,60,0.28); border-radius: 14px; overflow: hidden;
          background: rgba(23,10,34,0.66); display: flex; flex-direction: column; }
        .madurai-media { position: relative; aspect-ratio: 16 / 10; overflow: hidden; }
        .madurai-media img { width: 100%; height: 100%; object-fit: cover; display: block; }
        .madurai-tile { width: 100%; height: 100%; display: flex; flex-direction: column; align-items: center;
          justify-content: center; gap: 10px; padding: 20px 22px; box-sizing: border-box; text-align: center;
          border-bottom: 1px solid rgba(197,155,60,0.22); }
        .madurai-tile-mark { font-family: 'JetBrains Mono', monospace; font-size: 0.78rem; letter-spacing: 0.3em;
          color: rgba(245,215,127,0.5); }
        .madurai-tile-name { font-family: Georgia, serif; font-size: 1.14rem; line-height: 1.28; color: #F5EDE0;
          max-width: 94%; }
        .madurai-tile-cat { font-size: 0.6rem; letter-spacing: 0.18em; text-transform: uppercase;
          color: rgba(245,215,127,0.78); }
        .madurai-cat { position: absolute; top: 10px; left: 10px; background: rgba(12,5,20,0.78); border: 1px solid rgba(245,215,127,0.4);
          color: #F5D77F; border-radius: 999px; padding: 4px 10px; font-size: 0.62rem; letter-spacing: 0.12em; text-transform: uppercase; }
        .madurai-body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
        .madurai-name { font-size: 1.06rem; color: #f8fafc; font-weight: 700; line-height: 1.25; }
        .madurai-note { color: #cbd5e1; font-size: 0.86rem; line-height: 1.45; }
        .madurai-meta { display: grid; gap: 4px; font-size: 0.78rem; color: #94a3b8; margin-top: 2px; }
        .madurai-meta b { color: #cbb9a0; font-weight: 600; }
        .madurai-map { margin-top: auto; padding-top: 10px; font-size: 0.8rem; color: #F5D77F; text-decoration: none; }
        .madurai-map:hover { text-decoration: underline; }
        .madurai-credit { font-size: 0.68rem; color: #7c8aa0; line-height: 1.4; }
        .madurai-credit a { color: #9aa8bd; text-decoration: none; }
        .madurai-credit a:hover { text-decoration: underline; color: #F5D77F; }
        .madurai-media img { background: #1a0d22; }
        .madurai-plan { border: 1px solid rgba(197,155,60,0.3); border-radius: 16px; padding: 20px;
          margin: 26px 0 6px; background: linear-gradient(180deg, rgba(31,14,44,0.86), rgba(23,10,34,0.7)); }
        .madurai-plan h2 { font-size: clamp(1.3rem, 3vw, 1.8rem); margin: 6px 0 8px; }
        .madurai-plan-fields { display: grid; grid-template-columns: 120px 1fr; gap: 12px; margin: 16px 0 8px; }
        .madurai-field { display: flex; flex-direction: column; gap: 6px; font-size: 0.72rem; color: #94a3b8; letter-spacing: 0.06em; text-transform: uppercase; }
        .madurai-field select, .madurai-field input { background: rgba(255,255,255,0.04); border: 1px solid rgba(197,155,60,0.35);
          border-radius: 10px; color: #f4eefc; padding: 9px 11px; font-size: 0.9rem; width: 100%; box-sizing: border-box; }
        .madurai-plan-label { display: block; font-size: 0.72rem; letter-spacing: 0.1em; text-transform: uppercase; color: #C59B3C; margin-top: 6px; }
        .madurai-plan-go { margin-top: 16px; width: 100%; border: 1px solid #F5D77F; background: #F5D77F; color: #1a0d22;
          font-weight: 700; border-radius: 12px; padding: 12px 18px; font-size: 0.92rem; cursor: pointer; }
        .madurai-plan-go:disabled { opacity: 0.55; cursor: default; }
        .madurai-amount { appearance: textfield; -moz-appearance: textfield; }
        .madurai-amount::-webkit-outer-spin-button, .madurai-amount::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
        .madurai-plan-error { color: #ffb4a2; font-size: 0.84rem; margin: 10px 0 0; }
        .madurai-plan-out { margin-top: 16px; border-top: 1px solid rgba(197,155,60,0.25); padding-top: 14px; }
        .madurai-plan-out-head { display: flex; justify-content: space-between; align-items: center; font-size: 0.72rem;
          letter-spacing: 0.1em; text-transform: uppercase; color: #C59B3C; margin-bottom: 10px; }
        .madurai-plan-out-head button { background: none; border: 0; color: #94a3b8; font-size: 0.72rem; cursor: pointer; text-decoration: underline; }
        .madurai-plan-out pre { white-space: pre-wrap; font-family: inherit; font-size: 0.9rem; line-height: 1.65; color: #e8e2f2; margin: 0; }
        @media (max-width: 640px) {
          .madurai-plan { padding: 16px; }
          .madurai-plan-fields { grid-template-columns: 1fr; }
          .madurai-page { padding-top: 96px; }
          .madurai-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      <div className="madurai-wrap">
        <header className="madurai-head">
          <div className="mono gold" style={{ fontSize: '0.7rem', letterSpacing: '0.18em' }}>
            FOR DELEGATES COMING TO TSM
          </div>
          <h1>
            Explore <span className="gold">Madurai.</span>
          </h1>
          <p className="madurai-lead">
            {MADURAI_PLACES.length} places the committee actually sends people to: the temples the town is built
            around, the messes worth a detour, and the day trips that fit around the fest. Every card carries the
            note, where it is, when it opens, what it costs, and how far it is from TSM.
          </p>
          <p className="madurai-lead" style={{ fontSize: '0.86rem', color: '#94a3b8' }}>
            Distances and drive times are from the TSM campus, Madurai. Timings change: check before you set out,
            and open the map link for the way there.
          </p>
        </header>

        <div className="madurai-plan">
          <div className="mono gold" style={{ fontSize: '0.7rem', letterSpacing: '0.18em' }}>PLAN IT FOR ME</div>
          <h2>Build an itinerary.</h2>
          <p className="madurai-lead" style={{ fontSize: '0.92rem' }}>
            Say how many days you have and what you are into. It picks from the places on this page and puts them in an
            order that fits their timings and the drive from TSM.
          </p>
          <div className="madurai-plan-fields">
            <div className="madurai-field">
              <span>Days</span>
              <YuktiSelect
                ariaLabel="Days"
                value={String(days)}
                onChange={(next) => setDays(Number(next))}
                options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: `${n} ${n === 1 ? 'day' : 'days'}` }))}
              />
            </div>
            <div className="madurai-field">
              <span>Budget for the whole stay</span>
              <YuktiSelect
                ariaLabel="Budget for the whole stay"
                value={isCustomBudget ? 'other' : String(budget)}
                onChange={(next) => {
                  if (next === 'other') {
                    setBudget('')
                    return
                  }
                  setBudget(Number(next))
                }}
                options={[
                  ...BUDGET_PRESETS.map((n) => ({ value: String(n), label: `Rs ${n.toLocaleString('en-IN')}` })),
                  { value: 'other', label: 'Other amount\u2026' },
                ]}
              />
              {isCustomBudget && (
                <input
                  className="madurai-amount"
                  type="number"
                  min="0"
                  step="100"
                  inputMode="numeric"
                  placeholder="Amount in rupees"
                  aria-label="Budget in rupees"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
              )}
            </div>
          </div>
          <span className="madurai-plan-label">What you are into</span>
          <div className="madurai-filters" style={{ margin: '10px 0 0' }}>
            {MADURAI_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`madurai-chip${picked.includes(c.id) ? ' is-on' : ''}`}
                onClick={() => setPicked((prev) => (prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]))}
              >
                {c.label}
              </button>
            ))}
          </div>
          <button type="button" className="madurai-plan-go" onClick={buildPlan} disabled={planBusy}>
            {planBusy ? 'Building your plan\u2026' : 'Build my plan'}
          </button>
          {planError && <p className="madurai-plan-error">{planError}</p>}
          {plan && (
            <div className="madurai-plan-out">
              <div className="madurai-plan-out-head">
                <span>{days} {days === 1 ? 'day' : 'days'} in Madurai</span>
                <button type="button" onClick={() => setPlan('')}>Clear</button>
              </div>
              <pre>{plan}</pre>
            </div>
          )}
        </div>

        <div className="madurai-filters">
          <button type="button" className={`madurai-chip${filter === 'all' ? ' is-on' : ''}`} onClick={() => setFilter('all')}>
            Everything <span className="n">{counts.all}</span>
          </button>
          {MADURAI_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`madurai-chip${filter === c.id ? ' is-on' : ''}`}
              onClick={() => setFilter(c.id)}
            >
              {c.label} <span className="n">{counts[c.id] || 0}</span>
            </button>
          ))}
        </div>
        <div className="madurai-count">
          {shown.length} {shown.length === 1 ? 'place' : 'places'}
          {filter !== 'all' ? ` \u00b7 ${CATEGORY_NOTE[filter] || ''}` : ''}
        </div>

        <div className="madurai-grid">
          {shown.map((place, index) => (
            <article className="madurai-card" key={place.id}>
              <div className="madurai-media">
                {place.image ? (
                  <img
                    src={place.image}
                    alt={place.image_alt || place.name}
                    width={1000}
                    height={625}
                    loading={index < 3 ? 'eager' : 'lazy'}
                    fetchpriority={index < 3 ? 'high' : 'auto'}
                    decoding="async"
                  />
                ) : (
                  <div
                    className="madurai-tile"
                    style={{ background: `linear-gradient(135deg, ${CATEGORY_TINT[place.category] || 'rgba(245,215,127,0.15)'}, rgba(23,10,34,0.92))` }}
                    aria-hidden="true"
                  >
                    <span className="madurai-tile-mark">{CATEGORY_MARK[place.category] || '\u25C6'}</span>
                    <span className="madurai-tile-name">{place.name}</span>
                    <span className="madurai-tile-cat">{label(place.category)}</span>
                  </div>
                )}
                <span className="madurai-cat">{label(place.category)}</span>
              </div>
              <div className="madurai-body">
                <div className="madurai-name">{place.name}</div>
                {place.note && <div className="madurai-note">{place.note}</div>}
                <div className="madurai-meta">
                  {place.area && <div><b>Where</b> {place.area}</div>}
                  {place.timings && <div><b>Timings</b> {place.timings}</div>}
                  {place.fee && <div><b>Fee</b> {place.fee}</div>}
                  {place.distance_km != null && (
                    <div>
                      <b>From TSM</b> {place.distance_km} km
                      {place.drive_time_min != null ? ` \u00b7 about ${place.drive_time_min} min` : ''}
                    </div>
                  )}
                </div>
                {place.maps_url && (
                  <a className="madurai-map" href={place.maps_url} target="_blank" rel="noreferrer">
                    Open in Maps &rarr;
                  </a>
                )}
                {place.image && place.image_credit && (
                  <div className="madurai-credit">
                    Photo:{' '}
                    {place.image_credit.page ? (
                      <a href={place.image_credit.page} target="_blank" rel="noreferrer">
                        {place.image_credit.author || place.image_credit.source}
                      </a>
                    ) : (
                      place.image_credit.author || place.image_credit.source
                    )}
                    {place.image_credit.license ? ` \u00b7 ${place.image_credit.license}` : ''}
                    {place.image_credit.author && place.image_credit.author.toLowerCase() !== place.image_credit.source.toLowerCase()
                      ? ` \u00b7 ${place.image_credit.source}`
                      : ''}
                    {place.image_generic ? ' \u00b7 representative photo' : ''}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  )
}
