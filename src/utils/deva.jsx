import React from 'react'

/**
 * Devanagari in the assistant's answers.
 *
 * The name's meaning answer carries युक्ति. The glyphs come from a 2.8 KB
 * subset of Noto Serif Devanagari that ships with the site (public/fonts), so
 * the chat does not depend on a system Devanagari face. If neither is there -
 * an old browser, a stripped-down OS - the word is shown in Latin letters
 * instead of a row of empty boxes.
 */

const DEVANAGARI_RUN = /([\u0900-\u097F]+)/g
const HAS_DEVANAGARI = /[\u0900-\u097F]/

let supportCache = null

export function devanagariSupported() {
  if (supportCache !== null) return supportCache
  if (typeof document === 'undefined') return false
  try {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      supportCache = false
      return false
    }
    const sample = '\u092F\u0941\u0915\u094D\u0924\u093F' // युक्ति
    ctx.font = '500 32px "YUKTI Devanagari", "Noto Serif Devanagari", serif'
    const withDeva = ctx.measureText(sample).width
    ctx.font = '500 32px "Plus Jakarta Sans", sans-serif'
    const withoutDeva = ctx.measureText(sample).width
    // Different widths mean a Devanagari face actually rendered the run.
    supportCache = Math.abs(withDeva - withoutDeva) > 0.5
  } catch {
    supportCache = false
  }
  return supportCache
}

/** The text with its Devanagari run wrapped, or transliterated if it cannot render. */
export default function DevaText({ text }) {
  const value = String(text ?? '')
  if (!HAS_DEVANAGARI.test(value)) return value
  if (!devanagariSupported()) return value.replace(DEVANAGARI_RUN, 'yukti')

  return value.split(DEVANAGARI_RUN).map((part, i) =>
    HAS_DEVANAGARI.test(part) ? (
      <span className="deva" lang="sa" key={i}>
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  )
}
