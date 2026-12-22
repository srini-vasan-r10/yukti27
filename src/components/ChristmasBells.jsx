import { useEffect } from 'react'

/**
 * A single sleigh-bell jingle when the pointer lands on something you can use.
 *
 * The rule the edition asked for: it rings once per hover enter on interactive
 * things (nav links, buttons, cards, footer links, the sleigh), never on plain
 * text, never on load, and never as a background loop. Touch screens have no
 * hover, so there a tap on the same elements rings it instead.
 *
 * Nothing is fetched or created until the visitor first touches the page: the
 * audio context and the sample both wait for that first interaction, so the
 * first paint is untouched and no browser ever logs an autoplay refusal.
 *
 * Visitors who ask for reduced motion get no listeners at all, so no sound.
 *
 * The sample and its licence are in public/audio/XMAS-BELL-SAMPLE.md.
 */

// What counts as interactive. Plain paragraphs and headings are not in here on
// purpose, and neither are inputs: typing should not ring.
const INTERACTIVE = [
  'a[href]',
  'button',
  '[role="button"]',
  'summary',
  '.home-arena-portal-card',
  '.portal-card',
  '.why-card',
  '.mgmt-detail-card',
  '.blueprint-sponsor-card',
  '.marquee-sponsor-tile',
  '.footer-map-card',
  '.event-card',
  '.reg-event',
  '.xmas-sleigh',
].join(',')

const SAMPLE_OGG = '/audio/xmas-bell.ogg'
const SAMPLE_MP3 = '/audio/xmas-bell.mp3'

const VOLUME = 0.3 // through the gain node, per the brief (0.25 - 0.35)
const MIN_GAP_MS = 300 // hard floor between any two rings
const SAME_ELEMENT_MS = 700 // re-entering the same element inside this stays quiet
const SLEIGH_RECT_MS = 200 // how often the sleigh's box is re-measured

export default function ChristmasBells() {
  useEffect(() => {
    if (typeof window === 'undefined') return

    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduceQuery.matches) return

    let ctx = null
    let master = null
    let buffer = null
    let loading = false
    let disposed = false

    let lastRingAt = 0
    let lastElement = null
    let lastElementAt = 0
    let sleighEl = null
    let sleighRect = null
    let sleighRectAt = 0

    /* ── the audio graph, built once, on the first interaction ─────────── */
    const ensureGraph = () => {
      if (ctx || disposed) return
      const Ctor = window.AudioContext || window.webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = VOLUME
      master.connect(ctx.destination)
      loadSample()
    }

    const decode = (data) => {
      const done = (buf) => {
        if (disposed) return
        buffer = buf
      }
      const fail = () => {
        // Ogg Vorbis is missing on older Safari; the mp3 is the fallback.
        fetch(SAMPLE_MP3)
          .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('mp3 missing'))))
          .then((b) => ctx.decodeAudioData(b))
          .then(done)
          .catch(() => {})
      }
      ctx.decodeAudioData(data).then(done).catch(fail)
    }

    const loadSample = () => {
      if (loading || buffer || disposed) return
      loading = true
      fetch(SAMPLE_OGG)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error('ogg missing'))))
        .then(decode)
        .catch(() => {
          loading = false
          if (ctx) decode(new ArrayBuffer(0))
        })
    }

    const ring = (element) => {
      if (disposed) return
      const now = performance.now()
      if (now - lastRingAt < MIN_GAP_MS) return
      if (element && element === lastElement && now - lastElementAt < SAME_ELEMENT_MS) return

      // First interaction: build the graph, then ring as soon as it is ready.
      ensureGraph()
      if (!ctx || !master) return

      if (ctx.state === 'suspended') ctx.resume().catch(() => {})

      lastRingAt = now
      lastElement = element || null
      lastElementAt = now

      const play = () => {
        if (disposed || !buffer || !ctx || !master) return
        const source = ctx.createBufferSource()
        source.buffer = buffer
        // A few percent either way, so a run of hovers is not the same hit.
        source.playbackRate.value = 0.97 + Math.random() * 0.06
        source.connect(master)
        source.start()
      }

      if (buffer) {
        play()
        return
      }
      // Still loading: the visitor's first hover should still make a sound, so
      // wait for the decode instead of swallowing it.
      loading = true
      const started = performance.now()
      const waitForBuffer = () => {
        if (disposed) return
        if (buffer) {
          play()
          return
        }
        if (performance.now() - started > 4000) return
        window.setTimeout(waitForBuffer, 40)
      }
      waitForBuffer()
    }

    /* ── hover ─────────────────────────────────────────────────────────── */
    const interactiveFrom = (target) => {
      if (!target || target.nodeType !== 1) return null
      return target.closest(INTERACTIVE)
    }

    const onPointerOver = (event) => {
      if (event.pointerType === 'touch') return
      const el = interactiveFrom(event.target)
      if (!el) return
      // The sleigh is pointer-events:none, so this never fires for it; the
      // pointer-move check below covers that one.
      ring(el)
    }

    /* ── touch: no hover, so a tap rings it ────────────────────────────── */
    const onPointerDown = (event) => {
      const el = interactiveFrom(event.target)
      if (!el) {
        ensureGraph()
        return
      }
      if (event.pointerType === 'touch' || event.pointerType === 'pen') {
        // No hover on these, so the tap itself rings.
        ring(el)
      } else {
        // A mouse press is the gesture that unlocks audio, nothing more: the
        // hover that preceded it already rang.
        ensureGraph()
      }
    }

    /* ── keyboard and wheel unlock the audio context without ringing ───── */
    const onUnlock = () => ensureGraph()

    /* ── the sleigh has pointer-events:none, so watch its box instead ──── */
    const onPointerMove = (event) => {
      const now = performance.now()
      if (!sleighEl || !sleighEl.isConnected) sleighEl = document.querySelector('.xmas-sleigh')
      if (!sleighEl) return
      if (!sleighRect || now - sleighRectAt > SLEIGH_RECT_MS) {
        sleighRect = sleighEl.getBoundingClientRect()
        sleighRectAt = now
      }
      const rect = sleighRect
      if (!rect || !rect.width || !rect.height) return
      const { clientX: x, clientY: y } = event
      if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) return
      ring(sleighEl)
    }

    const onReduceChange = () => {
      if (reduceQuery.matches) teardown()
    }

    const teardown = () => {
      disposed = true
      window.removeEventListener('pointerover', onPointerOver, true)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointermove', onPointerMove, true)
      window.removeEventListener('keydown', onUnlock, true)
      window.removeEventListener('wheel', onUnlock, true)
      window.removeEventListener('touchstart', onUnlock, true)
      reduceQuery.removeEventListener?.('change', onReduceChange)
      if (ctx) ctx.close().catch(() => {})
      ctx = null
      master = null
      buffer = null
    }

    window.addEventListener('pointerover', onPointerOver, { capture: true, passive: true })
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true })
    window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true })
    window.addEventListener('keydown', onUnlock, { capture: true, passive: true })
    window.addEventListener('wheel', onUnlock, { capture: true, passive: true })
    window.addEventListener('touchstart', onUnlock, { capture: true, passive: true })
    reduceQuery.addEventListener?.('change', onReduceChange)

    return teardown
  }, [])

  return null
}
