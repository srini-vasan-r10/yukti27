import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'

/**
 * Command palette: Cmd/Ctrl-K on a keyboard, a long press on a phone.
 *
 * It only ever does things the page can already do - go to a page, jump to a
 * section, open an arena - so nothing here can reach anything the nav does not.
 * The long press ignores anything you were about to tap instead: links,
 * buttons, fields and anything already selecting text.
 */

const LONG_PRESS_MS = 550

// Which key actually opens this on the machine in front of you. Mac says Cmd,
// everything else says Ctrl.
export function paletteKeyLabel() {
  if (typeof navigator === 'undefined') return 'Ctrl K'
  const p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ''
  return /mac|iphone|ipad|ipod/i.test(p) ? '\u2318K' : 'Ctrl K'
}

export default function CommandPalette({ onNavigate, arenas = [] }) {
  const [open, setOpen] = useState(false)
  const keyLabel = useMemo(() => paletteKeyLabel(), [])
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef(null)
  const pressTimer = useRef(null)
  const pressStart = useRef(null)

  const commands = useMemo(() => {
    const pages = [
      { id: 'page-home', label: 'Home', hint: 'Page', run: () => onNavigate && onNavigate('home') },
      { id: 'page-man', label: 'Management Events', hint: 'Page', run: () => onNavigate && onNavigate('management') },
      { id: 'page-cul', label: 'Cultural Events', hint: 'Page', run: () => onNavigate && onNavigate('cultural') },
      { id: 'page-portal', label: 'Register for YUKTI 27', hint: 'Page', run: () => onNavigate && onNavigate('portal') },
      { id: 'page-sponsors', label: 'Sponsors', hint: 'Page', run: () => onNavigate && onNavigate('sponsors') },
    ]
    const jumps = [
      { id: 'jump-arenas', label: 'Arena explorer', hint: 'Jump', run: () => scrollToId('arenas') },
      { id: 'jump-countdown', label: 'Countdown to the summit', hint: 'Jump', run: () => scrollToId('home', 1) },
    ]
    const arenaItems = arenas.map((ev) => ({
      id: 'arena-' + ev.id,
      label: ev.title,
      hint: ev.domain || 'Arena',
      run: () => scrollToId('arenas'),
    }))
    return [...pages, ...jumps, ...arenaItems]
  }, [arenas, onNavigate])

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return commands
    return commands.filter(
      (c) => c.label.toLowerCase().includes(q) || String(c.hint).toLowerCase().includes(q)
    )
  }, [commands, query])

  const close = useCallback(() => {
    setOpen(false)
    setQuery('')
    setActive(0)
  }, [])

  const run = useCallback(
    (cmd) => {
      if (!cmd) return
      close()
      cmd.run()
    },
    [close]
  )

  // Cmd/Ctrl-K, and Escape while open.
  useEffect(() => {
    const onKey = (e) => {
      const isK = e.key === 'k' || e.key === 'K'
      if (isK && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((v) => !v)
        return
      }
      if (!open) return
      if (e.key === 'Escape') {
        e.preventDefault()
        close()
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActive((i) => Math.min(i + 1, shown.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActive((i) => Math.max(i - 1, 0))
      } else if (e.key === 'Enter') {
        e.preventDefault()
        run(shown[active])
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, shown, active, close, run])

  useEffect(() => {
    setActive(0)
  }, [query])

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus()
    document.body.classList.toggle('palette-open', open)
    return () => document.body.classList.remove('palette-open')
  }, [open])

  // The header button asks for the palette. A visible way in, with the
  // keyboard shortcut and the long press kept as extras on top of it.
  useEffect(() => {
    const ask = () => setOpen(true)
    window.addEventListener('yukti:palette', ask)
    return () => window.removeEventListener('yukti:palette', ask)
  }, [])

  // Long press: a phone's way in. Ignored on anything you meant to tap.
  useEffect(() => {
    const ignore = (el) =>
      !el || el.closest('a,button,input,textarea,select,label,[contenteditable="true"],[data-no-palette]')

    const down = (e) => {
      if (e.pointerType === 'mouse') return
      if (ignore(e.target)) return
      pressStart.current = { x: e.clientX, y: e.clientY }
      pressTimer.current = window.setTimeout(() => {
        pressTimer.current = null
        setOpen(true)
      }, LONG_PRESS_MS)
    }
    const cancel = (e) => {
      if (pressTimer.current) {
        window.clearTimeout(pressTimer.current)
        pressTimer.current = null
      }
      if (e && e.type === 'pointermove' && pressStart.current) {
        const dx = e.clientX - pressStart.current.x
        const dy = e.clientY - pressStart.current.y
        if (Math.hypot(dx, dy) > 12) pressStart.current = null
      }
    }
    document.addEventListener('pointerdown', down, { passive: true })
    document.addEventListener('pointerup', cancel, { passive: true })
    document.addEventListener('pointermove', cancel, { passive: true })
    document.addEventListener('pointercancel', cancel, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('pointerup', cancel)
      document.removeEventListener('pointermove', cancel)
      document.removeEventListener('pointercancel', cancel)
      if (pressTimer.current) window.clearTimeout(pressTimer.current)
    }
  }, [])

  if (!open) return null

  return (
    <div className="palette-root" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="palette-scrim" onClick={close} />
      <div className="palette">
        <input
          ref={inputRef}
          className="palette-input"
          type="text"
          value={query}
          placeholder="Where do you want to go?"
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search pages and arenas"
        />
        <ul className="palette-list">
          {shown.map((c, i) => (
            <li key={c.id}>
              <button
                type="button"
                className={'palette-item' + (i === active ? ' is-on' : '')}
                onMouseEnter={() => setActive(i)}
                onClick={() => run(c)}
              >
                <span className="palette-label">{c.label}</span>
                <span className="palette-hint mono">{c.hint}</span>
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="palette-empty">Nothing matches that.</li>}
        </ul>
        <div className="palette-foot mono">
          <span>Enter to go</span>
          <span>Esc to close</span>
          <span className="palette-foot-key">{keyLabel} to open</span>
        </div>
      </div>
    </div>
  )
}

function scrollToId(id, pagesDown = 0) {
  const el = document.getElementById(id)
  if (!el) return
  const target = pagesDown ? el.getBoundingClientRect().height * pagesDown : 0
  const top = el.getBoundingClientRect().top + window.scrollY + target
  window.scrollTo({ top, behavior: 'smooth' })
}
