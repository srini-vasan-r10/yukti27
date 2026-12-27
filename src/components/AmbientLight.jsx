import React from 'react'
import useAmbientPointer from '../hooks/useAmbientPointer'

/**
 * The ambient light that follows the pointer on a desktop. One fixed layer,
 * painted where --mx / --my point; on touch and with reduced motion the hook
 * never attaches and this layer stays invisible.
 */
export default function AmbientLight() {
  useAmbientPointer()
  return <div className="ambient-light" aria-hidden="true" />
}
