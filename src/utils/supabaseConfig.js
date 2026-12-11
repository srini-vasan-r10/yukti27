/**
 * YUKTI '27 — Supabase project settings.
 *
 * SUPABASE_ANON_KEY holds the project's publishable key. It is a public key: it
 * ships to every browser and can only do what the database's row level security
 * allows. It can create a registration through submit_registration() and it can
 * read nothing at all. The secret key stays in the Supabase dashboard and is
 * never used by the site.
 *
 * VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY in Vercel override these values.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || 'https://ospfuodcoyybtdgxbhar.supabase.co').replace(/\/+$/, '')
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_KF0zIbYkB84MTZULmQZOSA_1o4Ew3fg'

