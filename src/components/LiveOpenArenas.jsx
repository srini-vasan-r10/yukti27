import React, { useEffect, useState } from 'react'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../utils/supabaseConfig'

/**
 * A live number, read from the project's public database.
 *
 * What it can show and what it cannot: the publishable key the site ships can
 * read public.events and can read nothing else. A live "teams registered" count
 * is therefore not possible from the browser - public.registrations answers
 * 401 with "permission denied for table registrations" - so this shows the
 * number of arenas currently open for registration, which is a real read that
 * actually works, and says nothing about teams. To put a team count here the
 * committee has to expose it (a public view or a SECURITY DEFINER function that
 * returns one integer); the moment that exists this component reads it.
 *
 * It refreshes on its own every minute while the page is visible. If the read
 * fails it renders nothing at all rather than a stale or invented number.
 */

const REFRESH_MS = 60000

export default function LiveOpenArenas() {
  const [count, setCount] = useState(null)
  const [state, setState] = useState('loading')

  useEffect(() => {
    let cancelled = false
    let timer = null

    const load = async () => {
      try {
        const res = await fetch(
          SUPABASE_URL + '/rest/v1/events?select=id&archived=eq.false',
          {
            headers: {
              apikey: SUPABASE_ANON_KEY,
              Authorization: 'Bearer ' + SUPABASE_ANON_KEY,
              Prefer: 'count=exact',
              Range: '0-0',
            },
          }
        )
        if (!res.ok) throw new Error('read failed')
        const range = res.headers.get('content-range') || ''
        const total = parseInt(range.split('/')[1], 10)
        if (cancelled) return
        if (Number.isFinite(total)) {
          setCount(total)
          setState('ok')
        } else {
          setState('error')
        }
      } catch (e) {
        if (!cancelled) setState('error')
      }
    }

    const tick = () => {
      if (document.visibilityState === 'hidden') return
      load()
    }

    load()
    timer = window.setInterval(tick, REFRESH_MS)
    return () => {
      cancelled = true
      if (timer) window.clearInterval(timer)
    }
  }, [])

  if (state !== 'ok' || count === null) return null

  return (
    <div className="live-open mono" title="Read from the project database just now, and refreshed every minute">
      <span className="live-dot" aria-hidden="true" />
      {count} arenas open for registration
    </div>
  )
}
