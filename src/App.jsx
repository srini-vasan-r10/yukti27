import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SITE_CONFIG, SPONSORS_DATA, MANAGEMENT_EVENTS, CULTURAL_EVENTS } from './utils/confluenceData'
import SEOHead from './utils/SEOHead'
import { REGISTRATION_OPEN } from './utils/featureFlags'
const ManagementEventsPage = lazy(() => import('./pages/ManagementEventsPage'))
const CulturalEventsPage = lazy(() => import('./pages/CulturalEventsPage'))
const RegistrationPortalPage = lazy(() => import('./pages/RegistrationPortalPage'))
const Yukti26SponsorsPage = lazy(() => import('./pages/Yukti26SponsorsPage'))
const DelegatePassPage = lazy(() => import('./pages/DelegatePassPage'))
const OperationsPortalPage = lazy(() => import('./pages/OperationsPortalPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const AdminConsolePage = lazy(() => import('./pages/AdminConsolePage'))
import OpenRouterChat from './components/OpenRouterChat'
import RobotHandWriter from './components/RobotHandWriter'
import { primaryLink, splitNotificationLink, scrollToHash } from './utils/notificationLinks'

export default function App() {
  const canvasRef = useRef(null)
  const [currentPage, setCurrentPage] = useState('home') // 'home' | 'management' | 'cultural' | 'portal' | 'sponsors' | '404'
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
  const [quickJoinEvent, setQuickJoinEvent] = useState('')

  useEffect(() => {
    fetch('/notifications.json')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setNotifications(data)
      })
      .catch(() => {})
  }, [])

  // Sync clean browser URL without full reload (preserves SEO navigation & direct sharing)
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.toLowerCase()
      if (path === '/' || path === '') setCurrentPage('home')
      else if (path.includes('management')) setCurrentPage('management')
      else if (path.includes('cultural')) setCurrentPage('cultural')
      else if (path.includes('register') || path.includes('portal')) {
        // Registration is closed until the backend is wired: a direct hit on
        // /register lands on the home page and the address bar follows it.
        if (REGISTRATION_OPEN) setCurrentPage('portal')
        else {
          if (window.location.pathname !== '/') window.history.replaceState({ pageId: 'home' }, '', '/')
          setCurrentPage('home')
        }
      }
      else if (path.includes('sponsors')) setCurrentPage('sponsors')
      else if (path.includes('pass')) setCurrentPage('pass')
      else if (path.includes('volunteer')) setCurrentPage('volunteer')
      else if (path.includes('supervisor')) setCurrentPage('supervisor')
      else if (path.includes('finance')) setCurrentPage('finance')
      else if (path.startsWith('/yk27-console-9c4e1b7a')) setCurrentPage('console')
      else if (path.includes('admin')) setCurrentPage('admin')
      else if (path.includes('spot')) setCurrentPage('spot')
      else if (path.includes('login')) setCurrentPage('login')
      else setCurrentPage('404')
    }

    // Initial check from URL
    handlePopState()
    // A shared link can carry a #target; land on it once the page has mounted.
    if (window.location.hash) scrollToHash(window.location.hash.slice(1))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateTo = (pageId) => {
    // Every route into the registration portal goes through here. While the flag
    // is off the click is inert: no page change, no URL change, no scroll.
    if (pageId === 'portal' && !REGISTRATION_OPEN) return
    setCurrentPage(pageId)
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })

    const pathMap = {
      home: '/',
      management: '/events/management',
      cultural: '/events/cultural',
      portal: '/register',
      sponsors: '/sponsors',
      pass: '/pass',
      volunteer: '/volunteer',
      supervisor: '/supervisor',
      finance: '/finance',
      admin: '/admin',
      spot: '/spot',
      login: '/login'
    }
    const targetPath = pathMap[pageId] || '/'
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ pageId }, '', targetPath)
    }
  }

  // A notification row with links in public/notifications.json opens the page it
  // is about; the panel closes first, exactly as the bell closes it.
  const openNotification = (href) => {
    const target = splitNotificationLink(href)
    setNotifOpen(false)
    if (!target) return
    navigateTo(target.pageId)
    scrollToHash(target.hash)
  }

  // ── Three.js Persistent 3D Background Engine ────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer, scene, camera, core, group, particles, stars = []
    let mouseX = 0, mouseY = 0
    let scrollYCurrent = window.scrollY, lastScrollY = window.scrollY
    let scrollVelocity = 0, targetVelocity = 0

    const handleScroll = () => {
      scrollYCurrent = window.scrollY
      const delta = scrollYCurrent - lastScrollY
      targetVelocity = delta * 0.04
      lastScrollY = scrollYCurrent

      const max = document.documentElement.scrollHeight - window.innerHeight
      const progressBar = document.getElementById('progress-bar')
      if (progressBar) {
        progressBar.style.width = (max > 0 ? (scrollYCurrent / max * 100) : 0) + '%'
      }
    }
    window.addEventListener('scroll', handleScroll, { passive: true })

    const handleMouseMove = (e) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('pointermove', handleMouseMove, { passive: true })

    // Phones: no 3D engine at all, so the GLB models are never downloaded (data saving)
    if (window.innerWidth <= 768) {
      return () => {
        window.removeEventListener('scroll', handleScroll)
        window.removeEventListener('pointermove', handleMouseMove)
      }
    }

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: window.innerWidth > 700,
        powerPreference: 'high-performance',
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8))
      renderer.setSize(window.innerWidth, window.innerHeight, false)
      renderer.setClearColor(0x000000, 0)

      scene = new THREE.Scene()
      camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100)
      const isMobile = window.innerWidth <= 768
      camera.position.set(0, 0, isMobile ? 14 : 11)

      // Strict Royal Purple & Brilliant Metallic Gold Materials (Zero Blue Tones)
      const deepGoldMat = new THREE.MeshStandardMaterial({
        color: 0xC59B3C, // Deep Gold #C59B3C
        metalness: 0.92,
        roughness: 0.16,
        emissive: 0x4D1D64, // Medium Purple Shading #4D1D64
        emissiveIntensity: 0.4,
      })
      const brightGoldMat = new THREE.MeshStandardMaterial({
        color: 0xF5D77F, // Golden Yellow Highlights #F5D77F
        metalness: 0.88,
        roughness: 0.18,
        emissive: 0xC59B3C,
        emissiveIntensity: 0.45,
      })
      const royalPurpleMat = new THREE.MeshStandardMaterial({
        color: 0x4D1D64, // Royal Medium Purple #4D1D64
        metalness: 0.85,
        roughness: 0.25,
        emissive: 0x1F0E2C, // Deep Purple #1F0E2C
        emissiveIntensity: 0.55,
      })
      const sparkWireMat = new THREE.MeshBasicMaterial({
        color: 0xFFF2A6, // Bright Spark #FFF2A6
        wireframe: true,
        transparent: true,
        opacity: 0.65,
      })

      // -- ANIMATED QUATERNIUS ROBOT (CC0) - floats left of the hero card, astronauts stay behind --
      let robotMixer = null
      const gltfLoader = new GLTFLoader()
      gltfLoader.load(
        '/animated-robot.glb',
        (gltf) => {
          const model = gltf.scene
          // Normalize scale and re-center the model on its own origin
          const box = new THREE.Box3().setFromObject(model)
          const size = new THREE.Vector3()
          const center = new THREE.Vector3()
          box.getSize(size)
          box.getCenter(center)
          const maxDim = Math.max(size.x, size.y, size.z) || 1
          const normScale = 2.3 / maxDim
          model.scale.setScalar(normScale)
          model.position.sub(center.multiplyScalar(normScale))

          const wrapper = new THREE.Group()
          wrapper.add(model)
          wrapper.position.set(isMobile ? -1.7 : -4.55, isMobile ? 2.4 : 0.0, isMobile ? 1.6 : 0.6)
          // Size to ~70% of the viewport height, then keep it inside the column to the
          // left of the hero card: never wider than that column, and centred in it, so
          // it can never clip the screen edge or crowd the copy.
          const distToCamera = camera.position.z - wrapper.position.z
          const viewHeight = 2 * distToCamera * Math.tan((camera.fov * Math.PI) / 360)
          const viewWidth = viewHeight * camera.aspect
          const modelH = (size.y * normScale) || 1
          const modelW = (size.x * normScale) || 1
          let robotScale = (0.42 * viewHeight) / modelH
          const copyEl = document.querySelector('.hero-copy')
          const copyLeft = copyEl ? copyEl.getBoundingClientRect().left : 0
          const sideBySide = copyLeft > window.innerWidth * 0.45
          if (sideBySide) {
            const leftWorld = -viewWidth / 2
            const cardLeftWorld = (copyLeft - window.innerWidth / 2) * (viewWidth / window.innerWidth)
            const freeWidth = cardLeftWorld - leftWorld
            // The wave and dance clips swing the arms well past the rest pose, so the
            // static bounding box understates the on-screen width; allow for that.
            robotScale = Math.min(robotScale, (freeWidth * 0.92) / (modelW * 1.6))
            wrapper.position.x = leftWorld + freeWidth * 0.56
          }
          wrapper.scale.setScalar(robotScale)
          wrapper.rotation.y = 0.5
          scene.add(wrapper)

          // Dedicated hero light: a soft warm-gold spotlight trained on the robot
          // plus a faint golden glow hugging it. Fixed, like the robot itself.
          const robotSpot = new THREE.SpotLight(0xFFE3A3, 110, 25, Math.PI / 7, 0.6, 1.4)
          robotSpot.position.set(isMobile ? 0.5 : -1.6, isMobile ? 5.2 : 4.2, 6.2)
          robotSpot.target = wrapper
          scene.add(robotSpot)

          const robotGlow = new THREE.PointLight(0xF5D77F, 14, 7, 1.6)
          robotGlow.position.set(isMobile ? -1.2 : -4.2, isMobile ? 3.1 : 1.1, isMobile ? 2.4 : 2.1)
          scene.add(robotGlow)

          // Sequence its built-in clips: wave, dance, thumbs up, looping
          if (gltf.animations && gltf.animations.length > 0) {
            robotMixer = new THREE.AnimationMixer(model)
            const picks = ['wave', 'dance', 'thumbsup']
            const seq = picks
              .map((p) => gltf.animations.find((c) => c.name.toLowerCase().includes(p)))
              .filter(Boolean)
            if (seq.length === 0) seq.push(gltf.animations[0])
            let clipIdx = 0
            let currentAction = null
            const playNext = () => {
              const next = robotMixer.clipAction(seq[clipIdx])
              next.reset()
              next.setLoop(THREE.LoopOnce, 1)
              next.clampWhenFinished = true
              next.play()
              if (currentAction) currentAction.crossFadeTo(next, 0.35, false)
              currentAction = next
            }
            playNext()
            robotMixer.addEventListener('finished', () => {
              clipIdx = (clipIdx + 1) % seq.length
              playNext()
            })
          }

          // Fully fixed: no float, drift, tilt or rotation - upright, front-facing,
          // only the built-in animation clips play

        },
        undefined,
        (err) => {
          console.warn('Could not load /animated-robot.glb, keeping astronauts only:', err)
        }
      )

      // Star Field (Golden and Purple Stardust)
      const starCount = 1400
      const pos = new Float32Array(starCount * 3)
      for (let i = 0; i < starCount; i++) {
        const r = 5 + Math.random() * 20
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)
        pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
        pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
        pos[i * 3 + 2] = r * Math.cos(phi) - 3
      }
      const sg = new THREE.BufferGeometry()
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      particles = new THREE.Points(
        sg,
        new THREE.PointsMaterial({ color: 0xFFF2A6, size: 0.024, transparent: true, opacity: 0.8, sizeAttenuation: true })
      )
      scene.add(particles)

      // Lighting: Warm Gold & Royal Purple Radiance
      scene.add(new THREE.AmbientLight(0x27113A, 2.2))
      const keyLight = new THREE.PointLight(0xFFF2A6, 50, 45)
      keyLight.position.set(5, 5, 8)
      scene.add(keyLight)

      const rimLight = new THREE.PointLight(0xF5D77F, 40, 40)
      rimLight.position.set(-6, -4, 5)
      scene.add(rimLight)

      const violetLight = new THREE.PointLight(0x4D1D64, 45, 40)
      violetLight.position.set(0, -6, 4)
      scene.add(violetLight)

      // ── Legibility guard ───────────────────────────────────────
      // This canvas is a fixed backdrop that sits behind every section, so without
      // this a bright gold robot would show through the copy further down the page
      // and swallow the headings. The scene is full strength inside the hero and
      // eases down to a faint glow as the hero scrolls out, so no text ever loses
      // contrast. Measured at 1440x900 and 1920x1080 across every home section.
      const canvasEl = renderer.domElement
      let heroHeight = window.innerHeight
      const measureHero = () => {
        const heroEl = document.querySelector('.hero')
        heroHeight = heroEl ? heroEl.offsetHeight : window.innerHeight
      }
      measureHero()
      let appliedFade = -1

      const handleResize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false)
        camera.aspect = window.innerWidth / window.innerHeight
        camera.updateProjectionMatrix()
        measureHero()
      }
      window.addEventListener('resize', handleResize)

      let animId

      const render = (t) => {
        animId = requestAnimationFrame(render)

        scrollVelocity += (targetVelocity - scrollVelocity) * 0.15
        targetVelocity *= 0.88

        const rotMultiplier = 1 + Math.abs(scrollVelocity * 2.5)

        // 1 inside the hero, easing to 0.06 once the hero has scrolled away.
        const fadeT = Math.min(1, Math.max(0, (scrollYCurrent - heroHeight * 0.3) / (heroHeight * 0.45)))
        const fade = 1 - 0.94 * fadeT
        if (Math.abs(fade - appliedFade) > 0.004) {
          canvasEl.style.opacity = fade.toFixed(3)
          appliedFade = fade
        }

        camera.position.x += (mouseX * 0.35 - camera.position.x) * 0.04
        camera.position.y += (-mouseY * 0.25 - camera.position.y) * 0.04
        camera.lookAt(0, 0, 0)

        if (robotMixer) robotMixer.update(0.016 * rotMultiplier)

        particles.rotation.y += 0.0006 * rotMultiplier
        renderer.render(scene, camera)
      }
      render(0)

      return () => {
        cancelAnimationFrame(animId)
        window.removeEventListener('scroll', handleScroll)
        window.removeEventListener('pointermove', handleMouseMove)
        window.removeEventListener('resize', handleResize)
        renderer.dispose()
      }
    } catch (err) {
      console.warn('3D initialization failed:', err)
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
      <div className="progress" id="progress-bar"></div>

      {/* ── Persistent 3D Viewport (Hidden on pass page to prevent any visual obstruction) ── */}
      {currentPage !== 'pass' && (
        <div id="webgl-container">
          <canvas ref={canvasRef} className="hero-canvas" aria-label="3D Strategic Universe Canvas" />
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────── */}
      <header className="topbar">
        <a className="brand" href="#home" onClick={(e) => { e.preventDefault(); navigateTo('home') }}>
          <img
            src="/yukti-logo.webp"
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
            href="#home"
            className={currentPage === 'home' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('home') }}
          >
            Home Confluence
          </a>
          <a
            href="#management"
            className={currentPage === 'management' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('management') }}
          >
            Management Events
          </a>
          <a
            href="#cultural"
            className={currentPage === 'cultural' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('cultural') }}
          >
            Cultural Events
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
              Join Confluence
            </button>
          )}
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
          {/* Notification Bell */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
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
              {notifications.length > 0 && (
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
                  {notifications.length}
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: 'min(360px, calc(100vh - 140px))', overflowY: 'auto' }}>
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={primaryLink(n) ? () => openNotification(primaryLink(n)) : undefined}
                        onKeyDown={primaryLink(n) ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNotification(primaryLink(n)) } } : undefined}
                        role={primaryLink(n) ? 'link' : undefined}
                        tabIndex={primaryLink(n) ? 0 : undefined}
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SITE_CONFIG, SPONSORS_DATA, MANAGEMENT_EVENTS, CULTURAL_EVENTS } from './utils/confluenceData'
import SEOHead from './utils/SEOHead'
import { REGISTRATION_OPEN } from './utils/featureFlags'
const ManagementEventsPage = lazy(() => import('./pages/ManagementEventsPage'))
const CulturalEventsPage = lazy(() => import('./pages/CulturalEventsPage'))
const RegistrationPortalPage = lazy(() => import('./pages/RegistrationPortalPage'))
const Yukti26SponsorsPage = lazy(() => import('./pages/Yukti26SponsorsPage'))
const DelegatePassPage = lazy(() => import('./pages/DelegatePassPage'))
const OperationsPortalPage = lazy(() => import('./pages/OperationsPortalPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const AdminConsolePage = lazy(() => import('./pages/AdminConsolePage'))
import OpenRouterChat from './components/OpenRouterChat'
import RobotHandWriter from './components/RobotHandWriter'
import { primaryLink, splitNotificationLink, scrollToHash } from './utils/notificationLinks'

export default function App() {
  const canvasRef = useRef(null)
  const [currentPage, setCurrentPage] = useState('home') // 'home' | 'management' | 'cultural' | 'portal' | 'sponsors' | '404'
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
  const [quickJoinEvent, setQuickJoinEvent] = useState('')

  useEffect(() => {
    fetch('/notifications.json')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setNotifications(data)
      })
      .catch(() => {})
  }, [])

  // Sync clean browser URL without full reload (preserves SEO navigation & direct sharing)
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.toLowerCase()
      if (path === '/' || path === '') setCurrentPage('home')
      else if (path.includes('management')) setCurrentPage('management')
      else if (path.includes('cultural')) setCurrentPage('cultural')
      else if (path.includes('register') || path.includes('portal')) {
        // Registration is closed until the backend is wired: a direct hit on
        // /register lands on the home page and the address bar follows it.
        if (REGISTRATION_OPEN) setCurrentPage('portal')
        else {
          if (window.location.pathname !== '/') window.history.replaceState({ pageId: 'home' }, '', '/')
          setCurrentPage('home')
        }
      }
      else if (path.includes('sponsors')) setCurrentPage('sponsors')
      else if (path.includes('pass')) setCurrentPage('pass')
      else if (path.includes('volunteer')) setCurrentPage('volunteer')
      else if (path.includes('supervisor')) setCurrentPage('supervisor')
      else if (path.includes('finance')) setCurrentPage('finance')
      else if (path.startsWith('/yk27-console-9c4e1b7a')) setCurrentPage('console')
      else if (path.includes('admin')) setCurrentPage('admin')
      else if (path.includes('spot')) setCurrentPage('spot')
      else if (path.includes('login')) setCurrentPage('login')
      else setCurrentPage('404')
    }

    // Initial check from URL
    handlePopState()
    // A shared link can carry a #target; land on it once the page has mounted.
    if (window.location.hash) scrollToHash(window.location.hash.slice(1))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateTo = (pageId) => {
    // Every route into the registration portal goes through here. While the flag
    // is off the click is inert: no page change, no URL change, no scroll.
    if (pageId === 'portal' && !REGISTRATION_OPEN) return
    setCurrentPage(pageId)
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })

    const pathMap = {
      home: '/',
      management: '/events/management',
      cultural: '/events/cultural',
      portal: '/register',
      sponsors: '/sponsors',
      pass: '/pass',
      volunteer: '/volunteer',
      supervisor: '/supervisor',
      finance: '/finance',
      admin: '/admin',
      spot: '/spot',
      login: '/login'
    }
    const targetPath = pathMap[pageId] || '/'
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ pageId }, '', targetPath)
    }
  }

  // A notification row with links in public/notifications.json opens the page it
  // is about; the panel closes first, exactly as the bell closes it.
  const openNotification = (href) => {
    const target = splitNotificationLink(href)
    setNotifOpen(false)
    if (!target) return
    navigateTo(target.pageId)
    scrollToHash(target.hash)
  }

  // ── Three.js Persistent 3D Background Engine ────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer, scene, camera, core, group, particles, stars = []
    let mouseX = 0, mouseY = 0
    let scrollYCurrent = window.scrollY, lastScrollY = window.scrollY
    let scrollVelocity = 0, targetVelocity = 0

    const handleScroll = () => {
      scrollYCurrent = window.scrollY
      const delta = scrollYCurrent - lastScrollY
      targetVelocity = delta * 0.04
      lastScrollY = scrollYCurrent

      const max = document.documentElement.scrollHeight - window.innerHeight
      const progressBar = document.getElementById('progress-bar')
      if (progressBar) {
        progressBar.style.width = (max > 0 ? (scrollYCurrent / max * 100) : 0) + '%'
      }
    }
    window.addEventListener('scroll', handleScroll, { passive: true })

    const handleMouseMove = (e) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('pointermove', handleMouseMove, { passive: true })

    // Phones: no 3D engine at all, so the GLB models are never downloaded (data saving)
    if (window.innerWidth <= 768) {
      return () => {
        window.removeEventListener('scroll', handleScroll)
        window.removeEventListener('pointermove', handleMouseMove)
      }
    }

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: window.innerWidth > 700,
        powerPreference: 'high-performance',
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8))
      renderer.setSize(window.innerWidth, window.innerHeight, false)
      renderer.setClearColor(0x000000, 0)

      scene = new THREE.Scene()
      camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100)
      const isMobile = window.innerWidth <= 768
      camera.position.set(0, 0, isMobile ? 14 : 11)

      // Strict Royal Purple & Brilliant Metallic Gold Materials (Zero Blue Tones)
      const deepGoldMat = new THREE.MeshStandardMaterial({
        color: 0xC59B3C, // Deep Gold #C59B3C
        metalness: 0.92,
        roughness: 0.16,
        emissive: 0x4D1D64, // Medium Purple Shading #4D1D64
        emissiveIntensity: 0.4,
      })
      const brightGoldMat = new THREE.MeshStandardMaterial({
        color: 0xF5D77F, // Golden Yellow Highlights #F5D77F
        metalness: 0.88,
        roughness: 0.18,
        emissive: 0xC59B3C,
        emissiveIntensity: 0.45,
      })
      const royalPurpleMat = new THREE.MeshStandardMaterial({
        color: 0x4D1D64, // Royal Medium Purple #4D1D64
        metalness: 0.85,
        roughness: 0.25,
        emissive: 0x1F0E2C, // Deep Purple #1F0E2C
        emissiveIntensity: 0.55,
      })
      const sparkWireMat = new THREE.MeshBasicMaterial({
        color: 0xFFF2A6, // Bright Spark #FFF2A6
        wireframe: true,
        transparent: true,
        opacity: 0.65,
      })

      // -- ANIMATED QUATERNIUS ROBOT (CC0) - floats left of the hero card, astronauts stay behind --
      let robotMixer = null
      const gltfLoader = new GLTFLoader()
      gltfLoader.load(
        '/animated-robot.glb',
        (gltf) => {
          const model = gltf.scene
          // Normalize scale and re-center the model on its own origin
          const box = new THREE.Box3().setFromObject(model)
          const size = new THREE.Vector3()
          const center = new THREE.Vector3()
          box.getSize(size)
          box.getCenter(center)
          const maxDim = Math.max(size.x, size.y, size.z) || 1
          const normScale = 2.3 / maxDim
          model.scale.setScalar(normScale)
          model.position.sub(center.multiplyScalar(normScale))

          const wrapper = new THREE.Group()
          wrapper.add(model)
          wrapper.position.set(isMobile ? -1.7 : -4.55, isMobile ? 2.4 : 0.0, isMobile ? 1.6 : 0.6)
          // Size to ~70% of the viewport height, then keep it inside the column to the
          // left of the hero card: never wider than that column, and centred in it, so
          // it can never clip the screen edge or crowd the copy.
          const distToCamera = camera.position.z - wrapper.position.z
          const viewHeight = 2 * distToCamera * Math.tan((camera.fov * Math.PI) / 360)
          const viewWidth = viewHeight * camera.aspect
          const modelH = (size.y * normScale) || 1
          const modelW = (size.x * normScale) || 1
          let robotScale = (0.42 * viewHeight) / modelH
          const copyEl = document.querySelector('.hero-copy')
          const copyLeft = copyEl ? copyEl.getBoundingClientRect().left : 0
          const sideBySide = copyLeft > window.innerWidth * 0.45
          if (sideBySide) {
            const leftWorld = -viewWidth / 2
            const cardLeftWorld = (copyLeft - window.innerWidth / 2) * (viewWidth / window.innerWidth)
            const freeWidth = cardLeftWorld - leftWorld
            // The wave and dance clips swing the arms well past the rest pose, so the
            // static bounding box understates the on-screen width; allow for that.
            robotScale = Math.min(robotScale, (freeWidth * 0.92) / (modelW * 1.6))
            wrapper.position.x = leftWorld + freeWidth * 0.56
          }
          wrapper.scale.setScalar(robotScale)
          wrapper.rotation.y = 0.5
          scene.add(wrapper)

          // Dedicated hero light: a soft warm-gold spotlight trained on the robot
          // plus a faint golden glow hugging it. Fixed, like the robot itself.
          const robotSpot = new THREE.SpotLight(0xFFE3A3, 110, 25, Math.PI / 7, 0.6, 1.4)
          robotSpot.position.set(isMobile ? 0.5 : -1.6, isMobile ? 5.2 : 4.2, 6.2)
          robotSpot.target = wrapper
          scene.add(robotSpot)

          const robotGlow = new THREE.PointLight(0xF5D77F, 14, 7, 1.6)
          robotGlow.position.set(isMobile ? -1.2 : -4.2, isMobile ? 3.1 : 1.1, isMobile ? 2.4 : 2.1)
          scene.add(robotGlow)

          // Sequence its built-in clips: wave, dance, thumbs up, looping
          if (gltf.animations && gltf.animations.length > 0) {
            robotMixer = new THREE.AnimationMixer(model)
            const picks = ['wave', 'dance', 'thumbsup']
            const seq = picks
              .map((p) => gltf.animations.find((c) => c.name.toLowerCase().includes(p)))
              .filter(Boolean)
            if (seq.length === 0) seq.push(gltf.animations[0])
            let clipIdx = 0
            let currentAction = null
            const playNext = () => {
              const next = robotMixer.clipAction(seq[clipIdx])
              next.reset()
              next.setLoop(THREE.LoopOnce, 1)
              next.clampWhenFinished = true
              next.play()
              if (currentAction) currentAction.crossFadeTo(next, 0.35, false)
              currentAction = next
            }
            playNext()
            robotMixer.addEventListener('finished', () => {
              clipIdx = (clipIdx + 1) % seq.length
              playNext()
            })
          }
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SITE_CONFIG, SPONSORS_DATA, MANAGEMENT_EVENTS, CULTURAL_EVENTS } from './utils/confluenceData'
import SEOHead from './utils/SEOHead'
import { REGISTRATION_OPEN } from './utils/featureFlags'
const ManagementEventsPage = lazy(() => import('./pages/ManagementEventsPage'))
const CulturalEventsPage = lazy(() => import('./pages/CulturalEventsPage'))
const RegistrationPortalPage = lazy(() => import('./pages/RegistrationPortalPage'))
const Yukti26SponsorsPage = lazy(() => import('./pages/Yukti26SponsorsPage'))
const DelegatePassPage = lazy(() => import('./pages/DelegatePassPage'))
const OperationsPortalPage = lazy(() => import('./pages/OperationsPortalPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const AdminConsolePage = lazy(() => import('./pages/AdminConsolePage'))
import OpenRouterChat from './components/OpenRouterChat'
import RobotHandWriter from './components/RobotHandWriter'
import { primaryLink, splitNotificationLink, scrollToHash } from './utils/notificationLinks'

export default function App() {
  const canvasRef = useRef(null)
  const [currentPage, setCurrentPage] = useState('home') // 'home' | 'management' | 'cultural' | 'portal' | 'sponsors' | '404'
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
  const [quickJoinEvent, setQuickJoinEvent] = useState('')

  useEffect(() => {
    fetch('/notifications.json')
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setNotifications(data)
      })
      .catch(() => {})
  }, [])

  // Sync clean browser URL without full reload (preserves SEO navigation & direct sharing)
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname.toLowerCase()
      if (path === '/' || path === '') setCurrentPage('home')
      else if (path.includes('management')) setCurrentPage('management')
      else if (path.includes('cultural')) setCurrentPage('cultural')
      else if (path.includes('register') || path.includes('portal')) {
        // Registration is closed until the backend is wired: a direct hit on
        // /register lands on the home page and the address bar follows it.
        if (REGISTRATION_OPEN) setCurrentPage('portal')
        else {
          if (window.location.pathname !== '/') window.history.replaceState({ pageId: 'home' }, '', '/')
          setCurrentPage('home')
        }
      }
      else if (path.includes('sponsors')) setCurrentPage('sponsors')
      else if (path.includes('pass')) setCurrentPage('pass')
      else if (path.includes('volunteer')) setCurrentPage('volunteer')
      else if (path.includes('supervisor')) setCurrentPage('supervisor')
      else if (path.includes('finance')) setCurrentPage('finance')
      else if (path.startsWith('/yk27-console-9c4e1b7a')) setCurrentPage('console')
      else if (path.includes('admin')) setCurrentPage('admin')
      else if (path.includes('spot')) setCurrentPage('spot')
      else if (path.includes('login')) setCurrentPage('login')
      else setCurrentPage('404')
    }

    // Initial check from URL
    handlePopState()
    // A shared link can carry a #target; land on it once the page has mounted.
    if (window.location.hash) scrollToHash(window.location.hash.slice(1))
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateTo = (pageId) => {
    // Every route into the registration portal goes through here. While the flag
    // is off the click is inert: no page change, no URL change, no scroll.
    if (pageId === 'portal' && !REGISTRATION_OPEN) return
    setCurrentPage(pageId)
    setMenuOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })

    const pathMap = {
      home: '/',
      management: '/events/management',
      cultural: '/events/cultural',
      portal: '/register',
      sponsors: '/sponsors',
      pass: '/pass',
      volunteer: '/volunteer',
      supervisor: '/supervisor',
      finance: '/finance',
      admin: '/admin',
      spot: '/spot',
      login: '/login'
    }
    const targetPath = pathMap[pageId] || '/'
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ pageId }, '', targetPath)
    }
  }

  // A notification row with links in public/notifications.json opens the page it
  // is about; the panel closes first, exactly as the bell closes it.
  const openNotification = (href) => {
    const target = splitNotificationLink(href)
    setNotifOpen(false)
    if (!target) return
    navigateTo(target.pageId)
    scrollToHash(target.hash)
  }

  // ── Three.js Persistent 3D Background Engine ────────────────
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer, scene, camera, core, group, particles, stars = []
    let mouseX = 0, mouseY = 0
    let scrollYCurrent = window.scrollY, lastScrollY = window.scrollY
    let scrollVelocity = 0, targetVelocity = 0

    const handleScroll = () => {
      scrollYCurrent = window.scrollY
      const delta = scrollYCurrent - lastScrollY
      targetVelocity = delta * 0.04
      lastScrollY = scrollYCurrent

      const max = document.documentElement.scrollHeight - window.innerHeight
      const progressBar = document.getElementById('progress-bar')
      if (progressBar) {
        progressBar.style.width = (max > 0 ? (scrollYCurrent / max * 100) : 0) + '%'
      }
    }
    window.addEventListener('scroll', handleScroll, { passive: true })

    const handleMouseMove = (e) => {
      mouseX = (e.clientX / window.innerWidth - 0.5) * 2
      mouseY = (e.clientY / window.innerHeight - 0.5) * 2
    }
    window.addEventListener('pointermove', handleMouseMove, { passive: true })

    // Phones: no 3D engine at all, so the GLB models are never downloaded (data saving)
    if (window.innerWidth <= 768) {
      return () => {
        window.removeEventListener('scroll', handleScroll)
        window.removeEventListener('pointermove', handleMouseMove)
      }
    }

    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: window.innerWidth > 700,
        powerPreference: 'high-performance',
      })
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.8))
      renderer.setSize(window.innerWidth, window.innerHeight, false)
      renderer.setClearColor(0x000000, 0)

      scene = new THREE.Scene()
      camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100)
      const isMobile = window.innerWidth <= 768
      camera.position.set(0, 0, isMobile ? 14 : 11)

      // Strict Royal Purple & Brilliant Metallic Gold Materials (Zero Blue Tones)
      const deepGoldMat = new THREE.MeshStandardMaterial({
        color: 0xC59B3C, // Deep Gold #C59B3C
        metalness: 0.92,
        roughness: 0.16,
        emissive: 0x4D1D64, // Medium Purple Shading #4D1D64
        emissiveIntensity: 0.4,
      })
      const brightGoldMat = new THREE.MeshStandardMaterial({
        color: 0xF5D77F, // Golden Yellow Highlights #F5D77F
        metalness: 0.88,
        roughness: 0.18,
        emissive: 0xC59B3C,
        emissiveIntensity: 0.45,
      })
      const royalPurpleMat = new THREE.MeshStandardMaterial({
        color: 0x4D1D64, // Royal Medium Purple #4D1D64
        metalness: 0.85,
        roughness: 0.25,
        emissive: 0x1F0E2C, // Deep Purple #1F0E2C
        emissiveIntensity: 0.55,
      })
      const sparkWireMat = new THREE.MeshBasicMaterial({
        color: 0xFFF2A6, // Bright Spark #FFF2A6
        wireframe: true,
        transparent: true,
        opacity: 0.65,
      })

      // -- ANIMATED QUATERNIUS ROBOT (CC0) - floats left of the hero card, astronauts stay behind --
      let robotMixer = null
      const gltfLoader = new GLTFLoader()
      gltfLoader.load(
        '/animated-robot.glb',
        (gltf) => {
          const model = gltf.scene
          // Normalize scale and re-center the model on its own origin
          const box = new THREE.Box3().setFromObject(model)
          const size = new THREE.Vector3()
          const center = new THREE.Vector3()
          box.getSize(size)
          box.getCenter(center)
          const maxDim = Math.max(size.x, size.y, size.z) || 1
          const normScale = 2.3 / maxDim
          model.scale.setScalar(normScale)
          model.position.sub(center.multiplyScalar(normScale))

          const wrapper = new THREE.Group()
          wrapper.add(model)
          wrapper.position.set(isMobile ? -1.7 : -4.55, isMobile ? 2.4 : 0.0, isMobile ? 1.6 : 0.6)
          // Size to ~70% of the viewport height, then keep it inside the column to the
          // left of the hero card: never wider than that column, and centred in it, so
          // it can never clip the screen edge or crowd the copy.
          const distToCamera = camera.position.z - wrapper.position.z
          const viewHeight = 2 * distToCamera * Math.tan((camera.fov * Math.PI) / 360)
          const viewWidth = viewHeight * camera.aspect
          const modelH = (size.y * normScale) || 1
          const modelW = (size.x * normScale) || 1
          let robotScale = (0.42 * viewHeight) / modelH
          const copyEl = document.querySelector('.hero-copy')
          const copyLeft = copyEl ? copyEl.getBoundingClientRect().left : 0
          const sideBySide = copyLeft > window.innerWidth * 0.45
          if (sideBySide) {
            const leftWorld = -viewWidth / 2
            const cardLeftWorld = (copyLeft - window.innerWidth / 2) * (viewWidth / window.innerWidth)
            const freeWidth = cardLeftWorld - leftWorld
            // The wave and dance clips swing the arms well past the rest pose, so the
            // static bounding box understates the on-screen width; allow for that.
            robotScale = Math.min(robotScale, (freeWidth * 0.92) / (modelW * 1.6))
            wrapper.position.x = leftWorld + freeWidth * 0.56
          }
          wrapper.scale.setScalar(robotScale)
          wrapper.rotation.y = 0.5
          scene.add(wrapper)

          // Dedicated hero light: a soft warm-gold spotlight trained on the robot
          // plus a faint golden glow hugging it. Fixed, like the robot itself.
          const robotSpot = new THREE.SpotLight(0xFFE3A3, 110, 25, Math.PI / 7, 0.6, 1.4)
          robotSpot.position.set(isMobile ? 0.5 : -1.6, isMobile ? 5.2 : 4.2, 6.2)
          robotSpot.target = wrapper
          scene.add(robotSpot)

          const robotGlow = new THREE.PointLight(0xF5D77F, 14, 7, 1.6)
          robotGlow.position.set(isMobile ? -1.2 : -4.2, isMobile ? 3.1 : 1.1, isMobile ? 2.4 : 2.1)
          scene.add(robotGlow)

          // Sequence its built-in clips: wave, dance, thumbs up, looping
          if (gltf.animations && gltf.animations.length > 0) {
            robotMixer = new THREE.AnimationMixer(model)
            const picks = ['wave', 'dance', 'thumbsup']
            const seq = picks
              .map((p) => gltf.animations.find((c) => c.name.toLowerCase().includes(p)))
              .filter(Boolean)
            if (seq.length === 0) seq.push(gltf.animations[0])
            let clipIdx = 0
            let currentAction = null
            const playNext = () => {
              const next = robotMixer.clipAction(seq[clipIdx])
              next.reset()
              next.setLoop(THREE.LoopOnce, 1)
              next.clampWhenFinished = true
              next.play()
              if (currentAction) currentAction.crossFadeTo(next, 0.35, false)
              currentAction = next
            }
            playNext()
            robotMixer.addEventListener('finished', () => {
              clipIdx = (clipIdx + 1) % seq.length
              playNext()
            })
          }

          // Fully fixed: no float, drift, tilt or rotation - upright, front-facing,
          // only the built-in animation clips play

        },
        undefined,
        (err) => {
          console.warn('Could not load /animated-robot.glb, keeping astronauts only:', err)
        }
      )

      // Star Field (Golden and Purple Stardust)
      const starCount = 1400
      const pos = new Float32Array(starCount * 3)
      for (let i = 0; i < starCount; i++) {
        const r = 5 + Math.random() * 20
        const theta = Math.random() * Math.PI * 2
        const phi = Math.acos(2 * Math.random() - 1)
        pos[i * 3] = r * Math.sin(phi) * Math.cos(theta)
        pos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
        pos[i * 3 + 2] = r * Math.cos(phi) - 3
      }
      const sg = new THREE.BufferGeometry()
      sg.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      particles = new THREE.Points(
        sg,
        new THREE.PointsMaterial({ color: 0xFFF2A6, size: 0.024, transparent: true, opacity: 0.8, sizeAttenuation: true })
      )
      scene.add(particles)

      // Lighting: Warm Gold & Royal Purple Radiance
      scene.add(new THREE.AmbientLight(0x27113A, 2.2))
      const keyLight = new THREE.PointLight(0xFFF2A6, 50, 45)
      keyLight.position.set(5, 5, 8)
      scene.add(keyLight)

      const rimLight = new THREE.PointLight(0xF5D77F, 40, 40)
      rimLight.position.set(-6, -4, 5)
      scene.add(rimLight)

      const violetLight = new THREE.PointLight(0x4D1D64, 45, 40)
      violetLight.position.set(0, -6, 4)
      scene.add(violetLight)

      // ── Legibility guard ───────────────────────────────────────
      // This canvas is a fixed backdrop that sits behind every section, so without
      // this a bright gold robot would show through the copy further down the page
      // and swallow the headings. The scene is full strength inside the hero and
      // eases down to a faint glow as the hero scrolls out, so no text ever loses
      // contrast. Measured at 1440x900 and 1920x1080 across every home section.
      const canvasEl = renderer.domElement
      let heroHeight = window.innerHeight
      const measureHero = () => {
        const heroEl = document.querySelector('.hero')
        heroHeight = heroEl ? heroEl.offsetHeight : window.innerHeight
      }
      measureHero()
      let appliedFade = -1

      const handleResize = () => {
        renderer.setSize(window.innerWidth, window.innerHeight, false)
        camera.aspect = window.innerWidth / window.innerHeight
        camera.updateProjectionMatrix()
        measureHero()
      }
      window.addEventListener('resize', handleResize)

      let animId

      const render = (t) => {
        animId = requestAnimationFrame(render)

        scrollVelocity += (targetVelocity - scrollVelocity) * 0.15
        targetVelocity *= 0.88

        const rotMultiplier = 1 + Math.abs(scrollVelocity * 2.5)

        // 1 inside the hero, easing to 0.06 once the hero has scrolled away.
        const fadeT = Math.min(1, Math.max(0, (scrollYCurrent - heroHeight * 0.3) / (heroHeight * 0.45)))
        const fade = 1 - 0.94 * fadeT
        if (Math.abs(fade - appliedFade) > 0.004) {
          canvasEl.style.opacity = fade.toFixed(3)
          appliedFade = fade
        }

        camera.position.x += (mouseX * 0.35 - camera.position.x) * 0.04
        camera.position.y += (-mouseY * 0.25 - camera.position.y) * 0.04
        camera.lookAt(0, 0, 0)

        if (robotMixer) robotMixer.update(0.016 * rotMultiplier)

        particles.rotation.y += 0.0006 * rotMultiplier
        renderer.render(scene, camera)
      }
      render(0)

      return () => {
        cancelAnimationFrame(animId)
        window.removeEventListener('scroll', handleScroll)
        window.removeEventListener('pointermove', handleMouseMove)
        window.removeEventListener('resize', handleResize)
        renderer.dispose()
      }
    } catch (err) {
      console.warn('3D initialization failed:', err)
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
      <div className="progress" id="progress-bar"></div>

      {/* ── Persistent 3D Viewport (Hidden on pass page to prevent any visual obstruction) ── */}
      {currentPage !== 'pass' && (
        <div id="webgl-container">
          <canvas ref={canvasRef} className="hero-canvas" aria-label="3D Strategic Universe Canvas" />
        </div>
      )}

      {/* ── Header ───────────────────────────────────────────── */}
      <header className="topbar">
        <a className="brand" href="#home" onClick={(e) => { e.preventDefault(); navigateTo('home') }}>
          <img
            src="/yukti-logo.webp"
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
            href="#home"
            className={currentPage === 'home' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('home') }}
          >
            Home Confluence
          </a>
          <a
            href="#management"
            className={currentPage === 'management' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('management') }}
          >
            Management Events
          </a>
          <a
            href="#cultural"
            className={currentPage === 'cultural' ? 'active-nav-link' : ''}
            onClick={(e) => { e.preventDefault(); navigateTo('cultural') }}
          >
            Cultural Events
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
              Join Confluence
            </button>
          )}
        </nav>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', position: 'relative' }}>
          {/* Notification Bell */}
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setNotifOpen(!notifOpen)}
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
              {notifications.length > 0 && (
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
                  {notifications.length}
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: 'min(360px, calc(100vh - 140px))', overflowY: 'auto' }}>
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={primaryLink(n) ? () => openNotification(primaryLink(n)) : undefined}
                        onKeyDown={primaryLink(n) ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openNotification(primaryLink(n)) } } : undefined}
                        role={primaryLink(n) ? 'link' : undefined}
                        tabIndex={primaryLink(n) ? 0 : undefined}
                        style={{ padding: '8px 10px', borderRadius: '8px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(197,155,60,0.15)', cursor: primaryLink(n) ? 'pointer' : 'default' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '3px' }}>
                          <strong style={{ color: '#F5D77F', fontSize: '0.8rem' }}>{n.title}</strong>
                          <span style={{ color: '#94a3b8', fontSize: '0.68rem' }}>{n.time}</span>
                        </div>
                        <p style={{ color: '#cbd5e1', fontSize: '0.76rem', margin: 0, lineHeight: 1.4 }}>{n.message}</p>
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
                                {l.label} →
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <button className="btn topbar-cta-btn" onClick={() => navigateTo('portal')}>
            Join Confluence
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
      <Suspense fallback={<div style={{ minHeight: '100vh' }} aria-hidden="true" />}>
      {currentPage === 'home' && (
        <SEOHead
          path="/"
        />
      )}

      {currentPage === 'management' && (
        <>
          <SEOHead
            title="Management Events & National Flagship Arenas"
            description="Explore the 11 management events at YUKTI '27, TSM Madurai: Fintorum, The Apex Manager, Emporia, Roster Edge, Datavista, Founder Sandbox, Mindjack, Bizz-Quiz, Optimize, Pivot or Perish and IPL Auction, plus the Hackathon for engineering students."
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
            title="Cultural Confluence & Artistic Spectacles"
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

      {currentPage === 'portal' && REGISTRATION_OPEN && (
        <>
          <SEOHead
            title="Registration Portal — Delegate Passes & Arena Entry"
            description="Register your delegation and team for YUKTI '27 at Thiagarajar School of Management (TSM), Madurai."
            path="/register"
          />
          <RegistrationPortalPage
            onBackToHome={() => navigateTo('home')}
            onOpenPass={() => navigateTo('pass')}
            onReceiptModalToggle={(open) => setHideGlobalFooter(open)}
          />
        </>
      )}

      {currentPage === 'pass' && (
        <DelegatePassPage
          onBackToHome={() => navigateTo('home')}
        />
      )}

      {['volunteer', 'supervisor', 'finance', 'admin', 'spot'].includes(currentPage) && (
        <OperationsPortalPage mode={currentPage} navigateTo={navigateTo} />
      )}

      {currentPage === 'login' && (
        <LoginPage navigateTo={navigateTo} onAuthChange={setUserSession} />
      )}

      {currentPage === 'console' && <AdminConsolePage />}

      {currentPage === 'sponsors' && (
        <>
          <SEOHead
            title="Sponsors & Corporate Partners"
            description="Corporate partners, sponsors, and supporters of YUKTI at Thiagarajar School of Management (TSM), Madurai."
            path="/sponsors"
          />
          <Yukti26SponsorsPage
            onBackToHome={() => navigateTo('home')}
            onOpenRegister={() => navigateTo('portal')}
          />
        </>
      )}

      {/* ── 404 UNIVERSAL NOT FOUND PAGE ── */}
      {currentPage === '404' && (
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
                  <div className="theme-super-title">INTANGIBLES</div>
                  <div className="theme-tagline-text mono">INFINITE POSSIBILITIES</div>
                </div>
              </div>

              <div className="theme-headline-badge mono">
                29th Edition · Pan-India Management & Cultural Fest
              </div>

              <div className="hero-prize" role="note" aria-label="Total prize pool: rupees three lakh fifty thousand">
                <div className="hero-prize-label mono">Total prize pool</div>
                <div className="hero-prize-figure"><span className="hero-prize-currency">₹</span>3,50,000</div>
                <div className="hero-prize-foot mono">Across 22 arenas · 12 management · 10 cultural</div>
              </div>

              <p className="hero-sub">
                Exploring the human-AI nexus, celebrating the core values of innovation and creativity. Where logic meets magic and human intuition collaborates with artificial intelligence.
              </p>

              {/* Primary Call-to-Action Buttons */}
              <div className="hero-actions">
                <button className="btn" onClick={() => navigateTo('portal')}>
                  Register for YUKTI ’27
                </button>
                <button className="btn ghost" onClick={() => navigateTo('management')}>
                  Management Tracks (11)
                </button>
                <button className="btn ghost" onClick={() => navigateTo('cultural')}>
                  Cultural Tracks (10)
                </button>
              </div>

              <div className="hero-meta">
                <div><span className="mono">Theme</span><strong>INTANGIBLES</strong></div>
                <div><span className="mono">Dates</span><strong>{SITE_CONFIG.dates}</strong></div>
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
                    Participants immerse themselves across 22 distinct flagship events spanning quantitative corporate problem-solving, a 24-hour AI Hackathon, and vibrant stage spectacles. Whether negotiating cross-border equity mergers, restructuring distressed supply chains under real-time simulated market shocks, or commanding the national proscenium stage, YUKTI ’27 delivers unparalleled collegiate excellence, verified academic certification, and high-visibility corporate recruitment networking.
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
              <span className="mono gold">Legacy of Trust · Corporate Partners & Supporters</span>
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
                  <p>8 intense trials testing operational stress, quant valuation, brand resurgence, human systems, and best manager leadership.</p>
                </div>
                <div className="portal-card-foot">
                  <span>Explore 8 Arenas & Rulebooks</span>
                </div>
              </div>

              <div className="home-arena-portal-card" onClick={() => navigateTo('cultural')}>
                <div className="portal-card-top">
                  <span className="mono gold">TRACK DOMAIN 02</span>
                  <h3>Cultural Confluence</h3>
                  <p>5 creative arenas spanning runway haute couture, battle of the bands, photojournalism, thematic dance, and street drama.</p>
                </div>
                <div className="portal-card-foot">
                  <span>Explore 10 Cultural Events</span>
                </div>
              </div>
            </div>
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
      </Suspense>

      {currentPage !== 'pass' && !hideGlobalFooter && (
        <footer className="site-footer creative-footer">
          <div className="footer-top-row">
            <div className="footer-brand-col">
              <div className="footer-dual-logos">
                <div className="footer-logo-ring">
                  <img src="/yukti-logo.webp" alt="YUKTI ’27 Logo" className="footer-yukti-logo" loading="lazy" width="56" height="56" />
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
                <a href="/events/management" onClick={(e) => { e.preventDefault(); navigateTo('management') }}>Management Arenas (11)</a>
                <a href="/events/cultural" onClick={(e) => { e.preventDefault(); navigateTo('cultural') }}>Cultural Confluence (10)</a>
                {REGISTRATION_OPEN ? (
                  <a href="/register" onClick={(e) => { e.preventDefault(); navigateTo('portal') }}>Registration Portal</a>
                ) : (
                  /* No href while the portal is hidden: middle-click, long-press and
                     "open in new tab" have nothing to follow. */
                  <span className="footer-link-inert" aria-disabled="true">Registration Portal</span>
                )}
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

            {modalData.rounds && modalData.rounds.length > 0 && (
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

            {modalData.type === 'cul' && (
              <div style={{ marginTop: '12px', fontSize: '0.8rem', color: '#b6a8cb' }}>
                <span className="mono" style={{ fontSize: '0.72rem' }}>Food Coupon: </span>Complimentary ₹50 food coupon for every registered participant (single use only).
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'center', marginTop: '22px', borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '15px' }}>
              <span className="tba">
                {modalData.prizes ? `${modalData.prizes} · ` : ''}{modalData.fee || 'Fee TBA'}
              </span>
            </div>
          </div>
        </div>
      )}
      {/* Hidden OpenRouter AI Chatbot Provision (bottom-right) */}
      <OpenRouterChat />
    </>
  )
                  }
