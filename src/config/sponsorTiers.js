/**
 * YUKTI — the kinds of sponsor, in the order the committee ranks them.
 *
 * The add form offers these in a dropdown instead of a free-text box, so a
 * partner's tier is always one of the known ones and the site can print it next
 * to the logo. Adding a kind later is one line here; nothing else has to change.
 */
export const SPONSOR_TIERS = [
  'Title sponsor',
  'Powered by',
  'Co-sponsor',
  'Event sponsor',
  'Associate sponsor',
  'Media partner',
  'Food partner',
  'Hospitality partner',
  'Prize partner',
  'Knowledge partner',
]

/** Chosen when the person adding a partner does not pick one. */
export const DEFAULT_SPONSOR_TIER = 'Event sponsor'

/** The edition the site is selling for now; rows for it are the editable set. */
export const CURRENT_SPONSOR_EDITION = 29
