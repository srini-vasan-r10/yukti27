import React, { useEffect, useRef, useState } from 'react'

/**
 * The hologram on the left of the hero, where the humanoid robot used to stand.
 *
 * The clip is a glowing figure on black, so it is blended with `screen`: black
 * adds nothing to the starfield behind it and the figure reads as light rather
 * than as a video box. Nothing is downloaded until the hero is on screen, a
 * still paints first, and a visitor who asks for less motion gets the still.
 */
export default function HeroHologram() {
  const videoRef = useRef(null)
  const [playable, setPlayable] = useState(false)

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    if (reduced?.matches) return undefined

    const node = videoRef.current
    if (!node) return undefined
    setPlayable(true)

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) node.play().catch(() => {})
          else node.pause()
        }
      },
      { threshold: 0.1 },
    )
    observer.observe(node)

    const onChange = () => {
      if (reduced?.matches) {
        node.pause()
        setPlayable(false)
      }
    }
    reduced?.addEventListener?.('change', onChange)
    return () => {
      observer.disconnect()
      reduced?.removeEventListener?.('change', onChange)
    }
  }, [])

  return (
    <div className="hero-hologram" aria-hidden="true">
      <img className="hero-hologram-poster" src="/sumukha-hologram-poster.jpg" alt="" />
      <video
        ref={videoRef}
        className="hero-hologram-video"
        style={{ opacity: playable ? 1 : 0 }}
        src="/sumukha-hologram.mp4"
        muted
        loop
        playsInline
        preload="none"
        tabIndex={-1}
      />
    </div>
  )
}
