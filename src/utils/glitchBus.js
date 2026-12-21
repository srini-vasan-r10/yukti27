/**
 * One channel for the site-wide glitch burst.
 *
 * The page-wide overlay starts the burst on load and repeats it; every
 * hackathon mention listens here so the words scramble on the same beat,
 * without the mentions having to know about the overlay.
 */
const listeners = new Set()

export function onGlitchBurst(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function emitGlitchBurst() {
  listeners.forEach((fn) => {
    try {
      fn()
    } catch {
      /* a listener must never break the burst */
    }
  })
}
