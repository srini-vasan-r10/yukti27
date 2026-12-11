import React from 'react'
import { Helmet } from 'react-helmet-async'
import { SITE_CONFIG, getSiteUrl, isStagingEnvironment } from './confluenceData'

/**
 * SEOHead Component
 * Manages dynamic page titles, descriptions, canonical URLs,
 * Open Graph, Twitter Cards and robots directives.
 * The Event JSON-LD lives in the static HTML of index.html (vite.config.js).
 */
export default function SEOHead({
  title,
  description,
  path = '',
  image = '/og-image.png',
  article = false,
  noindex = false
}) {
  const siteUrl = getSiteUrl()
  // Ensure clean path without query params or trailing slash issues
  const cleanPath = path ? (path.startsWith('/') ? path : `/${path}`).split('?')[0].replace(/\/$/, '') : ''
  const canonicalUrl = `${siteUrl}${cleanPath || '/'}`
  const fullImageUrl = image.startsWith('http') ? image : `${siteUrl}${image}`
  
  // The title is used exactly as given, so it matches the pre-rendered title
  // byte for byte and never gets a suffix that pushes it past the SERP cut.
  const metaTitle = title || SITE_CONFIG.title

  // Descriptions are kept under the ~155 character cut, trimmed at a word.
  let metaDesc = description || SITE_CONFIG.metaDescription
  if (metaDesc.length > 155) {
    metaDesc = metaDesc.slice(0, 152).replace(/[\s,;:.]+\S*$/, '')
  }
  
  const isStaging = isStagingEnvironment()

  return (
    <Helmet>
      {/* Title & Description */}
      <title>{metaTitle}</title>
      <meta name="description" content={metaDesc} />
      <link rel="canonical" href={canonicalUrl} />
      <link rel="alternate" hrefLang="en-IN" href={canonicalUrl} />
      <link rel="alternate" hrefLang="en" href={canonicalUrl} />
      <link rel="alternate" hrefLang="x-default" href={canonicalUrl} />

      {/* Indexing Protection (Disallow staging / allow production) */}
      {isStaging ? (
        <meta name="robots" content="noindex, nofollow" />
      ) : noindex ? (
        <meta name="robots" content="noindex, follow" />
      ) : (
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
      )}

      {/* Open Graph / Facebook */}
      <meta property="og:type" content={article ? 'article' : 'website'} />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:title" content={metaTitle} />
      <meta property="og:description" content={metaDesc} />
      <meta property="og:image" content={fullImageUrl} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:site_name" content="YUKTI ’27 · TSM Madurai" />
      <meta property="og:locale" content="en_IN" />

      {/* Twitter Cards */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={canonicalUrl} />
      <meta name="twitter:title" content={metaTitle} />
      <meta name="twitter:description" content={metaDesc} />
      <meta name="twitter:image" content={fullImageUrl} />
    </Helmet>
  )
}
