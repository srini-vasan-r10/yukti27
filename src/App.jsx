import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { SITE_CONFIG, SPONSORS_DATA, MANAGEMENT_EVENTS, CULTURAL_EVENTS } from './utils/confluenceData'
import SEOHead from './utils/SEOHead'
import ChristmasSnow from './components/ChristmasSnow'
import SponsorshipPage from './pages/SponsorshipPage'
import { CHRISTMAS_EDITION } from './utils/edition'
import initThreeScene from './hero/threeScene'
import { REGISTRATION_OPEN } from './utils/featureFlags'
const ManagementEventsPage = lazy(() => import('./pages/ManagementEventsPage'))
const CulturalEventsPage = lazy(() => import('./pages/CulturalEventsPage'))
const Yukti26SponsorsPage = lazy(() => import('./pages/Yukti26SponsorsPage'))
const DelegatePassPage = lazy(() => import('./pages/DelegatePassPage'))
const AdminConsolePage = lazy(() => import('./pages/AdminConsolePage'))
const VolunteerVerifyPage = lazy(() => import('./pages/VolunteerVerifyPage'))
const DelegateLoginPage = lazy(() => import('./pages/DelegateLoginPage'))
const PassViewPage = lazy(() => import('./pages/PassViewPage'))
const PassLookupPage = lazy(() => import('./pages/PassLookupPage'))
const AiChatPage = lazy(() => import('./pages/AiChatPage'))
import SponsorsThisYearPage from './pages/SponsorsThisYearPage'
import WinnersPage from './pages/WinnersPage'
import ResultsCardsPage from './pages/ResultsCardsPage'
import ResultsEntryPage from './pages/ResultsEntryPage'
import ResultsGate from './components/ResultsGate'
import { RESULTS_PUBLIC, RESULTS_CARDS_PATH, RESULTS_PUBLIC_PATH, RESULTS_ENTRY_PATH } from './utils/featureFlags'
import GlitchText, { Glitchify, GlitchLink } from './components/GlitchText'
import PageGlitch from './components/PageGlitch'
import GlitchZone from './components/GlitchZone'
import YuktiAssistant from './components/YuktiAssistant'
import RobotHandWriter from './components/RobotHandWriter'
import { primaryLink, splitNotificationLink, scrollToHash } from './utils/notificationLinks'
import { loadAdminConsolePath, cachedAdminConsolePath, loadVolunteerPath, cachedVolunteerPath } from './utils/siteConfig'
import { loadEventOverrides, loadEvents, EVENTS } from './utils/eventsStore'
import { useEdition, editionBadge, datesLong, rupees } from './utils/editionStore'
import { loadNotifications, isPlainNotification, isAnnouncementNotification } from './utils/notificationsStore'
import { loadSponsors } from './utils/sponsorsStore'

/**
 * The page a deep link asks for, worked out before the first render.
 *
 * Without this every URL painted the home page first and swapped to its own
 * page a moment later: a visible flash, the largest layout shift on the site,
 * and on /register it also left the home page's canonical tag behind on the
 * registration page.
 */
// The private AI chat. Not linked from anywhere on the site, not in the
// sitemap, disallowed in robots.txt and noindex. Change this one line (plus the
// robots.txt line and the Vercel header rule) to move it.
const AI_CHAT_PATH = '/yk27-chat-9c4d7e12'

// The results deck. It was public at /winners-2027 and is not any more: the
// address is here rather than on any page, linked from nowhere, out of the
// sitemap, disallowed in robots.txt and noindex, and the page itself asks for a
// committee sign-in before it shows a result. Change this line (plus the
// robots.txt line and the Vercel header rule) to move it.
const WINNERS_PATH = '/yk27-results-5f3a91c7'

function pageFromLocation() {
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/'
  if (path === AI_CHAT_PATH) return 'aichat'
  if (path === '/') return 'home'
  if (path.includes('management')) return 'management'
  if (path.includes('cultural')) return 'cultural'
  if (path.includes('register') || path.includes('portal') || path.includes('login')) return REGISTRATION_OPEN ? 'portal' : 'home'
  // Hidden pages: no nav link, no sitemap entry, reachable only by URL.
  if (path === '/sponsorship') return 'sponsorship'
  if (path.replace(/\/+$/, '') === '/sponsors-2027') return 'sponsors2027'
  if (path.includes('sponsors')) return 'sponsors'
  if (path.startsWith('/p/')) return 'passview'
  if (path.includes('pass')) return 'pass'
  // The console and the volunteer desk live in the database, not the bundle.
  // When this browser has already asked for them, route before the first paint.
  const consoleHere = cachedAdminConsolePath()
  if (consoleHere && path === consoleHere.toLowerCase()) return 'console'
  const volunteerHere = cachedVolunteerPath()
  if (volunteerHere && path === volunteerHere.toLowerCase()) return 'volunteerverify'
  if (path === WINNERS_PATH) return 'winners'
  if (path === RESULTS_ENTRY_PATH) return 'resultsentry'
  if (path === RESULTS_CARDS_PATH) return 'resultscards'
  if (RESULTS_PUBLIC && path === RESULTS_PUBLIC_PATH) return 'resultspublic'
  return '404'
}

// The home hackathon band: the hackathon in its own strip, with the glitch on
// its title and the price kept encrypted.
function HomeHackStrip({ onEnter, onBrief }) {
  return (
            <GlitchZone className="home-hack-strip" id="hackathon">
        <div className="home-hack-strip-main">
          <span className="home-hack-kicker">YUKTI ’27 · Hackathon</span>
          <GlitchText as="strong" className="home-hack-title" text="HACKATHON" />
          <span className="home-hack-sub">
            AI for Business Reinvention · teams of 2&ndash;3 · open to engineering students
          </span>
        </div>
        <div className="home-hack-strip-side">
          <div className="home-hack-prize">
            <span>Prize pool</span>
            <strong>&#8377;50,000</strong>
          </div>
          <div className="home-hack-actions">
            <button type="button" className="btn" onClick={onEnter}>
              Enter the Hackathon
            </button>
            <button type="button" className="home-hack-link" onClick={onBrief}>
              Read the brief &rarr;
            </button>
          </div>
        </div>
      </GlitchZone>
  )
}

