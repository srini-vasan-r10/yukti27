import React, { useEffect, useRef, useState } from 'react'
import { loadNotifications } from '../utils/notificationsStore'

/**
 * The live half of an announcement.
 *
 * The bell waits for a click. This is the part that finds you: while a tab is
 * open and visible it re-reads the bell once a minute, and when a notice it
 * has never seen appears it comes up in the corner with the same words. It
 * never fires for notices that were already there when the tab opened, so a
 * first visit is not a wall of cards.
 *
 * Same card treatment as the bell: gold hairline on the dark ground, the site's
 * own type scale, one close button. Nothing is invented, and nothing moves.
 */
const SEEN_KEY = 'yukti_notices_seen'
const POLL_MS = 60000

const readSeen = () => {
  try {
    const raw = localStorage.getItem(SEEN_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const writeSeen = (ids) => {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-200)))
  } catch {
    /* private mode: the tab simply forgets between visits */
  }
}

const linkHref = (notice) => {
  const first = notice && notice.links && notice.links[0]
  const raw = String((first && first.href) || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) return raw
  return raw.startsWith('/') ? raw : `/${raw}`
}

export default function AnnouncementToast() {
  const [notice, setNotice] = useState(null)
  const seen = useRef(null)

  useEffect(() => {
    if (seen.current === null) seen.current = readSeen()
    let stopped = false

    const check = async () => {
      if (document.visibilityState !== 'visible') return
      const rows = await loadNotifications()
      if (stopped || !Array.isArray(rows) || rows.length === 0) return
      const ids = rows.map((row) => String(row.id))
      const fresh = rows.find((row) => !seen.current.includes(String(row.id)))
      seen.current = Array.from(new Set([...seen.current, ...ids]))
      writeSeen(seen.current)
      if (fresh) setNotice(fresh)
    }

    check()
    const timer = setInterval(check, POLL_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      stopped = true
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(null), 14000)
    return () => clearTimeout(timer)
  }, [notice])

  if (!notice) return null
  const href = linkHref(notice)

  return (
    <div className="notice-toast" role="status" aria-live="polite">
      <div className="notice-toast-kicker">YUKTI &rsquo;27</div>
      <button type="button" className="notice-toast-close" aria-label="Close" onClick={() => setNotice(null)}>
        ×
      </button>
      <div className="notice-toast-title">{notice.title}</div>
      {notice.message && <p className="notice-toast-body">{notice.message}</p>}
      {href && (
        <a className="notice-toast-link" href={href} onClick={() => setNotice(null)}>
          {(notice.links[0] && notice.links[0].label) || 'Read it on the site'}
        </a>
      )}
      <style>{`
        .notice-toast {
          position: fixed; right: 22px; bottom: 22px; z-index: 90; width: min(340px, calc(100vw - 32px));
          padding: 18px 20px 16px; border-radius: 16px; border: 1px solid rgba(197,155,60,0.45);
          background: rgba(20,11,34,0.94); backdrop-filter: blur(14px);
          box-shadow: 0 18px 48px rgba(0,0,0,0.45);
          animation: notice-toast-in 420ms cubic-bezier(0.22,1,0.36,1) both;
        }
        .notice-toast-kicker {
          font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 0.62rem; letter-spacing: 0.18em;
          text-transform: uppercase; color: #c59b3c; margin-bottom: 8px;
        }
        .notice-toast-title { font-family: 'Space Grotesk', sans-serif; font-size: 1rem; line-height: 1.3; color: #f4eefb; padding-right: 22px; }
        .notice-toast-body { margin: 8px 0 0; font-size: 0.82rem; line-height: 1.5; color: #b9aecb; }
        .notice-toast-link {
          display: inline-block; margin-top: 12px; font-size: 0.78rem; letter-spacing: 0.04em;
          color: #f5d77f; text-decoration: none; border-bottom: 1px solid rgba(245,215,127,0.4);
        }
        .notice-toast-close {
          position: absolute; top: 8px; right: 10px; background: none; border: none; cursor: pointer;
          color: #8b7fa3; font-size: 1.1rem; line-height: 1; padding: 4px;
        }
        @keyframes notice-toast-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: none; } }
        @media (max-width: 520px) { .notice-toast { right: 12px; left: 12px; bottom: 12px; width: auto; } }
        @media (prefers-reduced-motion: reduce) { .notice-toast { animation: none; } }
      `}</style>
    </div>
  )
}
