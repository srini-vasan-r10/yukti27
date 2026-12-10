/**
 * Site-wide switches.
 *
 * REGISTRATION_OPEN — the delegate registration portal (/register) is live and
 * writes every docket to Supabase (public.registrations).
 *
 * While false the page never renders, every CTA that used to open it does
 * nothing, /register sends the visitor back to the home page, and the route is
 * left out of the prerendered files, the sitemap and the internal links. If you
 * ever set it back to false, restore the three /register and /portal 302
 * redirects in vercel.json and public/_redirects and drop the
 *   { "source": "/register", "destination": "/register/index.html" }
 * rewrite. Nothing else needs touching.
 */
export const REGISTRATION_OPEN = true
