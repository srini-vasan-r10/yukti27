import React, { useEffect, useRef } from 'react'
import '../styles/digit-code.css'

/**
 * The sign-in code, one box per digit.
 *
 * Behaviour asked for by the owner (29 Dec 2026):
 *  - While the code is incomplete the boxes read red, and each digit turns
 *    green, left to right, as it lands.
 *  - The last digit submits on its own. There is no verify button anywhere in
 *    the flow; the only button is the one that sends the email.
 *  - While the check is in flight the whole field blinks red/green with a soft
 *    glow, then settles solid green on success or red with the field cleared on
 *    failure. Nothing ever sits in a dead spinner.
 *
 * The parent owns `value` and `status`; this only draws the boxes, keeps the
 * cursor moving and reports a completed code through onComplete.
 */
export default function DigitCodeField({
  length = 8,
  value = '',
  onChange,
  onComplete,
  status = 'idle', // 'idle' | 'checking' | 'ok' | 'error'
  disabled = false,
  label = 'Code from the mail',
}) {
  const boxes = useRef([])
  const digits = String(value || '').replace(/\D/g, '').slice(0, length).split('')
  const filled = digits.length
  const busy = status === 'checking'

  // Focus the first empty box when the field opens, and the first box again
  // whenever the parent clears the code after a wrong one.
  useEffect(() => {
    if (busy || disabled) return
    const next = Math.min(filled, length - 1)
    const box = boxes.current[next]
    if (box && document.activeElement !== box) box.focus()
  }, [filled, busy, disabled, length])

  const put = (next) => {
    const clean = next.replace(/\D/g, '').slice(0, length)
    if (onChange) onChange(clean)
    return clean
  }

  const handleChange = (index, event) => {
    const typed = event.target.value.replace(/\D/g, '')
    if (!typed) return
    const chars = digits.slice()
    // Typing over a box, or a phone keyboard that drops several digits at once.
    typed.split('').forEach((char, offset) => {
      const at = index + offset
      if (at < length) chars[at] = char
    })
    const next = put(chars.join(''))
    const landing = Math.min(index + typed.length, length - 1)
    if (boxes.current[landing]) boxes.current[landing].focus()
    if (next.length === length && onComplete) onComplete(next)
  }

  const handleKeyDown = (index, event) => {
    if (event.key === 'Backspace') {
      event.preventDefault()
      const chars = digits.slice()
      if (chars[index]) {
        chars[index] = ''
      } else if (index > 0) {
        chars[index - 1] = ''
        if (boxes.current[index - 1]) boxes.current[index - 1].focus()
      }
      put(chars.join('').replace(/\s/g, ''))
      return
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault()
      boxes.current[index - 1].focus()
    }
    if (event.key === 'ArrowRight' && index < length - 1) {
      event.preventDefault()
      boxes.current[index + 1].focus()
    }
    if (event.key === 'Enter' && digits.length === length && onComplete) {
      event.preventDefault()
      onComplete(digits.join(''))
    }
  }

  const handlePaste = (event) => {
    const pasted = (event.clipboardData || window.clipboardData).getData('text') || ''
    if (!/\d/.test(pasted)) return
    event.preventDefault()
    const next = put(pasted)
    if (next.length === length && onComplete) onComplete(next)
  }

  return (
    <div
      className={`digit-code is-${status}`}
      role="group"
      aria-label={label}
      aria-busy={busy ? 'true' : 'false'}
    >
      {Array.from({ length }).map((_, index) => (
        <input
          key={index}
          ref={(el) => { boxes.current[index] = el }}
          className={digits[index] ? 'is-filled' : ''}
          inputMode="numeric"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${index + 1} of ${length}`}
          maxLength={1}
          value={digits[index] || ''}
          onChange={(event) => handleChange(index, event)}
          onKeyDown={(event) => handleKeyDown(index, event)}
          onPaste={handlePaste}
          disabled={disabled || busy}
        />
      ))}
    </div>
  )
}
