/**
 * YUKTI '27 — single source of truth for the public site address and the
 * facts the Event structured data is built from.
 *
 * Imported by the Vite HTML build (index.html placeholders), prerender.js,
 * generate-sitemap.js and the app's own SEO config, so the host can never
 * drift between the page, the sitemap, robots.txt and the structured data.
 */

export const SITE_ORIGIN = 'https://www.yuktitsm.com'
export const SITE_HOST = 'www.yuktitsm.com'

export const EVENT = {
  name: 'YUKTI ’27 — National Management & Cultural Fest',
  alternateName: 'YUKTI 2027 TSM Madurai',
  description: "Join YUKTI ’27 at Thiagarajar School of Management (TSM), Madurai, 28-30 January 2027. The 29th edition: 12 management events, 10 cultural events and a separate hackathon track for engineering students. Prizes worth ₹3,50,000.",
  startDate: '2027-01-28T09:00:00+05:30',
  endDate: '2027-01-30T19:00:00+05:30',
  organizerUrl: 'https://tsm.ac.in',
  socialLinks: {
    youtube: 'https://www.youtube.com/@ThiagarajarSchoolofManagement',
    twitter: 'https://x.com/tsmmadurai',
    linkedin: 'https://www.linkedin.com/school/thiagarajar-school-of-management/',
    instagram: 'https://instagram.com/yukti.tsm',
    facebook: 'https://www.facebook.com/tsmmadurai/'
  }
}
