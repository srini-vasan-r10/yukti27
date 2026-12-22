import { useEffect } from 'react'
import { SITE_CONFIG, getSiteUrl, isStagingEnvironment } from './confluenceData'

/**
 * Writes this page's title, description, canonical, hreflang, robots and social
 * tags into the tags the page already carries in its own pre-rendered HTML.
 *
 * Every public route ships exactly one of each in its HTML, so a crawler that
 * never runs JavaScript reads them. React used to add a second set on top
 * through a head manager, which left two canonicals and two descriptions in the
 * rendered DOM. Updating the existing tags in place keeps the count at one, and
 * a client-side navigation still rewrites them.
 */

// Keep the first matching tag and drop any duplicates behind it.
function singleTag(selector, tagName, attrs) {
  const all = document.head.querySelectorAll(selector)
  if (all.length === 0) {
    const el = document.createElement(tagName)
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v))
    document.head.appendChild(el)
    return el
  }
  for (let i = 1; i < all.length; i += 1) all[i].remove()
  return all[0]
}

export default function SEOHead({
  title,
  description,
  path = '',
  image = '/og-image.png',
  article = false,
  noindex = false,
  nofollow = false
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
  const robots = isStaging
    ? 'noindex, nofollow'
    : noindex
      ? `noindex, ${nofollow ? 'nofollow' : 'follow'}`
      : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'

  useEffect(() => {
    document.title = metaTitle

    const setMeta = (key, attr, value) => {
      const el = singleTag(`meta[${attr}="${key}"]`, 'meta', { [attr]: key })
      el.setAttribute('content', value)
    }
    const setLink = (selector, attrs) => {
      const el = singleTag(selector, 'link', attrs)
      el.setAttribute('href', canonicalUrl)
    }

    setMeta('description', 'name', metaDesc)
    setMeta('robots', 'name', robots)

    setLink('link[rel="canonical"]', { rel: 'canonical' })
    setLink('link[rel="alternate"][hreflang="en-IN"]', { rel: 'alternate', hreflang: 'en-IN' })
    setLink('link[rel="alternate"][hreflang="en"]', { rel: 'alternate', hreflang: 'en' })
    setLink('link[rel="alternate"][hreflang="x-default"]', { rel: 'alternate', hreflang: 'x-default' })

    setMeta('og:type', 'property', article ? 'article' : 'website')
    setMeta('og:url', 'property', canonicalUrl)
    setMeta('og:title', 'property', metaTitle)
    setMeta('og:description', 'property', metaDesc)
    setMeta('og:image', 'property', fullImageUrl)

    setMeta('twitter:card', 'name', 'summary_large_image')
    setMeta('twitter:url', 'name', canonicalUrl)
    setMeta('twitter:title', 'name', metaTitle)
    setMeta('twitter:description', 'name', metaDesc)
    setMeta('twitter:image', 'name', fullImageUrl)
  }, [metaTitle, metaDesc, canonicalUrl, fullImageUrl, robots, article])

  return null
}
