/**
 * Site-wide switches.
 *
 * REGISTRATION_OPEN — delegate registration is live and writes every docket,
 * with its event line items, to Supabase (public.registrations and
 * public.registration_items). The form lives inside the home page at
 * #register, and /register resolves to it.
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

/**
 * RESULTS_PUBLIC — the delegate results page is open to everyone at /results.
 *
 * While false the page answers only at its private address
 * (RESULTS_CARDS_PATH), behind the committee sign-in, and /results falls
 * through to the site's 404. It is also left out of the sitemap and robots.txt
 * while it is private.
 *
 * TO OPEN IT ON 28 JANUARY 2027 (day one): set this to true, set
 * RESULTS_SAMPLE to false, then commit and push. Vercel deploys on the push.
 * Add /results to the sitemap routes in generate-sitemap.js if it should be
 * indexed. To close it again, put it back to false.
 */
export const RESULTS_PUBLIC = false

/**
 * RESULTS_SAMPLE — the delegate page shows made-up results so the layout can be
 * looked at before the fest. They come from public/results-sample.json, which
 * holds invented team names and colleges and says so on the page.
 *
 * The deck never reads this file: it always shows the real source. Switching
 * this to false (or turning RESULTS_PUBLIC on) makes the delegate page read the
 * real results, entered by the committee into public.event_results.
 */
export const RESULTS_SAMPLE = false

/** The private address of the delegate results page. The deck sits one level up. */
export const RESULTS_CARDS_PATH = '/yk27-results-5f3a91c7/cards'

/** The committee's results desk: where a result is posted. Private, always. */
export const RESULTS_ENTRY_PATH = '/yk27-results-5f3a91c7/enter'

/** Where the delegate page appears once RESULTS_PUBLIC is on. */
export const RESULTS_PUBLIC_PATH = '/results'

/**
 * VENUE_MAP_ENABLED - the floor-plan section on the home page.
 *
 * OFF, deliberately. The two plans are traced from the TSM boards, but which
 * arena runs in which hall is not confirmed, so every pin in it is a
 * placeholder. It must not go live in that state.
 *
 * TO TURN IT ON: the committee has to send the real arena-to-hall list, those
 * names go into src/data/venue-geometry.js, he has to look at it and say go,
 * and then this becomes true. Flipping it alone publishes placeholder arenas,
 * which is exactly what this flag exists to stop.
 *
 * In development the section also opens from ?venue=<floor>-<room>, which is
 * what the QR codes point at, so the map can be reviewed before it ships.
 */
export const VENUE_MAP_ENABLED = false

/**
 * FEST_MODE_ENABLED - the live board on the home page.
 *
 * ON, and safe to leave on: the board only renders between 00:00 IST on
 * 28 January 2027 and 00:00 IST on 31 January 2027, and everything it shows is
 * read from public/results.json and public.event_results - the same data the
 * results pages use. There is no placeholder content in it, so there is nothing
 * to leak by leaving the switch on. Setting it to false takes the board off the
 * page entirely, before, during and after the fest.
 */
export const FEST_MODE_ENABLED = true

/** True only while the venue map is allowed to render on the page. */
export function venueMapVisible() {
  return VENUE_MAP_ENABLED
}
