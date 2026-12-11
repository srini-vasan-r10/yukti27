import { EVENT } from '../../site.config.js'
import { REGISTRATION_OPEN } from '../utils/featureFlags.js'

/**
 * Builds the schema.org Event object for YUKTI '27.
 *
 * Used at build time (vite.config.js) so the JSON-LD is written into the
 * static HTML of index.html and exists without JavaScript.
 */
export function buildEventSchema({ siteUrl, events }) {
  // Registration lives inside the home page as its own section, so every offer
  // points at that anchor and never at a route that no longer exists.
  const OFFER_URL = REGISTRATION_OPEN ? `${siteUrl}/register` : `${siteUrl}/`
  const subEvent = events.map(ev => ({
    "@type": "Event",
    "name": `${ev.title} — YUKTI ’27 Arena`,
    "description": ev.shortDesc || `${ev.domain || ev.category} competition at YUKTI '27.`,
    "startDate": EVENT.startDate,
    "endDate": EVENT.endDate,
    "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
    "eventStatus": "https://schema.org/EventScheduled",
    "location": {
      "@type": "Place",
      "name": "Thiagarajar School of Management (TSM)",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "Thiruparankundram",
        "addressLocality": "Madurai",
        "addressRegion": "Tamil Nadu",
        "postalCode": "625005",
        "addressCountry": "IN"
      }
    },
    "offers": {
      "@type": "Offer",
      "price": ev.fee ? ev.fee.replace(/[^0-9]/g, '') || "350" : "350",
      "priceCurrency": "INR",
      "url": OFFER_URL,
      "availability": "https://schema.org/InStock",
      "validFrom": "2026-11-01"
    }
  }))

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    "name": EVENT.name,
    "alternateName": EVENT.alternateName,
    "description": EVENT.description,
    "startDate": EVENT.startDate,
    "endDate": EVENT.endDate,
    "eventAttendanceMode": "https://schema.org/OfflineEventAttendanceMode",
    "eventStatus": "https://schema.org/EventScheduled",
    "location": {
      "@type": "Place",
      "name": "Thiagarajar School of Management (TSM) Campus",
      "address": {
        "@type": "PostalAddress",
        "streetAddress": "P.B. No. 50, Thiruparankundram",
        "addressLocality": "Madurai",
        "addressRegion": "Tamil Nadu",
        "postalCode": "625005",
        "addressCountry": "IN"
      }
    },
    "image": [
      `${siteUrl}/og-image.webp`,
      `${siteUrl}/og-image.png`,
      `${siteUrl}/yukti-logo.webp`
    ],
    "organizer": {
      "@type": "CollegeOrUniversity",
      "name": "Thiagarajar School of Management",
      "url": EVENT.organizerUrl,
      "logo": `${siteUrl}/tsm-logo.webp`,
      "sameAs": [
        "https://tsm.ac.in",
        EVENT.socialLinks.youtube,
        EVENT.socialLinks.twitter,
        EVENT.socialLinks.linkedin,
        EVENT.socialLinks.instagram,
        EVENT.socialLinks.facebook
      ]
    },
    "offers": {
      "@type": "AggregateOffer",
      "url": OFFER_URL,
      "description": "Register on the YUKTI ’27 website: choose one or more arenas, see the total, and pay once. ₹350 per participant for each management arena, the cultural arenas carry their own fee from ₹150 to ₹300 per participant, and ₹500 per participant for the hackathon.",
      "lowPrice": "150",
      "highPrice": "500",
      "offerCount": subEvent.length,
      "priceCurrency": "INR",
      "availability": "https://schema.org/InStock",
      "validFrom": "2026-11-01"
    },
    "subEvent": subEvent
  }
}
