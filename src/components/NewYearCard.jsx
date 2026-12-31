import React, { useEffect, useState } from 'react'
import '../styles/new-year.css'
import { isNewYearShowing } from '../utils/newYear'

/**
 * The New Year card.
 *
 * One small card in the hero for 1 January only: the words, and a small × to
 * put it away. It is drawn twice in the hero - once in the left column on a
 * laptop, once in the stack under the hero card on a phone - and only one of the
 * two is ever on screen; the stylesheet decides which. Both read the same
 * dismissal, so closing it anywhere closes it.
 *
 * The window is checked on the clock, not at build time: a tab that is already
 * open at midnight gets the card within half a minute, and a tab left open past
 * midnight on the 1st loses it the same way, with no reload and no deploy.
 */
const DISMISS_KEY = 'yk27.newyear.dismissed'
const DISMISS_EVENT = 'yk27:newyear-dismissed'
const CHECK_MS = 30000

const readDismissed = () => {
  try {
    return localStorage.getItem(DISMISS_KEY) === '2027'
  } catch {
    return false
  }
}

const writeDismissed = () => {
  try {
    localStorage.setItem(DISMISS_KEY, '2027')
  } catch {
    /* private mode: the card simply comes back next visit */
  }
  window.dispatchEvent(new Event(DISMISS_EVENT))
}

export default function NewYearCard({ placement = 'column' }) {
  const [showing, setShowing] = useState(() => isNewYearShowing())
  const [dismissed, setDismissed] = useState(readDismissed)

  // Watch the clock so the card arrives at midnight on a page that is already
  // open, and leaves when the day is over.
  useEffect(() => {
    const check = () => setShowing(isNewYearShowing())
    const timer = setInterval(check, CHECK_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  // The × in the other placement closes this one too.
  useEffect(() => {
    const onDismiss = () => setDismissed(true)
    window.addEventListener(DISMISS_EVENT, onDismiss)
    return () => window.removeEventListener(DISMISS_EVENT, onDismiss)
  }, [])

  // Outside the window it is not there at all, so the hero is exactly what it
  // was before this existed.
  if (!showing) return null

  // Dismissed, it keeps its slot and gives up its ink: the crest and the clock
  // in the left column are centred as a group, and pulling the card out of the
  // flow would slide them down the screen under the visitor's cursor.
  return (
    <aside
      className={`ny-card ny-card--${placement}${dismissed ? ' is-dismissed' : ''}`}
      aria-label="A New Year note from YUKTI ’27"
      aria-hidden={dismissed || undefined}
    >
      <button
        type="button"
        className="ny-card-close"
        aria-label="Close the New Year note"
        onClick={() => {
          writeDismissed()
          setDismissed(true)
        }}
      >
        ×
      </button>
      <p className="ny-card-title">Happy New Year from YUKTI ’27</p>
      <p className="ny-card-line">See you on 28 January.</p>
    </aside>
  )
}
