import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'

/**
 * YUKTI '27 — the site's own dropdown.
 *
 * Every place the site asks a visitor to pick from a list uses this instead of
 * a native <select>, because the native one opens the operating system's own
 * white panel with its blue highlight: it belongs to Windows or Android, not to
 * this page. This draws the same dark purple surface and gold accent the rest
 * of the site uses, and keeps everything a native select gave us:
 *
 *   - keyboard: Enter/Space/Arrow keys/Home/End/Escape, and typing a letter
 *     jumps to the first option starting with it (again, and again);
 *   - screen readers: the combobox/listbox pattern, so the field announces
 *     what it is, what is selected, and which option is being moved over;
 *   - phone: a full-width panel with 44px rows, no hover needed, no zoom.
 *
 * Options may be flat or grouped:
 *   [{ value, label }, { group: 'Undergraduate', value, label }, ...]
 * A group heading is drawn the first time that group appears.
 */

const MENU_MAX = 320
const MARGIN = 8

export default function YuktiSelect({
  value,
  onChange,
  options = [],
  placeholder = 'Choose',
  disabled = false,
  className = '',
  style,
  triggerStyle,
  menuClassName = '',
  ariaLabel,
  id,
  name,
  size = 'md',
  title,
}) {
  const reactId = useId()
  const fieldId = id || `yk-select-${reactId.replace(/:/g, '')}`
  const listId = `${fieldId}-list`

  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  const typeahead = useRef({ text: '', at: 0 })

  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [placement, setPlacement] = useState(null)

  const flat = useMemo(() => options.map((o, i) => ({ ...o, index: i })), [options])
  const selectable = useMemo(() => flat.filter((o) => !o.disabled), [flat])

  const selected = useMemo(
    () => flat.find((o) => String(o.value) === String(value ?? '')),
    [flat, value],
  )

  const measure = useCallback(() => {
    const el = triggerRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const width = Math.max(r.width, 168)
    const below = window.innerHeight - r.bottom
    const above = r.top
    const wanted = Math.min(MENU_MAX, Math.max(selectable.length * 44 + 12, 60))
    const flip = below < wanted + MARGIN && above > below
    let left = r.left
    if (left + width > window.innerWidth - MARGIN) left = Math.max(MARGIN, window.innerWidth - MARGIN - width)
    setPlacement({
      left,
      width,
      top: flip ? undefined : r.bottom + MARGIN,
      bottom: flip ? window.innerHeight - r.top + MARGIN : undefined,
      flip,
      maxHeight: Math.min(MENU_MAX, (flip ? above : below) - MARGIN * 2),
      // The corner of the panel that sits on the field, so the grow-in starts
      // there: bottom when it flipped up, right when it had to be pushed off
      // the right edge and now hangs from its right side instead of its left.
      originX: left < r.left - 0.5 ? 'right' : 'left',
    })
  }, [selectable.length])

  const openMenu = useCallback(() => {
    if (disabled) return
    const current = flat.findIndex((o) => String(o.value) === String(value ?? '') && !o.disabled)
    const first = current >= 0 ? current : flat.findIndex((o) => !o.disabled)
    setActive(first)
    measure()
    setOpen(true)
  }, [disabled, flat, measure, value])

  const close = useCallback(() => {
    setOpen(false)
    setActive(-1)
  }, [])

  const commit = useCallback(
    (index) => {
      const option = flat[index]
      if (!option || option.disabled) return
      onChange?.(option.value, option)
      close()
      triggerRef.current?.focus()
    },
    [close, flat, onChange],
  )

  // Reposition while open, and shut on a click anywhere else.
  useEffect(() => {
    if (!open) return undefined
    const onDown = (event) => {
      const t = event.target
      if (triggerRef.current?.contains(t)) return
      if (menuRef.current?.contains(t)) return
      close()
    }
    const onScroll = () => measure()
    const onResize = () => measure()
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, close, measure])

  // Keep the highlighted option in view inside the panel.
  useLayoutEffect(() => {
    if (!open || active < 0) return
    const el = menuRef.current?.querySelector(`[data-index="${active}"]`)
    el?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  const move = (delta) => {
    if (!flat.length) return
    let i = active
    for (let guard = 0; guard < flat.length; guard += 1) {
      i = (i + delta + flat.length) % flat.length
      if (!flat[i].disabled) break
    }
    setActive(i)
  }

  const onKeyDown = (event) => {
    if (disabled) return
    const key = event.key

    if (!open) {
      if (key === 'ArrowDown' || key === 'ArrowUp' || key === 'Enter' || key === ' ' || key === 'Spacebar') {
        event.preventDefault()
        openMenu()
        return
      }
      if (key === 'Home' || key === 'End') {
        event.preventDefault()
        openMenu()
        return
      }
      if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const now = Date.now()
        const buffer = now - typeahead.current.at < 700 ? typeahead.current.text + key : key
        typeahead.current = { text: buffer, at: now }
        const hit = flat.findIndex(
          (o) => !o.disabled && String(o.label).toLowerCase().startsWith(buffer.toLowerCase()),
        )
        if (hit >= 0) {
          event.preventDefault()
          onChange?.(flat[hit].value, flat[hit])
        }
      }
      return
    }

    if (key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (key === 'Tab') {
      close()
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      commit(active)
      return
    }
    if (key === 'ArrowDown') {
      event.preventDefault()
      move(1)
      return
    }
    if (key === 'ArrowUp') {
      event.preventDefault()
      move(-1)
      return
    }
    if (key === 'Home') {
      event.preventDefault()
      setActive(flat.findIndex((o) => !o.disabled))
      return
    }
    if (key === 'End') {
      event.preventDefault()
      const last = [...flat].reverse().find((o) => !o.disabled)
      setActive(last ? last.index : -1)
      return
    }
    if (key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const now = Date.now()
      const buffer = now - typeahead.current.at < 700 ? typeahead.current.text + key : key
      typeahead.current = { text: buffer, at: now }
      const hit = flat.findIndex(
        (o) => !o.disabled && String(o.label).toLowerCase().startsWith(buffer.toLowerCase()),
      )
      if (hit >= 0) setActive(hit)
    }
  }

  const triggerLabel = selected ? selected.label : placeholder
  const isPlaceholder = !selected

  const menu = open && placement
    ? createPortal(
        <div
          ref={menuRef}
          className={`yk-select-menu${menuClassName ? ` ${menuClassName}` : ''}`}
          role="listbox"
          id={listId}
          aria-label={ariaLabel}
          style={{
            left: placement.left,
            width: placement.width,
            top: placement.top,
            bottom: placement.bottom,
            maxHeight: placement.maxHeight,
            transformOrigin: `${placement.originX} ${placement.flip ? 'bottom' : 'top'}`,
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onAnimationEnd={(event) => {
            // The grow-in carries no fill mode, so the panel is already back to
            // no transform when it ends; clear it anyway, because a panel left
            // holding a transform would change what fixed positioning means
            // inside it for anything that ever sits in the panel.
            event.currentTarget.style.transform = ''
          }}
        >
          {flat.map((option, i) => {
            const showGroup = option.group && (i === 0 || flat[i - 1].group !== option.group)
            return (
              <React.Fragment key={`${option.value}-${i}`}>
                {showGroup ? <div className="yk-select-group" role="presentation">{option.group}</div> : null}
                <div
                  className={[
                    'yk-select-option',
                    String(option.value) === String(value ?? '') ? 'is-selected' : '',
                    i === active ? 'is-active' : '',
                    option.disabled ? 'is-disabled' : '',
                  ].filter(Boolean).join(' ')}
                  id={`${listId}-opt-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={String(option.value) === String(value ?? '')}
                  aria-disabled={option.disabled || undefined}
                  onPointerEnter={() => !option.disabled && setActive(i)}
                  onClick={() => commit(i)}
                >
                  <span className="yk-select-option-text">{option.label}</span>
                  {String(option.value) === String(value ?? '') ? (
                    <span className="yk-select-tick" aria-hidden="true">&#10003;</span>
                  ) : null}
                </div>
              </React.Fragment>
            )
          })}
        </div>,
        document.body,
      )
    : null

  return (
    <div className={`yk-select yk-select-${size}${disabled ? ' is-disabled' : ''}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} style={style}>
      <button
        type="button"
        id={fieldId}
        ref={triggerRef}
        className="yk-select-trigger"
        style={triggerStyle}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-activedescendant={open && active >= 0 ? `${listId}-opt-${active}` : undefined}
        aria-disabled={disabled || undefined}
        disabled={disabled}
        title={title}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={onKeyDown}
      >
        <span className={`yk-select-value${isPlaceholder ? ' is-placeholder' : ''}`}>{triggerLabel}</span>
        <span className="yk-select-chevron" aria-hidden="true">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
            <path d="M1.5 1.75L6 6.25L10.5 1.75" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </button>
      {name ? <input type="hidden" name={name} value={value ?? ''} /> : null}
      {menu}
    </div>
  )
}
