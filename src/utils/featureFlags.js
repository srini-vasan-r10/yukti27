/**
 * Site-wide switches.
 *
 * REGISTRATION_OPEN — the delegate registration portal (/register) is hidden
 * until the Supabase backend is wired. While false the page never renders, every
 * CTA that used to open it does nothing, /register sends the visitor back to the
 * home page, and the route is left out of the prerendered files, the sitemap and
 * the internal links.
 *
 * To bring it back: set this to true, drop the three /register and /portal
 * 302 redirects from vercel.json and public/_redirects, and restore the
 *   { "source": "/register", "destination": "/register/index.html" }
 * rewrite in vercel.json. Nothing else needs touching.
 */
export const REGISTRATION_OPEN = false
