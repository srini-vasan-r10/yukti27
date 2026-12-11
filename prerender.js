/**
 * YUKTI '27 — Static HTML & SEO Pre-rendering Script
 * 
 * Generates standalone static HTML files for all core routes:
 * - /index.html (Home)
 * - /events/management/index.html
 * - /events/cultural/index.html
 * - /register/index.html
 * 
 * Each generated page contains:
 * 1. Crawlable, keyword-rich semantic HTML (headings, descriptions, event listings)
 * 2. Route-specific <title>, <meta description>, canonical URL, and Open Graph tags
 * 3. Per-page self-referencing hreflang links (the Event JSON-LD is static in index.html)
 * 4. Staging protection (disallow indexing if VITE_IS_STAGING or vercel preview)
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

// Verify dist/index.html exists
const templatePath = path.join(distDir, 'index.html')
if (!fs.existsSync(templatePath)) {
  console.error('dist/index.html not found! Run vite build first.')
  process.exit(1)
}

const template = fs.readFileSync(templatePath, 'utf-8')

const routes = [
  {
    path: '',
    outputPath: 'index.html',
    title: "YUKTI ’27 — National Management Fest | TSM Madurai",
    description: "Join YUKTI ’27 at Thiagarajar School of Management (TSM), Madurai, 28-30 January 2027. The 29th edition: 11 management events, 10 cultural events and a hackathon track for engineering students.",
    canonical: `${siteUrl}/`,
    heading: "YUKTI ’27 — National Management & Cultural Fest",
    content: `
      <h2>The Strategy Confluence · Thiagarajar School of Management (TSM), Madurai</h2>
      <p>Theme: <strong>INTANGIBLES — INFINITE POSSIBILITIES</strong></p>
      <p>Dates: January 28, 29 & 30, 2027 | Venue: TSM Campus, Thiruparankundram, Madurai, Tamil Nadu 625005</p>
      
      <h3>About YUKTI '27 and Thiagarajar School of Management</h3>
      <p>
        For more than two decades, YUKTI has stood as South India's hallmark national summit where ambitious business scholars, startup innovators, and elite creative performers unite. Conceived and hosted by Thiagarajar School of Management (TSM), Madurai — an autonomous institution established in 1962 and accredited NAAC A+ and NBA — YUKTI ’27 explores the thematic crucible of INTANGIBLES — Infinite Possibilities.
      </p>
      <p>
        We examine the critical inflection point where data intelligence intersects human intuition, testing how future corporate leaders harness unseen value, reputational capital, and adaptive resilience in high-stakes corporate environments. Over 1,800 delegates representing 60+ premier B-schools and undergraduate institutions converge for three days of intense competition, boardroom simulations, and cultural mastery.
      </p>

      <h3>Flagship Competition Confluences</h3>
      <p>
        Participants can explore two dedicated tracks: the <strong>Management Arenas</strong>, 11 events printed on the committee poster covering finance, marketing, human resources, analytics, operations, entrepreneurship, research, business quiz, sports auction and turnaround strategy; and the <strong>Cultural Confluence</strong>, 10 events across music, dance, runway, advertising, film, photography, reels and a cipher hunt. The <strong>Hackathon</strong> runs as a separate track open to engineering students. Prizes are worth ₹3,50,000 in all, and every registered participant gets a complimentary ₹50 food coupon.
      </p>

      <h3>Internal Directory & Quick Navigation</h3>
      <ul>
        <li><a href="/events/management">Management Events & Arenas (11 Events)</a></li>
        <li><a href="/events/cultural">Cultural Events & Confluence (10 Events)</a></li>
        ${REGISTRATION_OPEN ? '<li><a href="/register">Official Delegate Registration Portal</a></li>' : ''}
        <li><a href="#about">About YUKTI '27 Philosophy</a></li>
        <li><a href="#legacy">TSM Madurai Legacy & Timeline</a></li>
        <li><a href="#sponsors">Corporate Partners & Sponsors</a></li>
      </ul>
    `
  },
  {
    path: 'events/management',
    outputPath: 'events/management/index.html',
    title: "Management Events & National Arenas | YUKTI ’27 · TSM",
    description: "The 11 management events of YUKTI '27 at TSM Madurai: Fintorum, The Apex Manager, Emporia, Roster Edge, Datavista, Founder Sandbox, Mindjack, Bizz-Quiz, Optimize, Pivot or Perish and IPL Auction, plus the Hackathon for engineering students.",
    canonical: `${siteUrl}/events/management`,
    heading: "Management Confluence Arenas — YUKTI ’27",
    content: `
      <p>Rigorous management trials testing boardroom stress, quant valuation, AI resurgence, human capital, and best manager leadership at TSM Madurai.</p>
      <h2>Flagship Management Competitions:</h2>
      <ul>
        ${events.filter(e => e.type === 'man').map(e => `
          <li>
            <h3>${e.title} (${e.domain})</h3>
            <p>${e.shortDesc}</p>
            <p><strong>Format:</strong> ${e.teamSize}</p>
            <p><strong>Registration:</strong> ${e.fee || 'to be announced'}${e.prizes ? ` · <strong>Prize pool:</strong> ${e.prizes}${e.prizeBreakdown ? ` (${e.prizeBreakdown})` : ''}` : ''}</p>
          </li>
        `).join('')}
      </ul>
      ${REGISTRATION_OPEN ? '<p><a href="/register">Register your delegation for Management Arenas</a></p>' : ''}
    `
  },
  {
    path: 'events/cultural',
    outputPath: 'events/cultural/index.html',
    title: "Cultural Confluence & Spectacles | YUKTI ’27 · TSM",
    description: "Experience uninhibited artistry, battle of the bands, choreography, and solo performances at YUKTI '27 Cultural Confluence, TSM Madurai.",
    canonical: `${siteUrl}/events/cultural`,
    heading: "Cultural Confluence — YUKTI ’27",
    content: `
      <p>A multi-dimensional festival of music, choreography, drama, and digital arts hosted at Thiagarajar School of Management (TSM), Madurai.</p>
      <h2>Cultural Flagship Tracks:</h2>
      <ul>
        ${events.filter(e => e.type === 'cul').map(e => `
          <li>
            <h3>${e.title} (${e.category || e.domain})</h3>
            <p>${e.shortDesc}</p>
            <p><strong>Format:</strong> ${e.format || e.teamSize}</p>
            <p><strong>Registration:</strong> ${e.fee || 'to be announced'}${e.prizes ? ` · <strong>Prize pool:</strong> ${e.prizes}${e.prizeBreakdown ? ` (${e.prizeBreakdown})` : ''}` : ''}</p>
          </li>
        `).join('')}
      </ul>
      ${REGISTRATION_OPEN ? '<p><a href="/register">Register for Cultural Events</a></p>' : ''}
    `
  },
  {
    path: 'register',
    outputPath: 'register/index.html',
    title: "Delegate Registration | YUKTI ’27 · TSM Madurai",
    description: "Register for YUKTI '27 at TSM Madurai: pick any number of arenas, one docket, one fee. 12 management events including the hackathon, and 10 cultural events.",
    canonical: `${siteUrl}/register`,
    heading: "Delegate Registration — YUKTI ’27",
    content: `
      <p>Registration is part of the YUKTI '27 home page. Pick every arena you want to enter, from one to all twenty-two, and pay once for the total: 12 management events including the hackathon, and 10 cultural events. Fees are charged per event, and per participant for the cultural events, exactly as printed in the committee brochures.</p>
      <p>One docket covers every arena a delegate picks. Team arenas collect the roster in the same form, and every registered participant gets a complimentary ₹50 food coupon (single use only).</p>
      <p>Registration includes the delegate pass, the preliminary problem brief and the delegate kit.</p>
      <p><a href="/#register">Go to the registration section</a> or <a href="/">return to the home confluence</a>.</p>
    `
  },
  {
    path: 'pass',
    outputPath: 'pass/index.html',
    title: "Official Delegate Entry Pass | YUKTI ’27 · TSM Madurai",
    description: "Official verified delegate security pass and gate credential for YUKTI '27 at Thiagarajar School of Management (TSM), Madurai.",
    canonical: `${siteUrl}/pass`,
    heading: "Official Delegate Entry Pass — YUKTI ’27",
    content: `
      <p>All-Arena delegate security pass with biometric badge and scannable gate entry QR code for Thiagarajar School of Management (TSM), Madurai.</p>
    `
  }
]

// The registration route only exists while the portal is open.
const activeRoutes = routes.filter(route => REGISTRATION_OPEN || route.path !== 'register')

activeRoutes.forEach(route => {
  const destPath = path.join(distDir, route.outputPath)
  fs.mkdirSync(path.dirname(destPath), { recursive: true })

  let html = template

  // Replace Title
  html = html.replace(/<title>.*?<\/title>/i, `<title>${route.title}</title>`)

  // Replace Description
  html = html.replace(/<meta name="description" content=".*?" \/>/i, `<meta name="description" content="${route.description}" />`)

  // Replace Canonical
  html = html.replace(/<link rel="canonical" href=".*?" \/>/i, `<link rel="canonical" href="${route.canonical}" />`)

  // Self-referencing hreflang: every page points at itself, not the homepage
  html = html.replace(/<link rel="alternate" hreflang="([^"]+)"[^>]*>/gi,
    (_m, lang) => `<link rel="alternate" hreflang="${lang}" href="${route.canonical}" />`)

  // Replace Open Graph title and desc
  html = html.replace(/<meta property="og:title" content=".*?" \/>/i, `<meta property="og:title" content="${route.title}" />`)
  html = html.replace(/<meta property="og:description" content=".*?" \/>/i, `<meta property="og:description" content="${route.description}" />`)
  html = html.replace(/<meta property="og:url" content=".*?" \/>/i, `<meta property="og:url" content="${route.canonical}" />`)

  // Replace Twitter title and desc
  html = html.replace(/<meta name="twitter:title" content=".*?" \/>/i, `<meta name="twitter:title" content="${route.title}" />`)
  html = html.replace(/<meta name="twitter:description" content=".*?" \/>/i, `<meta name="twitter:description" content="${route.description}" />`)
  html = html.replace(/<meta name="twitter:url" content=".*?" \/>/i, `<meta name="twitter:url" content="${route.canonical}" />`)

  // Robots directive for pre-rendered file
  const robotsMeta = isStaging 
    ? '<meta name="robots" content="noindex, nofollow" />' 
    : '<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />'
  html = html.replace('</head>', `  ${robotsMeta}\n  </head>`)

  // Inject crawlable content into noscript element (search bots parse it completely; human browsers never flash it)
  const botCrawlableContent = `
    <noscript>
      <header>
        <nav aria-label="Main Navigation">
          <a href="/">Home Confluence</a> · 
          <a href="/events/management">Management Events</a> · 
          <a href="/events/cultural">Cultural Events</a>${REGISTRATION_OPEN ? ` · 
          <a href="/register">Registration Portal</a>` : ''}
        </nav>
      </header>
      <main>
        <article>
          <h1>${route.heading}</h1>
          ${route.content}
        </article>
      </main>
    </noscript>
  `
  html = html.replace('<div id="root"></div>', `<div id="root"></div>${botCrawlableContent}`)

  fs.writeFileSync(destPath, html, 'utf-8')
  console.log(`✅ Pre-rendered static route: ${route.outputPath}`)
})

console.log('🎉 Static pre-rendering completed successfully!')
