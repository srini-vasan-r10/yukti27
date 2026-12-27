import { useState } from 'react'

/**
 * Copies this arena's own link: /arena/<id>, the page that carries the arena's
 * own title, description and preview card, and opens scrolled to its card.
 */
export default function ShareArenaLink({ id, title }) {
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    const url = `${window.location.origin}/arena/${id}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      // Older browsers with no clipboard permission: the link still opens.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  return (
    <button type="button" className="share-arena-link" onClick={copy} aria-label={`Copy the link to ${title || id}`}>
      {copied ? 'Link copied' : 'Copy link'}
    </button>
  )
}
