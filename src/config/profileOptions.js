/**
 * YUKTI '27 — the profile step, in one place.
 *
 * The delegate answers four questions, each one narrowing the next:
 *
 *   Level  ->  Stream  ->  Course  ->  Year
 *
 * Nothing below a question can be answered until the one above it is, and
 * changing a higher answer clears the ones below it. The lists below are the
 * only place these options are written down: edit the labels here and the
 * form follows, with no change to the component.
 *
 * The `id` values are what the code reasons about (the eligibility rule reads
 * the stream id), so keep the ids and edit the labels freely.
 */

/**
 * Corporate Observer is kept, not deleted: the owner asked for it to be hidden
 * for now and switchable back on the day he asks. Flip this to true and the
 * option returns, with its streams below. Nothing else has to change.
 */
const SHOW_CORPORATE_OBSERVER = false

const ALL_LEVELS = [
  { id: 'ug', label: 'Undergraduate' },
  { id: 'pg', label: 'Postgraduate' },
  { id: 'corporate', label: 'Corporate Observer' },
]

export const LEVELS = ALL_LEVELS.filter((level) => level.id !== 'corporate' || SHOW_CORPORATE_OBSERVER)

/** Streams, per level. */
export const STREAMS = {
  ug: [
    { id: 'engineering', label: 'Engineering' },
    { id: 'management', label: 'Management' },
    { id: 'commerce', label: 'Commerce' },
    { id: 'arts', label: 'Arts & Science' },
    { id: 'design', label: 'Design' },
    { id: 'other', label: 'Other' },
  ],
  pg: [
    { id: 'management', label: 'Management (MBA / PGDM)' },
    { id: 'engineering', label: 'Engineering' },
    { id: 'commerce', label: 'Commerce' },
    { id: 'arts', label: 'Arts & Science' },
    { id: 'other', label: 'Other' },
  ],
  corporate: [
    { id: 'management', label: 'Management' },
    { id: 'engineering', label: 'Engineering' },
    { id: 'commerce', label: 'Commerce' },
    { id: 'arts', label: 'Arts & Science' },
    { id: 'other', label: 'Other' },
  ],
}

/** Courses, per stream. */
export const COURSES = {
  engineering: ['B.E. / B.Tech', 'M.E. / M.Tech', 'B.Arch.', 'Other engineering course'],
  management: ['BBA', 'MBA', 'PGDM', 'Other management course'],
  commerce: ['B.Com', 'M.Com', 'CA / CS / CMA', 'Other commerce course'],
  arts: ['B.A.', 'B.Sc.', 'M.A.', 'M.Sc.', 'Other arts & science course'],
  design: ['B.Des.', 'M.Des.', 'Other design course'],
  other: ['Other'],
}

/** 1st to 6th. Nothing beyond 6th. */
export const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year', '5th Year', '6th Year']

export const streamsFor = (level) => STREAMS[level] || []

export const coursesFor = (stream) => COURSES[stream] || []

export const levelLabel = (level) => (LEVELS.find((l) => l.id === level) || {}).label || ''

export const streamLabel = (level, stream) =>
  (streamsFor(level).find((s) => s.id === stream) || {}).label || ''

/** 1st Year -> 1. Anything unreadable -> 0. */
export const yearNumber = (year) => {
  const n = Number.parseInt(String(year || ''), 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * What goes on the docket as academic_year: "PG — 2nd Year", "UG — 3rd Year",
 * or just "Corporate Observer". Same shape the docket and the console have
 * always shown, so nothing downstream has to change.
 */
export const academicYearText = (level, year) => {
  if (!level) return year || ''
  if (level === 'corporate') return levelLabel(level)
  return [levelLabel(level), year].filter(Boolean).join(' \u2014 ')
}
