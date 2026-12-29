/**
 * YUKTI '27 — Static HTML & SEO Pre-rendering Script
 *
 * Writes a standalone HTML file for every public route:
 * - /index.html (home)
 * - /events/management/index.html
 * - /events/cultural/index.html
 * - /register/index.html
 *
 * Each file carries the route's real content inside #root, not an empty div and
 * not a separately written <noscript>. A crawler that never runs JavaScript
 * reads the same arenas, rounds, fees, prizes and hackathon brief the app
 * renders, and a browser without JavaScript shows the same thing. React
 * replaces the block on mount (index.html hides it before the first paint, so
 * nothing flashes).
 *
 * Each file also carries route-specific <title>, description, canonical, Open
 * Graph, Twitter and hreflang tags, and the Event JSON-LD only on the home
 * route.
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { SITE_ORIGIN } from './site.config.js'
import { REGISTRATION_OPEN } from './src/utils/featureFlags.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const distDir = path.resolve(__dirname, 'dist')
const eventsJsonPath = path.resolve(__dirname, 'public/events.json')
const events = JSON.parse(fs.readFileSync(eventsJsonPath, 'utf-8'))

const siteUrl = (process.env.VITE_SITE_URL || SITE_ORIGIN).replace(/\/$/, '')
const isStaging = process.env.VITE_IS_STAGING === 'true'

const templatePath = path.join(distDir, 'index.html')
if (!fs.existsSync(templatePath)) {
  console.error('dist/index.html not found! Run vite build first.')
  process.exit(1)
}
const template = fs.readFileSync(templatePath, 'utf-8')

// ── helpers ──────────────────────────────────────────────────────────────
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

const managementEvents = events.filter((e) => e.type === 'man' && e.id !== 'hackathon-nexus')
const culturalEvents = events.filter((e) => e.type === 'cul')
const hackathon = events.find((e) => e.id === 'hackathon-nexus')

const whenText = (ev) => {
  const meta = ev.scheduleMeta || {}
  if (!meta.date) return ''
  const day = new Date(`${meta.date}T00:00:00+05:30`).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
  })
  return meta.reportingTime ? `${day}, reporting ${meta.reportingTime}` : day
}

const eventItem = (ev) => `
        <li>
          <h3>${esc(ev.title)} — ${esc(ev.domain || ev.category || '')}</h3>
          <p>${esc(ev.shortDesc || '')}</p>
          <p><strong>Format:</strong> ${esc(ev.teamSize || '')} · <strong>Entry fee:</strong> ${esc(ev.fee || 'to be announced')}${ev.prizes ? ` · <strong>Prize pool:</strong> ${esc(ev.prizes)}` : ''}${whenText(ev) ? ` · <strong>When:</strong> ${esc(whenText(ev))}` : ''}</p>${(ev.rounds || []).length ? `
          <p><strong>Rounds:</strong></p>
          <ol>${ev.rounds.map((r) => `
            <li><strong>${esc(r.name)}</strong>${r.desc ? `: ${esc(r.desc)}` : ''}</li>`).join('')}
          </ol>` : ''}${ev.poc ? `
          <p><strong>Coordinator:</strong> ${esc(ev.poc)}</p>` : ''}
        </li>`

const eventList = (list) => `<ul>${list.map(eventItem).join('')}
      </ul>`

const hackathonBlock = hackathon ? `
      <h3>The Hackathon</h3>
      <p>${esc(hackathon.shortDesc || '')} ${esc(hackathon.domain || '')}.</p>
      <p><strong>Open to:</strong> ${esc(hackathon.eligibility?.targetAudience || 'engineering students')} · <strong>Teams:</strong> ${esc(hackathon.teamSize || '')} · <strong>Entry fee:</strong> ${esc(hackathon.fee || '')}${hackathon.prizes ? ` · <strong>Prize pool:</strong> ${esc(hackathon.prizes)}` : ''}</p>
      <p>The hackathon has its own section and its own rules; the ${managementEvents.length} management arenas are listed separately below.${hackathon.poc ? ` Coordinator: ${esc(hackathon.poc)}.` : ''}</p>` : ''

const navBlock = `
        <nav aria-label="Main Navigation">
          <a href="/">Home</a> ·
          <a href="/events/management">Management Events</a> ·
          <a href="/events/cultural">Cultural Events</a> ·
          <a href="/about">About</a>${REGISTRATION_OPEN ? ` ·
          <a href="/register">Delegate Registration</a>` : ''}
        </nav>`

const brochureBlock = `
      <h2>Committee brochures</h2>
      <ul>
        <li><a href="/brochures/YUKTI27-Management-Events-Brochure.pdf">Management Events brochure (PDF)</a></li>
        <li><a href="/brochures/YUKTI27-Cultural-Events-Brochure.pdf">Cultural Events brochure (PDF)</a></li>
        <li><a href="/brochures/YUKTI27-Management-Events-Poster.pdf">Management Events poster (PDF)</a></li>
      </ul>`

// ── routes ───────────────────────────────────────────────────────────────
const routes = [
  {
    path: '',
    outputPath: 'index.html',
    title: "YUKTI ’27 — National Management Fest | TSM Madurai",
    description: "YUKTI ’27 is the 29th national management and cultural fest at TSM Madurai, 28-30 January 2027: 11 management events, 10 cultural events, 22 arenas in all.",
    canonical: `${siteUrl}/`,
    heading: "YUKTI ’27 — National Management & Cultural Fest",
    content: `
      <p><strong>Thiagarajar School of Management (TSM), Madurai · 28, 29 and 30 January 2027 · Theme: INTANGIBLES — INFINITE POSSIBILITIES</strong></p>
      <p>YUKTI ’27 is the 29th edition of TSM Madurai's national management and cultural fest: ${managementEvents.length} management events, ${culturalEvents.length} cultural events, ${events.length} arenas in all, with the hackathon in its own section. Prizes are worth ₹3,50,000 in all, and every registered participant gets a complimentary ₹50 food coupon (single use). Venue: TSM Campus, Thiruparankundram, Madurai, Tamil Nadu 625005.</p>

      <h2>About YUKTI ’27 and Thiagarajar School of Management</h2>
      <p>For more than two decades, YUKTI has stood as South India's hallmark national summit where ambitious business scholars, startup innovators, and elite creative performers unite. Conceived and hosted by Thiagarajar School of Management (TSM), Madurai — an autonomous institution established in 1962 and accredited NAAC A+ and NBA — YUKTI ’27 explores the thematic crucible of INTANGIBLES — Infinite Possibilities.</p>
      <p>We examine the critical inflection point where data intelligence intersects human intuition, testing how future corporate leaders harness unseen value, reputational capital, and adaptive resilience in high-stakes corporate environments. Over 1,800 delegates representing 60+ premier B-schools and undergraduate institutions converge for three days of intense competition, boardroom simulations, and cultural mastery.</p>

      <h2>Management Events (${managementEvents.length})</h2>
      <p>${esc(managementEvents.map((e) => e.title).join(', '))} — finance, marketing, human resources, analytics, operations, entrepreneurship, research, business quiz, sports auction and turnaround strategy, with each arena's format, entry fee, prize pool and rounds listed below.</p>
      ${eventList(managementEvents)}
${hackathonBlock}

      <h2>Cultural Confluence (${culturalEvents.length} events)</h2>
      <p>${esc(culturalEvents.map((e) => e.title).join(', '))} — music, dance, runway, advertising, film, photography, reels and a cipher hunt.</p>
      ${eventList(culturalEvents)}

      <h2>Registration</h2>
      <p>${REGISTRATION_OPEN ? `Registration is open. <a href="/register">Register as a delegate</a>: create an account, pick every arena you want to enter, and pay once for the total. Fees are charged per event, and per participant for the cultural events, exactly as printed in the committee brochures.` : 'Registration is closed at the moment.'}</p>
${brochureBlock}

      <h2>Internal Directory</h2>
      <ul>
        <li><a href="/events/management">Management Events & Arenas (${managementEvents.length} events)</a></li>
        <li><a href="/events/cultural">Cultural Events & Confluence (${culturalEvents.length} events)</a></li>
        ${REGISTRATION_OPEN ? '<li><a href="/register">Delegate Registration</a></li>' : ''}
      </ul>`,
  },
  {
    path: 'events/management',
    outputPath: 'events/management/index.html',
    title: "Management Events & National Arenas | YUKTI ’27 · TSM",
    description: "The 11 management events of YUKTI ’27 at TSM Madurai: arenas from Fintorum to Founder Sandbox, each with its format, fee and prize.",
    canonical: `${siteUrl}/events/management`,
    heading: "Management Confluence Arenas — YUKTI ’27",
    content: `
      <p>Rigorous management trials testing boardroom stress, quant valuation, AI resurgence, human capital, and best manager leadership at TSM Madurai: ${managementEvents.length} arenas, each shown with the domain label printed beside it on the committee's poster. The hackathon has its own section below.</p>
      <h2>The ${managementEvents.length} Management Arenas</h2>
      ${eventList(managementEvents)}
${hackathonBlock}
      ${REGISTRATION_OPEN ? '<p><a href="/register">Register your delegation for the management arenas</a></p>' : ''}`,
  },
  {
    path: 'events/cultural',
    outputPath: 'events/cultural/index.html',
    title: "Cultural Confluence & Spectacles | YUKTI ’27 · TSM",
    description: "Experience uninhibited artistry, battle of the bands, choreography, and solo performances at YUKTI '27 Cultural Confluence, TSM Madurai.",
    canonical: `${siteUrl}/events/cultural`,
    heading: "Cultural Confluence — YUKTI ’27",
    content: `
      <p>A multi-dimensional festival of music, choreography, drama, and digital arts hosted at Thiagarajar School of Management (TSM), Madurai: ${culturalEvents.length} cultural events, each with its format, entry fee and prize pool.</p>
      <h2>The ${culturalEvents.length} Cultural Events</h2>
      ${eventList(culturalEvents)}
      ${REGISTRATION_OPEN ? '<p><a href="/register">Register for the cultural events</a></p>' : ''}`,
  },
  {
    path: 'about',
    outputPath: 'about/index.html',
    title: "About YUKTI ’27 & TSM Madurai | YUKTI ’27",
    description: "About YUKTI, the 29th national management and cultural fest at TSM Madurai, and the institution that hosts it: 11 management events, 10 cultural events, 22 arenas in all.",
    canonical: `${siteUrl}/about`,
    heading: "About YUKTI ’27",
    content: `
      <p>For more than two decades, YUKTI has stood as South India's hallmark national summit where ambitious business scholars, startup innovators, and elite creative performers unite.</p>
      <h2>The summit</h2>
      <p>YUKTI ’27 creates a dynamic platform for students to participate in management competitions, celebrate cultural talent, and interact with industry professionals. It empowers emerging talent to explore ideas, showcase their abilities, strengthen their confidence, and build meaningful connections with students from diverse institutions.</p>
      <p>Conceived and hosted by Thiagarajar School of Management (TSM), Madurai — an autonomous institution established in 1962 and accredited NAAC A+ and NBA — YUKTI ’27 explores the thematic crucible of INTANGIBLES — Infinite Possibilities.</p>
      <p>We examine the critical inflection point where data intelligence intersects human intuition, testing how future corporate leaders harness unseen value, reputational capital, and adaptive resilience in high-stakes corporate environments.</p>
      <h2>About TSM</h2>
      <p>Thiagarajar School of Management (TSM), established in 1962, is one of India's reputed management institutions, with a legacy of academic excellence, industry relevance and leadership development.</p>
      <p>Spread across a 17-acre fully residential campus in Madurai, TSM consistently ranks among the top 100 B-schools in India (NIRF) and holds an A+ accreditation from NAAC, reinforcing its reputation for quality.</p>
      <p>With strong corporate-linked MBA and PGDM programmes, global collaborations, and specialisations in high-demand areas such as Finance, Operations, HR, Marketing, Analytics and Entrepreneurship, TSM attracts ambitious students from across the country.</p>
      <h2>Why students enter</h2>
      <ul>
        <li>Over 1,800 delegates representing 60+ premier B-schools and undergraduate institutions converge for three days of intense competition, boardroom simulations, and cultural mastery.</li>
        <li>${managementEvents.length} management events, ${culturalEvents.length} cultural events and the hackathon: 22 arenas in all.</li>
        <li>Prizes are worth ₹3,50,000 in all, and every registered participant gets a complimentary ₹50 food coupon (single use).</li>
        <li>The delegate pass with its scannable gate entry QR, the preliminary problem brief for each arena you enter, the delegate kit, and the ₹50 food coupon.</li>
      </ul>
      ${REGISTRATION_OPEN ? '<p><a href="/register">Register as a delegate</a> · <a href="/events/management">See the management arenas</a> · <a href="/events/cultural">See the cultural events</a></p>' : ''}`,
  },
  {
    path: 'register',
    outputPath: 'register/index.html',
    title: "Delegate Registration | YUKTI ’27 · TSM Madurai",
    description: "Register for YUKTI ’27 at TSM Madurai: 11 management events, 10 cultural events, 22 arenas in all. Pick your events, one docket, one fee.",
    canonical: `${siteUrl}/register`,
    heading: "Delegate Registration — YUKTI ’27",
    content: `
      <p>This is the YUKTI ’27 delegate registration page. Sign in, or create an account, and the form below it takes your docket: pick every arena you want to enter — ${managementEvents.length} management events and ${culturalEvents.length} cultural events — and pay once for the total.</p>
      <h2>How registration works</h2>
      <ol>
        <li>Create an account with your name, email, phone and college. An account is how the docket, the receipt and the delegate pass stay yours.</li>
        <li>Pick your events. Team arenas collect the roster in the same form.</li>
        <li>Pay once for the whole docket, by UPI or card. The receipt and the gate pass appear in the same account.</li>
      </ol>
      <h2>What it costs</h2>
      <p>Fees are charged per event, and per participant for the cultural events, exactly as printed in the committee brochures. Every registered participant also gets a complimentary ₹50 food coupon (single use only).</p>
      <ul>
        <li>Management arenas: ${esc(managementEvents.map((e) => `${e.title} ${e.fee || ''}`.trim()).join(' · '))}</li>
        <li>Cultural events: ${esc(culturalEvents.map((e) => `${e.title} ${e.fee || ''}`.trim()).join(' · '))}</li>
        ${hackathon ? `<li>Hackathon: ${esc(hackathon.title)} ${esc(hackathon.fee || '')}, teams of ${esc(hackathon.teamSize || '')}</li>` : ''}
      </ul>
      <h2>What you get</h2>
      <p>The delegate pass with its scannable gate entry QR, the preliminary problem brief for each arena you enter, the delegate kit, and the ₹50 food coupon.</p>
      <p><a href="/events/management">See the ${managementEvents.length} management arenas</a> or <a href="/events/cultural">the ${culturalEvents.length} cultural events</a> before you pick.</p>`,
  },
  {
    path: 'pass',
    outputPath: 'pass/index.html',
    title: "Official Delegate Entry Pass | YUKTI ’27 · TSM Madurai",
    description: "Official verified delegate security pass and gate credential for YUKTI '27 at Thiagarajar School of Management (TSM), Madurai.",
    canonical: `${siteUrl}/pass`,
    robots: 'noindex, follow',
    heading: "Official Delegate Entry Pass — YUKTI ’27",
    content: `
      <p>All-Arena delegate security pass with the scannable gate entry QR code for Thiagarajar School of Management (TSM), Madurai. A delegate's own pass opens only inside their own signed-in account.</p>`,
  },
  {
    path: 'sponsorship',
    outputPath: 'sponsorship/index.html',
    title: "Sponsors of YUKTI ’27 | TSM Madurai · 28–30 January 2027",
    description: "The sponsors of YUKTI ’27, the 29th summit at Thiagarajar School of Management, Madurai, and the sponsorship brochure.",
    canonical: `${siteUrl}/sponsorship`,
    heading: "Our sponsors — YUKTI ’27",
    content: `
      <p>YUKTI ’27 is the 29th edition of the summit at Thiagarajar School of Management (TSM), Madurai, running 28–30 January 2027.</p>
      <h2>Sponsors</h2>
      <p>HDFC Credila is a sponsor of YUKTI ’27.</p>
      <h2>Sponsorship brochure</h2>
      <p><a href="/sponsorship-brochure.pdf">Download the YUKTI ’27 sponsorship brochure</a>.</p>`,
  },
]

// ── one page per arena, for sharing ──────────────────────────────────────
// Each arena gets its own URL, title, description, canonical and preview card,
// so a shared link opens that arena rather than the whole events list.
const arenaRoutes = events.map((ev) => {
  const meta = ev.scheduleMeta || {}
  const day = meta.date
    ? new Date(`${meta.date}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : ''
  const bits = [
    day ? `Date: ${day}.` : '',
    meta.reportingTime ? `Reporting time: ${meta.reportingTime}.` : '',
    ev.teamSize ? `Team size: ${ev.teamSize}.` : '',
    ev.fee ? `Entry fee: ${ev.fee}.` : '',
    ev.prizes ? `Prize: ${ev.prizes}.` : '',
  ].filter(Boolean)
  const rounds = Array.isArray(ev.rounds) ? ev.rounds.map((r) => `<li>${esc(r.name)}${r.desc ? ` — ${esc(r.desc)}` : ''}</li>`).join('') : ''
  return {
    path: `arena/${ev.id}`,
    outputPath: `arena/${ev.id}/index.html`,
    title: `${ev.title} · YUKTI ’27 Arena | TSM Madurai`,
    description: `${ev.title} at YUKTI ’27, TSM Madurai, 28-30 January 2027: ${String(ev.shortDesc || '').replace(/\s+/g, ' ').slice(0, 150)}`,
    canonical: `${siteUrl}/arena/${ev.id}`,
    heading: `${ev.title} — YUKTI ’27`,
    content: `
      <p>${esc(ev.shortDesc || '')}</p>
      <p>${bits.map((b) => esc(b)).join(' ')}</p>
      ${rounds ? `<h2>Rounds</h2><ul>${rounds}</ul>` : ''}
      <p>${REGISTRATION_OPEN ? `<a href="/register">Register for ${esc(ev.title)}</a> · ` : ''}<a href="/events/${ev.type === 'cul' ? 'cultural' : 'management'}">See every arena</a></p>`,
  }
})

const activeRoutes = [...routes, ...arenaRoutes].filter((route) => REGISTRATION_OPEN || (route.path !== 'register'))

activeRoutes.forEach((route) => {
  const destPath = path.join(distDir, route.outputPath)
  fs.mkdirSync(path.dirname(destPath), { recursive: true })

  let html = template

  html = html.replace(/<title>.*?<\/title>/i, `<title>${route.title}</title>`)
  html = html.replace(/<meta name="description" content=".*?" \/>/i, `<meta name="description" content="${route.description}" />`)
  html = html.replace(/<link rel="canonical" href=".*?" \/>/i, `<link rel="canonical" href="${route.canonical}" />`)

  // Self-referencing hreflang: every page points at itself, not the homepage
  html = html.replace(/<link rel="alternate" hreflang="([^"]+)"[^>]*>/gi,
    (_m, lang) => `<link rel="alternate" hreflang="${lang}" href="${route.canonical}" />`)

  html = html.replace(/<meta property="og:title" content=".*?" \/>/i, `<meta property="og:title" content="${route.title}" />`)
  html = html.replace(/<meta property="og:description" content=".*?" \/>/i, `<meta property="og:description" content="${route.description}" />`)
  html = html.replace(/<meta property="og:url" content=".*?" \/>/i, `<meta property="og:url" content="${route.canonical}" />`)

  html = html.replace(/<meta name="twitter:title" content=".*?" \/>/i, `<meta name="twitter:title" content="${route.title}" />`)
  html = html.replace(/<meta name="twitter:description" content=".*?" \/>/i, `<meta name="twitter:description" content="${route.description}" />`)
  html = html.replace(/<meta name="twitter:url" content=".*?" \/>/i, `<meta name="twitter:url" content="${route.canonical}" />`)

  const robotsMeta = route.robots
    ? `<meta name="robots" content="${route.robots}" />`
    : isStaging
      ? '<meta name="robots" content="noindex, nofollow" />'
      : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />'
  html = html.replace('</head>', `  ${robotsMeta}\n  </head>`)

  // The Event JSON-LD belongs to the fest as a whole: home only. Copied onto
  // the other routes it described the same fest three more times.
  if (route.path !== '') {
    html = html.replace(/[ \t]*<script type="application\/ld\+json">[\s\S]*?<\/script>\n?/, '')
  }

  // Real content inside #root, hidden by index.html until React replaces it.
  const crawlable = `<div id="prerender">
      <header>${navBlock}
      </header>
      <main>
        <article>
          <h1>${route.heading}</h1>
          ${route.content}
        </article>
      </main>
    </div>`
  html = html.replace('<div id="root"></div>', `<div id="root">${crawlable}</div>`)

  fs.writeFileSync(destPath, html, 'utf-8')
  console.log(`✅ Pre-rendered static route: ${route.outputPath}`)
})

console.log('🎉 Static pre-rendering completed successfully!')