export default function App() {
  // The edition the site is pointing at: number, dates, theme, prize, copy.
  const edition = useEdition()
  // The hackathon is not a management event, so it is counted in the total and
  // in neither of the two lists. Nothing adds it to the management count.
  const counts = {
    man: EVENTS.filter((e) => e.type === 'man' && !e.archived && e.id !== 'hackathon-nexus').length,
    cul: EVENTS.filter((e) => e.type === 'cul' && !e.archived).length,
    hack: EVENTS.filter((e) => e.id === 'hackathon-nexus' && !e.archived).length,
  }
  counts.total = counts.man + counts.cul + counts.hack
  const canvasRef = useRef(null)
  const [currentPage, setCurrentPage] = useState(pageFromLocation) // 'home' | 'management' | 'cultural' | 'portal' | 'sponsors' | '404'
  // The hidden routes are resolved from the database after mount; the 404 page
  // waits for that answer so a console deep link never flashes it.
  const [pathsChecked, setPathsChecked] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [modalData, setModalData] = useState(null)
  const [hideGlobalFooter, setHideGlobalFooter] = useState(false)
  const [heroUnlocked, setHeroUnlocked] = useState(false)
  const [userSession, setUserSession] = useState(() => {
    try {
      const raw = localStorage.getItem('yukti_user_session')
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  })
  const [notifications, setNotifications] = useState([])
  const [notifOpen, setNotifOpen] = useState(false)
  // The badge counts what this device has not opened yet, not every published
  // notice: a signed-out visitor should not see "5" as if five things happened
  // to them. Opening the bell clears it.
  const [seenBell, setSeenBell] = useState(() => {
    try {
      const raw = localStorage.getItem('yk27.bell.seen')
      return raw ? JSON.parse(raw) : []
    } catch {
      return []
    }
  })
  const unseenCount = notifications.filter((n) => !seenBell.includes(n.id)).length

  // Development only: ?scroll=hackathon brings a section into frame, so the
  // clean state can be captured without the effect being forced open.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    const where = new URLSearchParams(window.location.search).get('scroll')
    if (!where) return
    document.documentElement.style.scrollBehavior = 'auto'
    // The 3D hero canvas repaints over a scrolled page in a headless capture, so
    // it is taken out of the frame for the shot. Capture only.
    document.querySelectorAll('canvas.hero-canvas').forEach((el) => {
      el.style.display = 'none'
    })
    // A headless capture of this page does not repaint over a scroll, so the
    // sections above the target are taken out of the layout instead and the
    // target lands at the top of the frame. Capture only.
    const bring = () => {
      const target = document.getElementById(where)
      if (!target) return
      let node = target
      while (node && node.parentElement && node.parentElement !== document.body) {
        let sibling = node.previousElementSibling
        while (sibling) {
          sibling.style.display = 'none'
          sibling = sibling.previousElementSibling
        }
        node = node.parentElement
      }
      window.scrollTo(0, 0)
    }
    ;[300, 900, 1600, 2400, 3200].forEach((ms) => setTimeout(bring, ms))
  }, [])

  // Development only: ?bell=1 opens the bell so the panel can be captured.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    if (new URLSearchParams(window.location.search).get('bell') !== '1') return
    setNotifOpen(true)
  }, [])
  const [quickJoinEvent, setQuickJoinEvent] = useState('')

  useEffect(() => {
    loadNotifications().then((data) => {
      if (Array.isArray(data)) setNotifications(data)
    })
  }, [])

  // Sync clean browser URL without full reload (preserves SEO navigation & direct sharing)
  // Registration lives inside the homepage now. /register and every
  // Register button scroll to the #register section instead of loading a
  // separate gateway page.
  // The page above the section keeps growing while the hero art and the event
  // cards load, so the landing scroll is retried until the section settles
  // under the fixed header.
  const scrollToRegistration = (attempt = 0) => {
    const el = document.getElementById('register')
    if (!el) {
      if (attempt < 8) setTimeout(() => scrollToRegistration(attempt + 1), 200)
      return
    }
    const offset = 84
    const distance = el.getBoundingClientRect().top - offset
    if (Math.abs(distance) > 40) {
      window.scrollTo({
        top: el.getBoundingClientRect().top + window.scrollY - offset,
        behavior: attempt === 0 ? 'smooth' : 'auto',
      })
    }
    if (attempt < 6) setTimeout(() => scrollToRegistration(attempt + 1), 350)
  }

  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.toLowerCase()
      if (path.replace(/\/+$/, '') === AI_CHAT_PATH) setCurrentPage('aichat')
      else if (path === '/' || path === '') setCurrentPage('home')
      else if (path.includes('management')) setCurrentPage('management')
      else if (path.includes('cultural')) setCurrentPage('cultural')
      else if (path.includes('register') || path.includes('portal') || path.includes('login')) {
        // /register is the delegate's own page. Nothing about a delegate shows
        // anywhere else on the site.
        setCurrentPage(REGISTRATION_OPEN ? 'portal' : 'home')
      }
      else if (path.replace(/\/+$/, '') === '/sponsorship') setCurrentPage('sponsorship')
      else if (path.replace(/\/+$/, '') === '/sponsors-2027') setCurrentPage('sponsors2027')
      else if (path.replace(/\/+$/, '') === WINNERS_PATH) setCurrentPage('winners')
      else if (path.replace(/\/+$/, '') === RESULTS_ENTRY_PATH) setCurrentPage('resultsentry')
      else if (path.replace(/\/+$/, '') === RESULTS_CARDS_PATH) setCurrentPage('resultscards')
      else if (RESULTS_PUBLIC && path.replace(/\/+$/, '') === RESULTS_PUBLIC_PATH) setCurrentPage('resultspublic')
      else if (path.includes('sponsors')) setCurrentPage('sponsors')
      else if (path.startsWith('/p/')) setCurrentPage('passview')
      else if (path.includes('pass')) setCurrentPage('pass')
      else setCurrentPage('404')
    }

    // Initial check from URL
    handlePopState()
    // A shared link can carry a #target; land on it once the page has mounted.
    if (window.location.hash) scrollToHash(window.location.hash.slice(1))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Event edits live in the database, not in the bundle: fold them in on load
  // so a change the events team made a minute ago is already on the page.
  const [, setEventTick] = useState(0)
  useEffect(() => {
    let cancelled = false
    loadEvents()
      .then(() => loadSponsors())
      .then(() => loadEventOverrides())
      .then(() => {
        if (!cancelled) setEventTick((n) => n + 1)
      })
    return () => { cancelled = true }
  }, [])

  // The console and volunteer paths are not in the bundle: ask the database for
  // them once, then route if this load is one of them. These two are the real
  // desks, not the old prototype routes, which stay out.
  useEffect(() => {
    let cancelled = false
    const here = window.location.pathname.toLowerCase().replace(/\/+$/, '') || '/'
    Promise.allSettled([loadAdminConsolePath(), loadVolunteerPath()]).then(([consoleResult, volunteerResult]) => {
      if (cancelled) return
      const consolePath = consoleResult.status === 'fulfilled' ? consoleResult.value : null
      const volunteerPath = volunteerResult.status === 'fulfilled' ? volunteerResult.value : null
      // Until both answers are in, a deep link to the console or the desk must
      // not paint the 404 page first: it flashed for seconds and read as broken.
      if (consolePath && here === consolePath) setCurrentPage('console')
      else if (volunteerPath && here === volunteerPath) setCurrentPage('volunteerverify')
      setPathsChecked(true)
    })
    return () => { cancelled = true }
  }, [])

  const navigateTo = (pageId) => {
    // Every route into registration goes through here. While the flag is off
    // the click is inert: no page change, no URL change, no scroll.
    if (pageId === 'portal' && !REGISTRATION_OPEN) return
    setCurrentPage(pageId)
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })

    const pathMap = {
      home: '/',
      management: '/events/management',
      cultural: '/events/cultural',
      portal: '/register',
      sponsorship: '/sponsorship',
      sponsors: '/sponsors',
      sponsors2027: '/sponsors-2027',
      pass: '/pass'
    }
    const targetPath = pathMap[pageId] || '/'
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ pageId }, '', targetPath)
    }
  }

  // The home hackathon band books the hackathon itself: the portal opens with
  // that one arena already ticked.
  const enterHackathon = () => {
    try { localStorage.setItem('yukti_preselected_event', 'hackathon-nexus') } catch { /* private mode */ }
    navigateTo('portal')
  }

  const openHackathonBrief = () => {
    navigateTo('management')
    scrollToHash('hackathon')
  }

  // A notification row with links in public/notifications.json opens the page it
  // is about; the panel closes first, exactly as the bell closes it.
  const openNotification = (href) => {
    // One row opens the assistant itself rather than a page.
    if (href === 'assistant') {
      setNotifOpen(false)
      window.dispatchEvent(new Event('yukti:open-assistant'))
      return
    }
    const target = splitNotificationLink(href)
    setNotifOpen(false)
    if (!target) return
    navigateTo(target.pageId)
    scrollToHash(target.hash)
  }

  // ── Scroll progress bar ────────────────────────────────────
  useEffect(() => {
    const handleScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight
      const progressBar = document.getElementById('progress-bar')
      if (progressBar) {
        const y = window.scrollY
        progressBar.style.width = (max > 0 ? (y / max * 100) : 0) + '%'
      }
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  // ── Three.js Persistent 3D Background Engine ────────────────
  // Phones get no 3D engine at all, so neither the models nor the three.js
  // chunk are ever downloaded there. On desktop the engine is imported after
  // the page has painted, so it sits off the critical path and out of the
  // entry bundle entirely.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    // The gate follows the layout, not the device: whenever the wide hero is
    // what renders, the robot loads and animates, even on a phone browsing in
    // desktop mode. Only the stacked phone layout, which is the card on its
    // own, skips the engine and the model.
    if (window.innerWidth <= 820) return undefined

    let cancelled = false
    let dispose = null

    const start = () => {
      if (cancelled) return
      Promise.all([
        import('three'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
      ])
        .then(([THREE, gltf]) => {
          if (cancelled) return
          dispose = initThreeScene({ THREE, GLTFLoader: gltf.GLTFLoader, canvas })
        })
        .catch((err) => console.warn('3D engine not loaded:', err))
    }

    // After the hero has painted: idle time if the browser offers it.
    const kick = () => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(start, { timeout: 2500 })
      } else {
        setTimeout(start, 800)
      }
    }
    if (document.readyState === 'complete') kick()
    else window.addEventListener('load', kick, { once: true })

    return () => {
      cancelled = true
      window.removeEventListener('load', kick)
      if (dispose) dispose()
    }
  }, [])

  // ── Hero fit (desktop) ─────────────────────────────────────
  // The vh-based rules in the stylesheet compact the hero card, but a laptop
  // viewport can still be short enough that the card would run past the fold.
  // This measures the card against the space the hero actually leaves and
  // scales the card down only when it would otherwise be cut off.
  useEffect(() => {
    const fitHero = () => {
      const hero = document.querySelector('.hero')
      const copy = document.querySelector('.hero-copy')
      if (!copy) return
      copy.style.zoom = ''
      if (!hero || window.innerWidth <= 820) return
      const cs = getComputedStyle(hero)
      const avail = hero.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
      const natural = copy.offsetHeight
      if (!avail || !natural) return
      if (natural > avail) copy.style.zoom = String(Math.max(0.62, Math.round((avail / natural) * 1000) / 1000))
    }
    fitHero()
    const settle = setTimeout(fitHero, 500)
    window.addEventListener('resize', fitHero)
    return () => {
      clearTimeout(settle)
      window.removeEventListener('resize', fitHero)
    }
  }, [currentPage])

  return (
    <>
      <PageGlitch />
      <div className="progress" id="progress-bar"></div>

      {/* ── Persistent 3D Viewport (Hidden on pass page to prevent any visual obstruction) ── */}
      {/* The Christmas atmosphere: snow and the odd sleigh, both behind the
          page content. Never on the hidden rooms or the console. */}
      {CHRISTMAS_EDITION && !['pass', 'passview', 'aichat', 'stage', 'console', 'volunteerverify', 'sponsorship'].includes(currentPage) && (
        <ChristmasSnow />
      )}

      {currentPage !== 'pass' && currentPage !== 'aichat' && (
        <div id="webgl-container">
          <canvas ref={canvasRef} className="hero-canvas" aria-label="3D Strategic Universe Canvas" />
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────── */}
      <header className="topbar">
        <a className="brand" href="/" onClick={(e) => { e.preventDefault(); navigateTo('home') }}>
          <img
            src="/yukti-logo-128.webp"
            alt="YUKTI ’27 Logo"
            className="brand-logo-img"
            width="42"
            height="42"
            fetchpriority="high"
          />
          <div className="brand-text-block">
            <span className="brand-text">YUKTI <span className="gold">’27</span></span>
            <span className="brand-theme-sub">INTANGIBLES</span>
          </div>
        </a>

        {/* Desktop Nav */}
        <nav className={`nav ${menuOpen ? 'open' : ''}`}>
          <a
            href="/"
            className={currentPage === 'home' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('home') }}
          >
            Home
          </a>
          <a
            href="/events/management"
            className={currentPage === 'management' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('management') }}
          >
            Management Events
          </a>
          <a
            href="/events/cultural"
            className={currentPage === 'cultural' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('cultural') }}
          >
            Cultural Events
          </a>
          <a
            href="/sponsorship"
            className={currentPage === 'sponsorship' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('sponsorship') }}
          >
            Sponsors
          </a>
          {/*
          <a
            href="#sponsors"
            className={currentPage === 'sponsors' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('sponsors') }}
          >
            YUKTI ’26 Sponsors
          </a>
          */}

          {/* Mobile-only menu CTA */}
          {menuOpen && (
            <button
              className="btn"
              style={{ marginTop: '14px', width: '100%' }}
              onClick={() => navigateTo('portal')}
            >
              {userSession ? 'My docket' : 'Login'}
            </button>
          )}
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
          {/* Notification Bell */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => {
                const next = !notifOpen
                setNotifOpen(next)
                if (next && notifications.length) {
                  const ids = notifications.map((n) => n.id)
                  setSeenBell(ids)
                  try {
                    localStorage.setItem('yk27.bell.seen', JSON.stringify(ids))
                  } catch {
                    /* private mode: the badge comes back next visit */
                  }
                }
              }}
              aria-label="Notifications"
              style={{
                position: 'relative',
                background: 'rgba(31,14,44,0.85)',
                border: '1px solid rgba(197,155,60,0.4)',
                borderRadius: '10px',
                padding: '8px 10px',
                color: '#F5D77F',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {userSession && unseenCount > 0 && (
                <span
                  style={{
                    position: 'absolute',
                    top: '-6px',
                    right: '-6px',
                    background: '#ef4444',
                    color: '#ffffff',
                    fontSize: '0.65rem',
                    fontWeight: 800,
                    minWidth: '18px',
                    height: '18px',
                    borderRadius: '999px',
                    display: 'grid',
                    placeItems: 'center',
                    padding: '0 4px',
                    border: '1.5px solid #0b0514'
                  }}
                >
                  {unseenCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div
                className="notif-panel"
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 10px)',
                  right: 0,
                  width: 'min(320px, 85vw)',
                  background: '#14091d',
                  border: '1px solid rgba(197,155,60,0.45)',
                  borderRadius: '14px',
                  padding: '14px',
                  boxShadow: '0 20px 50px rgba(0,0,0,0.9)',
                  zIndex: 200
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', borderBottom: '1px solid rgba(197,155,60,0.2)', paddingBottom: '8px' }}>
                  <span className="mono gold" style={{ fontSize: '0.7rem' }}>Notifications ({notifications.length})</span>
                  <button type="button" onClick={() => setNotifOpen(false)} style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '1rem' }}>×</button>
                </div>
                {notifications.length === 0 ? (
                  <p style={{ color: '#94a3b8', fontSize: '0.8rem', margin: 0 }}>No new notifications.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: 'min(360px, calc(100vh - 140px))', overflowY: 'auto', paddingRight: '10px', scrollbarGutter: 'stable' }}>
                    {notifications.map((n) => {
                      // One row is a deliberate announcement: its own card, plain words,
                      // and a link that keeps scrambling. Everything else is a normal row.
                      const announcement = isAnnouncementNotification(n)
                      const plain = isPlainNotification(n) || announcement
                      // The hackathon's own notification row glitches whole - title, body,
                      // date line and link - the way the section does, and keeps going while
                      // the bell is open, with only a second of clean text between bursts.
                      const glitchWhole = !plain && /hackathon/i.test(String(n.title || ''))
                      const Row = glitchWhole ? GlitchZone : 'div'
                      return (
                      <Row
                        key={n.id}
                        cycle={glitchWhole ? { burst: 1600, clean: 1000 } : undefined}
                        className={glitchWhole ? 'notif-glitch-row' : undefined}
                        onClick={primaryLink(n) ? () => openNotification(primaryLink(n)) : undefined}
                        onKeyDown={primaryLink(n) ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNotification(primaryLink(n)) } } : undefined}
                        role={primaryLink(n) ? 'link' : undefined}
                        tabIndex={primaryLink(n) ? 0 : undefined}
                        style={{
                          padding: '8px 10px',
                          borderRadius: '8px',
                          background: announcement ? 'rgba(245,215,127,0.08)' : 'rgba(255,255,255,0.04)',
                          border: announcement ? '1px solid rgba(245,215,127,0.5)' : '1px solid rgba(197,155,60,0.15)',
                          borderLeft: announcement ? '3px solid #F5D77F' : undefined,
                          cursor: primaryLink(n) ? 'pointer' : 'default'
                        }}
                      >
                        {announcement && (
                          <span
                            className="mono"
                            style={{ display: 'block', color: '#F5D77F', fontSize: '0.58rem', letterSpacing: '0.2em', marginBottom: '5px' }}
                          >
                            ANNOUNCEMENT
                          </span>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', marginBottom: '3px' }}>
                          <strong style={{ color: '#F5D77F', fontSize: announcement ? '0.84rem' : '0.8rem' }}>
                            {plain || glitchWhole ? n.title : <Glitchify text={n.title} />}
                          </strong>
                          <span style={{ color: '#94a3b8', fontSize: '0.68rem', whiteSpace: 'nowrap', flexShrink: 0, textAlign: 'right', minWidth: '62px', lineHeight: 1.6 }}>{n.time}</span>
                        </div>
                        <p style={{ color: announcement ? '#e7dfd0' : '#cbd5e1', fontSize: '0.76rem', margin: 0, lineHeight: 1.4 }}>
                          {plain || glitchWhole ? n.message : <Glitchify text={n.message} />}
                        </p>
                        {Array.isArray(n.links) && n.links.length > 0 && (
                          <span style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', marginTop: '5px' }}>
                            {n.links.map((l) => (
                              <span
                                key={l.href}
                                role="link"
                                tabIndex={0}
                                onClick={(e) => { e.stopPropagation(); openNotification(l.href) }}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openNotification(l.href) } }}
                                style={{ color: '#F5D77F', fontSize: '0.7rem', fontWeight: 700 }}
                              >
                                {announcement ? <GlitchLink text={l.label} /> : `${l.label} \u2192`}
                              </span>
                            ))}
                          </span>
                        )}
                      </Row>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <button className="btn topbar-cta-btn" onClick={() => navigateTo('portal')}>
            {userSession ? 'My docket' : 'Login'}
          </button>

          {/* Mobile Burger Button */}
          <button
            className={`menu ${menuOpen ? 'open' : ''}`}
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label="Toggle navigation menu"
          >
            <span></span>
            <span></span>
            <span></span>
          </button>
        </div>
      </header>

      {/* ── SEPARATE PAGE ROUTING ───────────────────────────────── */}
      {/* The routed area always holds at least one viewport, so the footer below
          it is already past the fold while a page's content settles. It used to
          sit in the first screen and jump down when the page arrived, which was
          the layout shift measured on the subpages. */}
      <div className="route-stage" style={{ minHeight: '100vh' }}>
      <Suspense fallback={<div style={{ minHeight: '100vh' }} aria-hidden="true" />}>
      {currentPage === 'home' && (
        <SEOHead
          image={edition.og_image_url || undefined}
          title="YUKTI ’27 — National Management Fest | TSM Madurai"
          description={`YUKTI is the ${edition.number}th national management and cultural fest at TSM Madurai, ${datesLong(edition)}: ${counts.man} management events, ${counts.cul} cultural events, ${counts.total} arenas in all.`}
          path="/"
        />
      )}

      {currentPage === 'management' && (
        <>
          <SEOHead
            image={edition.og_image_url || undefined}
            title="Management Events & National Arenas | YUKTI ’27 · TSM"
            description={`The ${counts.man} management events of YUKTI at TSM Madurai: arenas from Fintorum to Founder Sandbox, each with its format, fee and prize.`}
            path="/events/management"
          />
          <ManagementEventsPage
            onSelectEvent={(ev) => setModalData(ev)}
            onBackToHome={() => navigateTo('home')}
            onOpenRegister={() => navigateTo('portal')}
          />
        </>
      )}

      {currentPage === 'cultural' && (
        <>
          <SEOHead
            image={edition.og_image_url || undefined}
            title="Cultural Confluence & Spectacles | YUKTI ’27 · TSM"
            description="Experience uninhibited artistry, battle of the bands, choreography, and solo performances at YUKTI '27 Cultural Confluence, TSM Madurai."
            path="/events/cultural"
          />
          <CulturalEventsPage
            onSelectEvent={(ev) => setModalData(ev)}
            onBackToHome={() => navigateTo('home')}
            onOpenRegister={() => navigateTo('portal')}
          />
        </>
      )}

      {currentPage === 'pass' && (
        <PassLookupPage onBackToHome={() => navigateTo('home')} />
      )}

      {currentPage === 'passview' && <PassViewPage />}

      {currentPage === 'portal' && (
        <SEOHead
          image={edition.og_image_url || undefined}
          title="Delegate Registration | YUKTI ’27 · TSM Madurai"
          description={`Register for YUKTI at TSM Madurai: ${counts.man} management events, ${counts.cul} cultural events, ${counts.total} arenas in all. Pick your events, one docket, one fee.`}
          path="/register"
        />
      )}

      {currentPage === 'portal' && (
        <DelegateLoginPage onReceiptModalToggle={setHideGlobalFooter} onSessionChange={setUserSession} />
      )}

      {currentPage === 'console' && <AdminConsolePage />}
      {currentPage === 'aichat' && <AiChatPage />}
      {currentPage === 'volunteerverify' && <VolunteerVerifyPage />}

      {currentPage === 'sponsorship' && (
        <>
          <SEOHead
            title="Sponsors of YUKTI ’27 | TSM Madurai · 28–30 January 2027"
            description="The sponsors of YUKTI ’27, the 29th summit at Thiagarajar School of Management, Madurai, and the sponsorship brochure."
            path="/sponsorship"
          />
          <SponsorshipPage onBackToHome={() => navigateTo('home')} />
        </>
      )}
      {currentPage === 'sponsors' && (
        <>
          <SEOHead
            image={edition.og_image_url || undefined}
            title="Sponsors & Corporate Partners | YUKTI ’27 · TSM"
            description="Corporate partners, sponsors, and supporters of YUKTI at Thiagarajar School of Management (TSM), Madurai."
            path="/sponsors"
          />
          <Yukti26SponsorsPage
            onBackToHome={() => navigateTo('home')}
            onOpenRegister={() => navigateTo('portal')}
          />
        </>
      )}
      {currentPage === 'sponsors2027' && (
        <>
          <SEOHead
            title="This year's partners | YUKTI"
            description="The partners signing with YUKTI this season."
            path="/sponsors-2027"
            noindex
          />
          <SponsorsThisYearPage onBackToHome={() => navigateTo('home')} />
        </>
      )}

      {currentPage === 'winners' && (
        <>
          <SEOHead
            title="Results & schedule | YUKTI"
            description="Winners and runners-up, with each event's timing and venue."
            path={WINNERS_PATH}
            noindex
            nofollow
          />
          <WinnersPage onBackToHome={() => navigateTo('home')} />
        </>
      )}

      {currentPage === 'resultsentry' && (
        <>
          <SEOHead
            title="Results desk | YUKTI"
            description="Post a result."
            path={RESULTS_ENTRY_PATH}
            noindex
            nofollow
          />
          <ResultsGate>
            <ResultsEntryPage />
          </ResultsGate>
        </>
      )}

      {currentPage === 'resultscards' && (
        <>
          <SEOHead
            title="Results | YUKTI"
            description="Winners and runners-up for every arena, with each event's timing and venue."
            path={RESULTS_CARDS_PATH}
            noindex
            nofollow
          />
          <ResultsGate>
            <ResultsCardsPage />
          </ResultsGate>
        </>
      )}

      {currentPage === 'resultspublic' && (
        <>
          <SEOHead
            title="Results | YUKTI"
            description="Winners and runners-up for every arena, with each event's timing and venue."
            path={RESULTS_PUBLIC_PATH}
          />
          <ResultsCardsPage />
        </>
      )}

      {/* A deep link the bundle does not know yet is the console or the desk
          until the database says otherwise. Show a neutral waiting panel, not
          the home page, while that answer is in flight. */}
      {currentPage === '404' && !pathsChecked && (
        <div className="desk-loading" role="status" aria-live="polite">
          <span className="desk-loading-mark">YUKTI ’27</span>
          <p className="desk-loading-line">
            {/^\/yk27-/.test(window.location.pathname.toLowerCase())
              ? 'Loading the desk'
              : 'Checking this address'}
            <span className="desk-loading-dots" aria-hidden="true">…</span>
          </p>
        </div>
      )}

      {/* ── 404 UNIVERSAL NOT FOUND PAGE ── */}
      {currentPage === '404' && pathsChecked && (
        <div style={{
          minHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '120px 24px 60px',
          textAlign: 'center',
          position: 'relative',
          zIndex: 20
        }}>
          <div style={{
            background: 'rgba(31, 14, 44, 0.85)',
            border: '1.5px solid rgba(197, 155, 60, 0.4)',
            borderRadius: '24px',
            padding: '48px 32px',
            maxWidth: '560px',
            width: '100%',
            boxShadow: '0 20px 60px rgba(0,0,0,0.85)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)'
          }}>
            <div className="mono gold" style={{ fontSize: '0.85rem', letterSpacing: '0.18em', marginBottom: '8px' }}>
              ERROR 404 · PAGE NOT FOUND
            </div>
            <h1 style={{
              fontSize: '4.5rem',
              fontFamily: "'Space Grotesk', sans-serif",
              color: '#FFF2A6',
              margin: '8px 0',
              lineHeight: 1
            }}>
              404
            </h1>
            <p style={{ color: '#cbd5e1', fontSize: '0.96rem', lineHeight: 1.6, margin: '16px 0 28px' }}>
              The summit docket or route you are searching for is unavailable or restricted. Navigate back to the official confluence to explore the management arenas and cultural spectacles.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                className="btn"
                onClick={() => navigateTo('home')}
              >
                Return to Confluence Home
              </button>
              <button
                className="btn ghost"
                onClick={() => navigateTo('portal')}
              >
                Registration Portal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── HOMEPAGE: Dedicated Hero Banner, Prizes worth ₹3,50,000 & Infinite Marquee ── */}
      {currentPage === 'home' && (
        <main>
          {/* ═══ SCENE 01: HERO BANNER ═══ */}
          <section className="hero" id="home">
            <div className="hero-copy">
              <div className="eyebrow mono">
                Thiagarajar School of Management (TSM) · Madurai
              </div>

              <div className="hero-titles-wrap">
                <RobotHandWriter />
                <div className="hero-theme-clean-subtitle">
                  <div className="theme-super-title">{edition.theme}</div>
                  <div className="theme-tagline-text mono">{edition.tagline}</div>
                </div>
              </div>

              <div className="theme-headline-badge mono">
                {editionBadge(edition)}
              </div>

              <div className="hero-prize" role="note" aria-label={`Total prize pool: ${rupees(edition.prize_pool)}`}>
                <div className="hero-prize-label mono">Total prize pool</div>
                <div className="hero-prize-figure"><span className="hero-prize-currency">₹</span>{rupees(edition.prize_pool).slice(1)}</div>
                <div className="hero-prize-foot mono">Across {counts.total} arenas · {counts.man} management · {counts.cul} cultural</div>
              </div>

              <p className="hero-sub">{edition.hero_sub}</p>

              {/* Primary Call-to-Action Buttons */}
              <div className="hero-actions">
                <button className="btn" onClick={() => navigateTo('portal')}>
                  {edition.cta_primary}
                </button>
                <button className="btn ghost" onClick={() => navigateTo('management')}>
                  Management Events (11)
                </button>
                <button className="btn ghost" onClick={() => navigateTo('cultural')}>
                  Cultural Tracks (10)
                </button>
              </div>

              <div className="hero-meta">
                <div><span className="mono">Theme</span><strong>{edition.theme}</strong></div>
                <div><span className="mono">Dates</span><strong>{datesLong(edition)}</strong></div>
                <div><span className="mono">Campus</span><strong>TSM · Madurai</strong></div>
              </div>

            </div>

            <div className="scroll-cue"><span></span>Scroll to explore the summit</div>
            <div className="side-note">INNOVATION · CULTURE · LEADERSHIP</div>
          </section>

          {/* ═══ LOGGED-IN PARTICIPANT EVENT REGISTRATION CARD ═══ */}
          {userSession && (
            <section className="section" style={{ paddingTop: '20px', paddingBottom: '20px' }}>
              <div className="about-frosted-container" style={{ maxWidth: '920px', margin: '0 auto', padding: '28px 32px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                  <div>
                    <span className="mono gold">WELCOME, {userSession.fullName || userSession.email}</span>
                    <h2 style={{ margin: '4px 0 0', fontSize: '1.5rem' }}>Quick Event Registration</h2>
                  </div>
                  <button
                    className="btn ghost"
                    style={{ padding: '6px 14px', fontSize: '0.75rem' }}
                    onClick={() => {
                      localStorage.removeItem('yukti_user_session')
                      setUserSession(null)
                    }}
                  >
                    Sign Out
                  </button>
                </div>
                <p style={{ color: '#cbd5e1', fontSize: '0.88rem', marginBottom: '18px' }}>
                  Select any Management, Cultural, or Hackathon arena below to join and add it to your Digital Pass.
                </p>
                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    className="portal-input"
                    style={{ flex: 1, minWidth: '240px', background: '#14091d', color: '#fff' }}
                    value={quickJoinEvent}
                    onChange={(e) => setQuickJoinEvent(e.target.value)}
                  >
                    <option value="">-- Select an Event to Join --</option>
                    {[...MANAGEMENT_EVENTS, ...CULTURAL_EVENTS].map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title} ({ev.domain || ev.category}) · {ev.teamSize}
                      </option>
                    ))}
                  </select>
                  <button
                    className="btn"
                    onClick={() => {
                      if (!REGISTRATION_OPEN) return
                      if (!quickJoinEvent) {
                        navigateTo('portal')
                        return
                      }
                      localStorage.setItem('yukti_preselected_event', quickJoinEvent)
                      navigateTo('portal')
                    }}
                  >
                    Join Selected Event →
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* ═══ NEW: ABOUT YUKTI '27 SECTION ═══ */}
          <section className="section about-yukti-section" id="about">
            <div className="about-frosted-container">
              <div className="about-split-grid">
                <div className="about-copy-col">
                  <span className="mono gold">The Essence & Philosophy</span>
                  <h2 className="about-title" style={{ marginBottom: '32px' }}>ABOUT YUKTI ’27</h2>
                  <blockquote className="about-quote">
                    "{SITE_CONFIG.aboutQuote}"
                  </blockquote>
                  <p className="about-description">
                    For more than two decades, YUKTI has stood as South India's hallmark national summit where ambitious business scholars, startup innovators, and elite creative performers unite. Conceived and hosted by <strong>Thiagarajar School of Management (TSM)</strong>, Madurai, YUKTI ’27 explores the thematic crucible of <strong>INTANGIBLES — Infinite Possibilities</strong>. We examine the critical inflection point where data intelligence intersects human intuition, testing how future executives harness unseen value, reputational capital, and adaptive resilience in high-stakes corporate environments.
                  </p>
                  <p className="about-description" style={{ marginTop: '12px' }}>
                    Participants immerse themselves across 22 arenas spanning quantitative corporate problem-solving, a 12-hour AI Hackathon, and vibrant stage spectacles. Whether negotiating cross-border equity mergers, restructuring distressed supply chains under real-time simulated market shocks, or commanding the national proscenium stage, YUKTI ’27 delivers unparalleled collegiate excellence, verified academic certification, and high-visibility corporate recruitment networking.
                  </p>
                  <div className="about-pillars-row">
                    <div className="pillar-item">
                      <span className="pillar-icon">✦</span>
                      <div className="pillar-text-group">
                        <strong className="pillar-heading">INNOVATION</strong>
                        <p className="pillar-desc">Algorithmic Strategy & Boardroom Trials</p>
                      </div>
                    </div>
                    <div className="pillar-item">
                      <span className="pillar-icon">◈</span>
                      <div className="pillar-text-group">
                        <strong className="pillar-heading">CULTURE</strong>
                        <p className="pillar-desc">Uninhibited Artistry & Musical Mastery</p>
                      </div>
                    </div>
                    <div className="pillar-item">
                      <span className="pillar-icon">❖</span>
                      <div className="pillar-text-group">
                        <strong className="pillar-heading">LEADERSHIP</strong>
                        <p className="pillar-desc">Executive Composure Under Extreme Flux</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="about-crest-showcase">
                  <div className="tsm-crest-frame">
                    <img
                      src="/tsm-logo.webp"
                      alt="TSM Madurai Crest"
                      className="about-tsm-crest-img"
                      loading="lazy"
                      width="160"
                      height="160"
                    />
                    <div className="crest-halo" />
                  </div>
                  <div className="tsm-legacy-badge">
                    <strong>THIAGARAJAR SCHOOL OF MANAGEMENT</strong>
                    <span>Madurai, Tamil Nadu · Founded 1962</span>
                    <small className="mono gold">NAAC A+ & NBA ACCREDITED B-SCHOOL</small>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* ═══ SPONSORSHIP CONTINUOUS MARQUEE (Restored on Homepage) ═══ */}
          <section className="sponsors-marquee-section" id="sponsors">
            <div className="marquee-section-head">
              <span className="mono gold sponsor-year-badge">
                <img src="/yukti26-logo.webp" alt="YUKTI ’26" className="sponsor-year-badge-mark" loading="lazy" />
                Last year's sponsors
              </span>
              <h2>Proudly Supported by Industry Titans</h2>
            </div>

            <div className="sponsors-marquee-track-wrap">
              <div className="sponsors-marquee-track single-line-loop">
                {[...SPONSORS_DATA, ...SPONSORS_DATA].map((sp, idx) => (
                  <div key={idx} className="marquee-sponsor-tile">
                    <div className="tile-ambient-glow" style={{ background: sp.bg }} />
                    <div className="marquee-tile-content">
                      <div className="marquee-tile-logo-frame">
                        <img
                          src={sp.logoImg}
                          alt={sp.name}
                          className="marquee-sponsor-img"
                          loading="lazy"
                          decoding="async"
                        />
                      </div>
                      <div className="marquee-tile-info">
                        <span className="marquee-sp-name">{sp.name}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* ═══ SUMMIT OVERVIEW & QUICK PORTALS ═══ */}
          <section className="section section-dark">
            <div className="section-head reveal in">
              <div>
                <div className="mono">The Two Confluences</div>
                <h2>
                  Command or <span className="gold">Spectacle.</span>
                </h2>
              </div>
              <p className="section-intro">
                Choose your battleground. YUKTI ’27 separates its rigorous management arenas from its electrifying cultural spectacles into two dedicated confluences.
              </p>
            </div>

            <div className="home-dual-cards-grid">
              <div className="home-arena-portal-card" onClick={() => navigateTo('management')}>
                <div className="portal-card-top">
                  <span className="mono gold">TRACK DOMAIN 01</span>
                  <h3>Management Arenas</h3>
                  <p>Eleven arenas testing operational stress, quant valuation, brand resurgence, human systems and best-manager leadership.</p>
                </div>
                <div className="portal-card-foot">
                  <span>Explore 11 Management Events</span>
                </div>
              </div>

              <div className="home-arena-portal-card" onClick={() => navigateTo('cultural')}>
                <div className="portal-card-top">
                  <span className="mono gold">TRACK DOMAIN 02</span>
                  <h3>Cultural Confluence</h3>
                  <p>Ten cultural tracks spanning runway haute couture, battle of the bands, photojournalism, thematic dance and street drama.</p>
                </div>
                <div className="portal-card-foot">
                  <span>Explore 10 Cultural Tracks</span>
                </div>
              </div>
            </div>

            {/* The hackathon gets its own band rather than a third card: it is
                not one of the management arenas and never reads as one. */}
            <HomeHackStrip onEnter={enterHackathon} onBrief={openHackathonBrief} />
          </section>


          {/* ═══ NEW: WHY ATTEND SECTION ═══ */}
          <section className="section why-attend-section">
            <div className="section-head reveal in">
              <div>
                <div className="mono gold">The Collegiate Crucible</div>
                <h2>WHY ATTEND <span className="gold">YUKTI ’27?</span></h2>
              </div>
              <p className="section-intro">
                More than a competition — a crucible of national leadership, venture stress-testing, and stage mastery designed to accelerate your corporate and creative trajectory.
              </p>
            </div>

            <div className="why-attend-grid">
              <div className="why-card">
                <div className="why-icon-badge">✦</div>
                <h3>Pan-India Networking</h3>
                <p>Congregate alongside 1,800+ top-tier delegates and university delegations spanning 60+ premiere Indian B-schools and universities.</p>
                <span className="mono gold why-stat">60+ Premier Institutions</span>
              </div>

              <div className="why-card">
                <div className="why-icon-badge">◈</div>
                <h3>Innovation & Strategy</h3>
                <p>Test your strategic decision-making against unscripted boardroom crisis simulations, valuation sprints, and algorithmic cases.</p>
                <span className="mono gold why-stat">Real-World Case Juries</span>
              </div>

              <div className="why-card">
                <div className="why-icon-badge">❖</div>
                <h3>Pan-India Exposure</h3>
                <p>Present before veteran industry CEOs, venture capitalists, and national critics with direct corporate mentorship and placement mindshare.</p>
                <span className="mono gold why-stat">Executive Evaluation</span>
              </div>
            </div>
          </section>

          {/* ═══ LEGACY TIMELINE ═══ */}
          <section className="section" id="legacy">
            <div className="legacy-frosted-container">
              <div className="section-head reveal in">
                <div>
                  <div className="mono">Over 6 Decades of Excellence</div>
                  <h2>Rooted in Legacy.<br /><span className="gold">Built for Tomorrow.</span></h2>
                </div>
                <p className="section-intro">
                  Hosted by Thiagarajar School of Management (TSM), Madurai — an institution of national repute fostering visionary management leaders since 1962.
                </p>
              </div>

              <div className="timeline reveal in">
                <div className="timeline-item"><div className="mono">1962</div><strong>TSM Founded</strong><p>Established by philanthropist Karumuttu Thiagarajan Chettiar.</p></div>
                <div className="timeline-item"><div className="mono">1999*</div><strong>YUKTI Inception</strong><p>The genesis of YUKTI as an all-India corporate and cultural confluence.</p></div>
                <div className="timeline-item"><div className="mono">17 Acres*</div><strong>Serene Campus</strong><p>A residential academic sanctuary at Pamban Swamy Nagar, Madurai.</p></div>
                <div className="timeline-item"><div className="mono">2027</div><strong>YUKTI '27 Confluence</strong><p>A milestone edition celebrating ambitious student leaders across the nation.</p></div>
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ── Creative High-Impact Global Footer (Hidden on pass page & receipt modal) ── */}
      {/* The footer waits for the page above it. Rendered during the Suspense
          fallback it sat at the bottom of the viewport and then jumped down
          when the page content arrived, which is what shifted the layout. */}
      {currentPage !== 'pass' && currentPage !== 'aichat' && !hideGlobalFooter && (
        <footer className="site-footer creative-footer">
          <div className="footer-top-row">
            <div className="footer-brand-col">
              <div className="footer-dual-logos">
                <div className="footer-logo-ring">
                  <img src="/yukti-logo-128.webp" alt="YUKTI ’27 Logo" className="footer-yukti-logo" loading="lazy" width="56" height="56" />
                </div>
                <div className="footer-logo-divider" />
                <div className="footer-logo-ring">
                  <img src="/tsm-logo.webp" alt="TSM Madurai Crest" className="footer-tsm-logo" loading="lazy" width="56" height="56" />
                </div>
              </div>
              <div className="footer-titles">
                <span className="footer-super">YUKTI ’27 · INTANGIBLES</span>
                <p className="footer-venue">Thiagarajar School of Management (TSM), Madurai – 625005</p>
                <small className="mono gold">NAAC A+ & NBA ACCREDITED · ESTD 1962</small>
              </div>
            </div>

            <div className="footer-links-group">
              <div className="footer-col-block">
                <span className="mono gold col-title">Confluences</span>
                <a href="/events/management" onClick={(e) => { e.preventDefault(); navigateTo('management') }}>Management Events (11)</a>
                <a href="/events/cultural" onClick={(e) => { e.preventDefault(); navigateTo('cultural') }}>Cultural Tracks (10)</a>
                {REGISTRATION_OPEN ? (
                  <a href="/register" onClick={(e) => { e.preventDefault(); navigateTo('portal') }}>Registration Portal</a>
                ) : (
                  /* No href while the portal is hidden: middle-click, long-press and
                     "open in new tab" have nothing to follow. */
                  <span className="footer-link-inert" aria-disabled="true">Registration Portal</span>
                )}
                <a href="/sponsorship" onClick={(e) => { e.preventDefault(); navigateTo('sponsorship') }}>Sponsorship</a>
                <a href="#about" onClick={(e) => { e.preventDefault(); document.getElementById('about')?.scrollIntoView({ behavior: 'smooth' }) }}>Summit Philosophy</a>
                <a href="#sponsors" onClick={(e) => { e.preventDefault(); document.getElementById('sponsors')?.scrollIntoView({ behavior: 'smooth' }) }}>Corporate Partners</a>
              </div>

              <div className="footer-col-block">
                <span className="mono gold col-title">Official Channels</span>
                <span className="contact-link">Email: <a href="mailto:yukti@tsm.ac.in">yukti@tsm.ac.in</a></span>
                <span className="contact-link">President: <a href="tel:+919360565212">Balarohith · 93605 65212</a></span>
                <span className="contact-link">Vice President: <a href="tel:+919944080046">Jahnvi · 99440 80046</a></span>
                <span className="contact-link">Events team: <a href="tel:+917871658505">Naveen Raj R S · 78716 58505</a>, <a href="tel:+919952792004">Boumya G · 99527 92004</a></span>
                <span className="contact-link">Instagram: <a href={SITE_CONFIG.socialLinks.instagram} target="_blank" rel="noreferrer">@yukti.tsm</a></span>
                <span className="contact-link">YouTube: <a href={SITE_CONFIG.socialLinks.youtube} target="_blank" rel="noreferrer">TSM Madurai</a></span>
                <span className="contact-link">LinkedIn: <a href={SITE_CONFIG.socialLinks.linkedin} target="_blank" rel="noreferrer">Thiagarajar School</a></span>
                <span className="contact-link">X (Twitter): <a href={SITE_CONFIG.socialLinks.twitter} target="_blank" rel="noreferrer">@tsmmadurai</a></span>
                <span className="contact-link">Facebook: <a href={SITE_CONFIG.socialLinks.facebook} target="_blank" rel="noreferrer">TSM Official</a></span>
              </div>
            </div>

            {/* Google Maps embed (keyless) */}
            <div className="footer-map-container">
              <div className="footer-map-card">
                <div className="footer-map-iframe-wrap">
                  <iframe
                    title="Google map of Thiagarajar School of Management, Madurai"
                    aria-label="Google map showing the Thiagarajar School of Management campus in Madurai, Tamil Nadu"
                    src="https://www.google.com/maps?q=Thiagarajar+School+of+Management,+Madurai&z=16&output=embed"
                    loading="lazy"
                    allowFullScreen=""
                    referrerPolicy="no-referrer-when-downgrade"
                  />
                </div>
              </div>
              <span className="footer-map-chip mono">TSM Campus · Madurai</span>
            </div>
          </div>

          {/* Brochure Footer Pillar Ribbon */}
          <div className="footer-ribbon-bar">
            <div className="ribbon-text mono">
              POWERED BY <span className="gold">INNOVATION</span> | <span className="gold">CULTURE</span> | <span className="gold">LEADERSHIP</span>
            </div>
            <div className="footer-sub-note">
              NAAC A+ & NBA ACCREDITED · ESTD 1962 · PASUMALAI, MADURAI
            </div>
            <div className="footer-copyright mono">
              © 2026 YUKTI ’27 · Thiagarajar School of Management, Madurai. All rights reserved.
            </div>
          </div>
        </footer>
      )}
      </Suspense>
      </div>

      {/* Event Details Modal */}
      {modalData && (
        <div className="modal open" role="dialog">
          <div className="modal-box">
            <button className="modal-close" onClick={() => setModalData(null)}>×</button>
            <div className="mono gold">{modalData.domain || modalData.category}</div>
            <h2>{modalData.title}</h2>
            <p>{modalData.shortDesc}</p>

            {modalData.scheduleMeta?.date && (() => {
              const [y, m, d] = modalData.scheduleMeta.date.split('-').map(Number)
              const label = new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
              return (
                <div style={{ marginTop: '10px', fontSize: '0.8rem', color: '#b6a8cb' }}>
                  <span className="mono" style={{ fontSize: '0.72rem' }}>Event Date: </span>{label}
                </div>
              )
            })()}

            {/* An event that runs as one session rather than a round list says so:
                the events team sets a single entry named "Session" and the panel
                stops calling it a competition round. */}
            {modalData.rounds && modalData.rounds.length > 0 && modalData.rounds.every((r) => /^session$/i.test((r.name || '').trim())) && (
              <div style={{ marginTop: '14px' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Session</span>
                {modalData.rounds.some((r) => (r.desc || '').trim()) && (
                  <ul style={{ paddingLeft: '18px', marginTop: '6px', fontSize: '0.84rem', color: '#b6a8cb' }}>
                    {modalData.rounds.filter((r) => (r.desc || '').trim()).map((r, i) => (
                      <li key={i} style={{ marginBottom: '4px' }}>{r.desc}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {modalData.rounds && modalData.rounds.length > 0 && !modalData.rounds.every((r) => /^session$/i.test((r.name || '').trim())) && (
              <div style={{ marginTop: '14px' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Competition Rounds:</span>
                <ul style={{ paddingLeft: '18px', marginTop: '6px', fontSize: '0.84rem', color: '#b6a8cb' }}>
                  {modalData.rounds.map((r, i) => (
                    <li key={i} style={{ marginBottom: '4px' }}>
                      <strong style={{ color: '#fff' }}>{r.name}{r.desc ? ':' : ''}</strong>{r.desc ? ` ${r.desc}` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {modalData.rules && modalData.rules.length > 0 && (
              <div style={{ marginTop: '14px' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Rules & Regulations:</span>
                <ul style={{ paddingLeft: '18px', marginTop: '6px', fontSize: '0.84rem', color: '#b6a8cb' }}>
                  {modalData.rules.map((rule, i) => (
                    <li key={i} style={{ marginBottom: '4px' }}>{rule}</li>
                  ))}
                </ul>
              </div>
            )}

            {modalData.poc && (
              <div style={{ marginTop: '12px', fontSize: '0.8rem', color: '#b6a8cb' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Event Coordinators: </span>{modalData.poc}
              </div>
            )}

            {(modalData.type === 'cul' || modalData.type === 'man') && modalData.id !== 'hackathon-nexus' && (
              <div style={{ marginTop: '12px', fontSize: '0.8rem', color: '#b6a8cb' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Food Coupon: </span>Complimentary ₹50 food coupon for every registered participant (single use only).
              </div>
            )}

            {modalData.prizeBreakdown && (
              <div style={{ marginTop: '14px', fontSize: '0.84rem', color: '#b6a8cb' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Prize Money: </span>
                <strong className="gold">{modalData.prizes}</strong>
                <span>{' \u00b7 '}{modalData.prizeBreakdown}</span>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginTop: '22px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '15px' }}>
              {modalData.prizes && (
                <span className="tba">Prize Pool {modalData.prizes}</span>
              )}
              <span className="tba">Entry Fee {modalData.fee || 'TBA'}</span>
            </div>
          </div>
        </div>
      )}
      {/* The assistant: a mascot at the bottom right of the home page, opening
          a small chat panel over the page. */}
      {currentPage === 'home' && <YuktiAssistant />}
    </>
  )
}
