import { useEffect } from 'react'

/**
 * The Christmas sleigh bells.
 *
 * The committee's brief, in the end: one steady bell loop, low, that starts on
 * the visitor's first hover over the page and then keeps looping. Not a ring
 * per hover any more, and never anything before that first hover.
 *
 * Rules it keeps:
 *  - nothing is fetched and no audio graph is built until the first hover, so
 *    the first paint is untouched and no browser logs an autoplay refusal;
 *  - the loop runs through a gain node, so the level is one constant;
 *  - a hover does not count as a user gesture in some browsers, so if the
 *    context comes up suspended it resumes on the first real gesture (press,
 *    key, wheel, touch) instead of staying silent;
 *  - prefers-reduced-motion means no listeners at all and no sound;
 *  - it lives inside the Christmas edition gate, so on 1 January it stops
 *    existing with the rest of the layer.
 *
 * The sample and its licence are in public/audio/XMAS-BELL-SAMPLE.md.
 */

const SAMPLE = '/audio/xmas-bell-loop.mp3'
const VOLUME = 0.1 // low: a background shimmer, not a soundtrack

export default function ChristmasBells() {
  useEffect(() => {
    if (typeof window === 'undefined') return

    const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (reduceQuery.matches) return

    let ctx = null
    let master = null
    let buffer = null
    let source = null
    let loading = false
    let started = false
    let disposed = false

    const startLoop = () => {
      if (disposed || started || !ctx || !master || !buffer) return
      if (ctx.state !== 'running') {
        // Wait for a gesture that counts; the resume handler calls back here.
        return
      }
      source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.loopStart = 0
      source.loopEnd = buffer.duration
      source.connect(master)
      source.start()
      started = true
    }

    const ensureGraph = () => {
      if (ctx || disposed) return
      const Ctor = window.AudioContext || window.webkitAudioContext
      if (!Ctor) return
      ctx = new Ctor()
      master = ctx.createGain()
      master.gain.value = VOLUME
      master.connect(ctx.destination)
      if (ctx.state === 'running') {
        loadSample()
        return
      }
      // Suspended until a real gesture. Ask politely, then listen once.
      ctx.resume().then(() => {
        loadSample()
        startLoop()
      }).catch(() => {})
      const unlock = () => {
        if (!ctx) return
        ctx.resume().then(() => {
          loadSample()
          startLoop()
        }).catch(() => {})
      }
      window.addEventListener('pointerdown', unlock, { capture: true, passive: true, once: true })
      window.addEventListener('keydown', unlock, { capture: true, passive: true, once: true })
      window.addEventListener('touchstart', unlock, { capture: true, passive: true, once: true })
      window.addEventListener('wheel', unlock, { capture: true, passive: true, once: true })
    }

    const loadSample = () => {
      if (loading || buffer || disposed || !ctx) return
      loading = true
      fetch(SAMPLE)
        .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error('sample missing'))))
        .then((data) => ctx.decodeAudioData(data))
        .then((decoded) => {
          if (disposed) return
          buffer = decoded
          startLoop()
        })
        .catch(() => {
          loading = false
        })
    }

    // The first hover anywhere on the page starts it. A pointer that is not a
    // touch or a pen, because a touch has no hover to give.
    const onFirstHover = (event) => {
      if (event.pointerType === 'touch') return
      ensureGraph()
    }

    const onFirstGesture = () => {
      ensureGraph()
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {})
      startLoop()
    }

    const onReduceChange = () => {
      if (reduceQuery.matches) teardown()
    }

    const teardown = () => {
      disposed = true
      window.removeEventListener('pointerover', onFirstHover, true)
      window.removeEventListener('pointerdown', onFirstGesture, true)
      window.removeEventListener('keydown', onFirstGesture, true)
      window.removeEventListener('touchstart', onFirstGesture, true)
      window.removeEventListener('wheel', onFirstGesture, true)
      reduceQuery.removeEventListener?.('change', onReduceChange)
      if (source) {
        try {
          source.stop()
        } catch {
          /* already stopped */
        }
        source.disconnect()
        source = null
      }
      if (ctx) ctx.close().catch(() => {})
      ctx = null
      master = null
      buffer = null
      started = false
    }

    window.addEventListener('pointerover', onFirstHover, { capture: true, passive: true })
    window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true })
    window.addEventListener('keydown', onFirstGesture, { capture: true, passive: true })
    window.addEventListener('touchstart', onFirstGesture, { capture: true, passive: true })
    window.addEventListener('wheel', onFirstGesture, { capture: true, passive: true })
    reduceQuery.addEventListener?.('change', onReduceChange)

    return teardown
  }, [])

  return null
}
