/**
 * YUKTI '27 — Supabase project settings.
 *
 * The anon key is a public key: it ships to every browser and can only do what
 * the database's row level security allows. It can create a registration and it
 * can read nothing. The service role key is never used by the site.
 *
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in Vercel override these values.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://PLACEHOLDER.supabase.co').replace(/\/+$/, '')
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'PLACEHOLDER_ANON_KEY'

/**
 * Hidden console route. Nothing on the site links to it, it is not in the
 * sitemap, and the page sets noindex. Keep this in sync with the popstate
 * branch in src/App.jsx.
 */
export const ADMIN_CONSOLE_PATH = '/yk27-console-9c4e1b7a'
