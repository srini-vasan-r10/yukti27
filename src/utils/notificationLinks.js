// Notification rows in public/notifications.json carry a plain site path, for
// example "/events/management#hackathon-title". This maps that path back to the
// page id the app routes on, so a row reuses exactly the navigation the nav
// links use, and then scrolls to the #target once that page has rendered.

const PAGE_BY_PATH = {
  '/': 'home',
  '/events/management': 'management',
  '/events/cultural': 'cultural',
  '/sponsors': 'sponsors',
  '/pass': 'pass',
  '/register': 'portal'
}

// Fixed header height plus a little air, so a scrolled-to heading is not
// hidden behind the topbar.
const HEADER_OFFSET = 90

// A row's primary target: the first of its links. Rows without links stay inert.
export function primaryLink(n) {
  const links = n && Array.isArray(n.links) ? n.links : []
  return links.length && links[0] && typeof links[0].href === 'string' ? links[0].href : null
}

export function splitNotificationLink(link) {
  if (typeof link !== 'string' || !link.trim()) return null
  const [path, hash = ''] = link.trim().split('#')
  const pageId = PAGE_BY_PATH[path] || null
  if (!pageId) return null
  return { pageId, hash }
}

// The target page may mount a frame or two later (lazy route), so retry for a
// short while before giving up.
export function scrollToHash(hash) {
  if (!hash) return
  let tries = 0
  const tick = () => {
    const el = document.getElementById(hash)
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - HEADER_OFFSET
      window.scrollTo({ top, behavior: 'smooth' })
      return
    }
    if (tries++ < 40) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}
