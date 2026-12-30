import React, { useEffect, useMemo, useState } from 'react'
import ReceiptModal from './ReceiptModal'
import UpiPaymentPanel from './UpiPaymentPanel'
import QuotationRequestPanel from './QuotationRequestPanel'
import { needsQuotation, QUOTATION_LIMIT } from '../utils/quotation'
import { suggestUniqueTeamName } from '../utils/teamNameGenerator'
import { submitToGoogleSheets } from '../utils/googleSheetsService'
import { submitToPostgres } from '../utils/postgresService'
import {
  isRazorpayConfigured,
  createOrder,
  verifyPayment,
  openRazorpayCheckout,
} from '../utils/razorpayService'
import {
  LEVELS,
  YEARS,
  streamsFor,
  coursesFor,
  levelLabel,
  streamLabel,
  yearNumber,
  academicYearText,
} from '../config/profileOptions'
import {
  MANAGEMENT_REGISTRATION_EVENTS,
  CULTURAL_REGISTRATION_EVENTS,
  eventById,
  eventFee,
  lineQuantity,
  lineTotal,
  docketTotal,
  formatRupees,
  feeBreakdown,
  teamRange,
  isBookable,
} from '../utils/registrationEvents'
import '../styles/registration-section.css'
import '../styles/screen-slide.css'

/**
 * YUKTI '27 — registration, inside the homepage.
 *
 * One delegate, one docket, any number of arenas. A delegate can enter several
 * team arenas with a different team in each, so every arena carries its own
 * roster. The docket is written to Supabase through submit_registration() and
 * paid for in one Razorpay transaction; the committee console reads the same
 * rows.
 */

/**
 * What an arena's audience line means, as a test. The line stays the source of
 * truth for what is shown; this only decides first-or-later and the marker.
 * The options themselves live in src/config/profileOptions.js.
 */
function audienceRule(event) {
  const words = String(event?.eligibility?.targetAudience || '').toLowerCase()
  if (words.includes('engineering')) return 'engineering'
  if (words.includes('mba') || words.includes('pgdm')) return 'management'
  return 'open'
}

/**
 * Whether the delegate's own answers let them enter an arena. Only two arenas
 * restrict their audience today; everything else says "all collegiate ...",
 * which reads as open. A management arena also takes a final-year
 * undergraduate, whatever they are studying.
 */
function qualifies(event, { level, stream, year } = {}) {
  const rule = audienceRule(event)
  if (rule === 'open') return true
  if (rule === 'engineering') return stream === 'engineering'
  if (rule === 'management') return stream === 'management' || (level === 'ug' && yearNumber(year) >= 3)
  return true
}


/** A value the delegate picked on an earlier docket, kept in this browser. */
function readSaved(key) {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

function saveProfile(patch) {
  try {
    Object.entries(patch).forEach(([key, value]) => {
      if (value) localStorage.setItem(key, value)
      else localStorage.removeItem(key)
    })
  } catch {
    /* private mode: nothing to remember */
  }
}

const newDocketId = () => {
  const chunk = () => Math.random().toString(36).slice(2, 6).toUpperCase()
  return `YK27-${chunk()}-${chunk()}`
}

const blankMember = () => ({ name: '', role: '' })

const emptyTeams = (ids, previous = {}) => {
  const next = {}
  ids.forEach((id) => {
    const event = eventById(id)
    const range = teamRange(event)
    if (!range.isTeam) return
    const existing = previous[id] || []
    const needed = Math.max(0, range.min - 1)
    const slots = [...existing]
    while (slots.length < needed) slots.push(blankMember())
    next[id] = slots
  })
  return next
}

export default function RegistrationSection({
  onOpenPass,
  onReceiptModalToggle,
  delegate = null,
  headingLevel = 2,
  // A docket being changed: its row from the delegate's own list, with items.
  editDocket = null,
  onDocketEdited = null,
  onBackToDockets = null,
  // The root docket this delegate already paid for, when they are adding arenas.
  rootRegId = null,
}) {
  const Heading = headingLevel === 1 ? 'h1' : 'h2'
  // A signed-in delegate already gave their name, email, phone and college when
  // they made the account. The docket takes them from the profile, so the form
  // never asks for them again.
  const signedIn = Boolean(delegate && delegate.email)
  const [selectedIds, setSelectedIds] = useState([])
  // Two screens after sign-in: pick the arenas, then fill in the delegate and
  // team details. They used to be one page, and the details sat below a long
  // arena list where nobody scrolled to them.
  const [screen, setScreen] = useState('arenas')
  // Search lives here and only here: the arena list page is the one place it
  // makes sense to look for an arena by name.
  const [arenaQuery, setArenaQuery] = useState('')

  const [form, setForm] = useState({
    name: delegate?.fullName || '',
    email: delegate?.email || '',
    phone: delegate?.phone || '',
    college: delegate?.college || '',
    // The profile step: level -> stream -> course -> year. Kept in the browser
    // so a second docket does not re-ask, and sent on the docket as stored text.
    level: readSaved('yukti_level'),
    stream: readSaved('yukti_stream'),
    course: readSaved('yukti_course'),
    year: readSaved('yukti_year'),
    teamName: '',
    requirements: '',
  })
  const [teams, setTeams] = useState({})
  const [phase, setPhase] = useState('form') // 'form' | 'paying' | 'done'
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [showReceipt, setShowReceipt] = useState(false)
  // Set while a delegate is changing an existing docket, so the write lands on
  // that docket instead of opening a second one for the same person.
  const [editRegId, setEditRegId] = useState(null)
  // Where the team name in the box came from, and whether the delegate has
  // said yes to it. A typed name is theirs; a generated one waits for an
  // explicit "keep it" before the form will submit.
  const [nameSource, setNameSource] = useState('typed')
  const [nameConfirmed, setNameConfirmed] = useState(true)
  const [nameBusy, setNameBusy] = useState(false)

  useEffect(() => {
    if (onReceiptModalToggle) onReceiptModalToggle(showReceipt)
  }, [showReceipt, onReceiptModalToggle])

  // Back from the details step returns to the arenas instead of leaving the
  // form. Nothing is unmounted, so every answer typed is still there.
  useEffect(() => {
    // The entry the form opened on says "arenas", so the first push has
    // something to come back to and Back never lands on an unlabelled entry.
    try {
      window.history.replaceState({ regStep: 'arenas' }, '')
    } catch {
      /* history refused: the step still works, only Back cannot undo it */
    }
    const onPop = (event) => {
      const state = event.state
      if (!state || !state.regStep) {
        setScreen('arenas')
        return
      }
      setScreen(state.regStep === 'details' ? 'details' : 'arenas')
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // A "Join this event" click elsewhere on the site lands here with one arena
  // already ticked.
  useEffect(() => {
    try {
      const preselect = localStorage.getItem('yukti_preselected_event')
      const preselectedEvent = preselect ? eventById(preselect) : null
      if (preselectedEvent && isBookable(preselectedEvent)) {
        setSelectedIds([preselect])
        setTeams(emptyTeams([preselect]))
        localStorage.removeItem('yukti_preselected_event')
      }
    } catch {
      /* private mode: nothing to preselect */
    }
  }, [])

  // Changing a pending docket: put it back on the form exactly as it was saved,
  // so nothing is retyped and the same reg_id is written again.
  useEffect(() => {
    if (!editDocket || !editDocket.reg_id) return
    const items = Array.isArray(editDocket.items) ? editDocket.items : []
    const ids = items.map((item) => item.event_id).filter((id) => isBookable(eventById(id)))
    setSelectedIds(ids)
    const nextTeams = {}
    items.forEach((item) => {
      const names = String(item.team_members || '')
        .split(',')
        .map((name) => name.trim())
        .filter(Boolean)
      nextTeams[item.event_id] = names.map((name) => ({ name, role: '' }))
    })
    setTeams(nextTeams)
    setForm((prev) => ({
      ...prev,
      name: editDocket.lead_name || editDocket.name || prev.name,
      email: editDocket.email || prev.email,
      phone: editDocket.phone || prev.phone,
      college: editDocket.college || prev.college,
      teamName: editDocket.team_name || '',
    }))
    setEditRegId(editDocket.reg_id)
    setPhase('form')
    setResult(null)
    setError('')
  }, [editDocket])

  // Arenas the delegate qualifies for come first; the rest stay in the list,
  // marked, so an arena they were told about never disappears on them.
  const profile = { level: form.level, stream: form.stream, year: form.year }
  const courseChosen = Boolean(form.level && form.stream)
  const eligibleFirst = (list) => {
    if (!courseChosen) return list
    const yes = []
    const no = []
    list.forEach((event) => (qualifies(event, profile) ? yes : no).push(event))
    return [...yes, ...no]
  }
  const managementList = useMemo(() => eligibleFirst(MANAGEMENT_REGISTRATION_EVENTS), [courseChosen, form.level, form.stream, form.year])
  const culturalList = useMemo(() => eligibleFirst(CULTURAL_REGISTRATION_EVENTS), [courseChosen, form.level, form.stream, form.year])
  const query = arenaQuery.trim().toLowerCase()
  const matchesArena = (event) => {
    if (!query) return true
    return [event.title, event.domain, event.printedDomain, event.id, event.shortDesc]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(query)
  }
  const shownManagement = query ? managementList.filter(matchesArena) : managementList
  const shownCultural = query ? culturalList.filter(matchesArena) : culturalList
  const shownCount = shownManagement.length + shownCultural.length
  const arenaTotal = MANAGEMENT_REGISTRATION_EVENTS.length + CULTURAL_REGISTRATION_EVENTS.length

  // isBookable is the guard: a closed arena can never sit in a docket, however
  // the id arrived - a click, a saved docket being edited, or a link elsewhere
  // on the site that preselects an arena.
  const selectedEvents = useMemo(
    () => selectedIds.map((id) => eventById(id)).filter((event) => isBookable(event)),
    [selectedIds],
  )

  const outsideAudience = useMemo(
    () => (courseChosen ? selectedEvents.filter((event) => !qualifies(event, profile)) : []),
    [courseChosen, selectedEvents, form.level, form.stream, form.year],
  )

  /** How many people are in the team for one arena: the lead plus the names. */
  const teamSizeFor = (eventId) => {
    const slots = teams[eventId] || []
    return 1 + slots.filter((member) => member.name.trim()).length
  }

  const total = useMemo(
    () => selectedEvents.reduce((sum, event) => sum + lineTotal(event, teamSizeFor(event.id)), 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedEvents, teams],
  )

  const razorpayReady = isRazorpayConfigured()
  // Above ₹2,000 the committee quotes the entry by hand. The site never charges
  // that total: the pay button becomes a mail button at the payment step.
  const overQuotationLine = needsQuotation(total)

  // Development only: ?closed=1 taps the closed hackathon card and brings the
  // register section into frame, so the refusal can be captured as it happens.
  useEffect(() => {
    if (!import.meta.env.DEV) return
    if (new URLSearchParams(window.location.search).get('closed') !== '1') return undefined
    const place = () => {
      const card = document.querySelector('.reg-event.is-closed')
      if (!card) return
      const room = window.innerWidth < 768 ? 160 : 300
      window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - room)
    }
    const timers = [900, 1500, 2400, 3200].map((ms) =>
      setTimeout(() => {
        const card = document.querySelector('.reg-event.is-closed')
        if (card && ms === 900) card.click()
        place()
      }, ms),
    )
    return () => timers.forEach(clearTimeout)
  }, [])

  const toggleEvent = (id) => {
    const event = eventById(id)
    if (!isBookable(event)) {
      setError(
        `${event?.title || 'That arena'} is not open for registration yet, so there is nothing to pay and no way to pay it.`,
      )
      return
    }
    setError('')
    const next = selectedIds.includes(id)
      ? selectedIds.filter((x) => x !== id)
      : [...selectedIds, id]
    setSelectedIds(next)
    setTeams((current) => emptyTeams(next, current))
  }

  const handleField = (event) => {
    const { name, value } = event.target
    if (name === 'teamName') {
      // Typing makes the name the delegate's own, so it needs no confirmation.
      setNameSource('typed')
      setNameConfirmed(true)
    }
    setForm((prev) => ({ ...prev, [name]: value }))
  }

  // Each answer narrows the next one, so a higher answer that changes clears
  // everything under it: level clears stream, course and nothing else; stream
  // clears the course. The saved copy follows, so a later docket starts where
  // this one left off.
  const chooseLevel = (value) => {
    setForm((prev) => ({ ...prev, level: value, stream: '', course: '' }))
    saveProfile({ yukti_level: value, yukti_stream: '', yukti_course: '' })
  }

  const chooseStream = (value) => {
    setForm((prev) => ({ ...prev, stream: value, course: '' }))
    saveProfile({ yukti_stream: value, yukti_course: '' })
  }

  const chooseCourse = (value) => {
    setForm((prev) => ({ ...prev, course: value }))
    saveProfile({ yukti_course: value })
  }

  const chooseYear = (value) => {
    setForm((prev) => ({ ...prev, year: value }))
    saveProfile({ yukti_year: value })
  }

  const handleMember = (eventId, index, field, value) => {
    setTeams((prev) => {
      const slots = [...(prev[eventId] || [])]
      slots[index] = { ...slots[index], [field]: value }
      return { ...prev, [eventId]: slots }
    })
  }

  const addMember = (eventId) => {
    const range = teamRange(eventById(eventId))
    setTeams((prev) => {
      const slots = [...(prev[eventId] || [])]
      if (range.max && 1 + slots.length >= range.max) return prev
      slots.push(blankMember())
      return { ...prev, [eventId]: slots }
    })
  }

  const removeMember = (eventId, index) => {
    setTeams((prev) => ({
      ...prev,
      [eventId]: (prev[eventId] || []).filter((_, i) => i !== index),
    }))
  }

  const resetForm = () => {
    setEditRegId(null)
    setSelectedIds([])
    setTeams({})
    setForm({ name: '', email: '', phone: '', college: '', level: '', stream: '', course: '', year: '', teamName: '', requirements: '' })
    setResult(null)
    setPhase('form')
    setError('')
  }

  /** Every distinct person on this docket, the lead included. */
  const docketPeople = () => {
    const names = new Set()
    if (form.name.trim()) names.add(form.name.trim().toLowerCase())
    Object.values(teams).forEach((slots) => {
      slots.forEach((member) => {
        if (member.name.trim()) names.add(member.name.trim().toLowerCase())
      })
    })
    return Math.max(1, names.size)
  }

  const buildDossier = (regId, teamName) => {
    const items = selectedEvents.map((event) => ({
      eventId: event.id,
      eventTitle: event.title,
      feeAmount: eventFee(event),
      quantity: lineQuantity(event, teamSizeFor(event.id)),
      members: (teams[event.id] || []).map((m) => m.name.trim()).filter(Boolean),
    }))
    const everyMember = new Set()
    items.forEach((item) => item.members.forEach((name) => everyMember.add(name)))
    return {
      regId,
      rootRegId: rootRegId || null,
      items,
      event: selectedEvents.map((event) => event.title).join(' \u00b7 '),
      name: (form.name || delegate?.fullName || '').trim(),
      email: (form.email || delegate?.email || '').trim(),
      phone: (form.phone || delegate?.phone || '').trim(),
      college: (form.college || delegate?.college || '').trim(),
      year: form.year,
      academicYear: academicYearText(form.level, form.year),
      level: levelLabel(form.level),
      stream: streamLabel(form.level, form.stream),
      course: form.course,
      // The delegate names their own team. Nothing here invents one: a team
      // arena without a typed name never reaches this point (validate refuses
      // it), and a solo-only docket carries no team name at all.
      teamName: (teamName || form.teamName || '').trim(),
      members: [...everyMember],
      participants: docketPeople(),
      payableAmount: total,
      specialRequirements: form.requirements.trim(),
      delegationType: selectedEvents.some((event) => teamRange(event).isTeam) ? 'Team Entry' : 'Individual Contender',
    }
  }

  const rememberLocally = (record) => {
    try {
      const list = JSON.parse(localStorage.getItem('yukti_local_registrations') || '[]')
      list.unshift(record)
      localStorage.setItem('yukti_local_registrations', JSON.stringify(list.slice(0, 40)))
    } catch {
      /* private mode: the database is the record that matters */
    }
  }

  const validate = () => {
    if (!selectedEvents.length) return 'Pick at least one arena to register for.'
    // The profile supplies the identity; the form only fills gaps when there is
    // no signed-in account behind it.
    const leadName = (form.name || delegate?.fullName || '').trim()
    const leadEmail = (form.email || delegate?.email || '').trim()
    const leadPhone = (form.phone || delegate?.phone || '').trim()
    const leadCollege = (form.college || delegate?.college || '').trim()
    if (!leadName) return 'Enter the delegate name.'
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(leadEmail)) return 'Enter a valid email address.'
    if (delegate?.email && leadEmail.toLowerCase() !== String(delegate.email).toLowerCase()) {
      return `Register with the address you signed in with (${delegate.email}). The payment proof is matched to it.`
    }
    if (leadPhone.replace(/[^0-9]/g, '').length < 10) return 'Add a phone number to your account so we can reach you.'
    if (!leadCollege) return 'Add your college to your account so it goes on the pass.'

    // Step 2 will not move on with a half-filled academic profile: the pass
    // prints it, and an empty box used to slide through without a word.
    const missingProfile = [
      ['level', 'your level', form.level],
      ['stream', 'your stream', form.stream],
      ['course', 'your course', form.course],
      ['year', 'your year of study', form.year],
    ].filter(([, , value]) => !String(value || '').trim())
    if (missingProfile.length) {
      const names = missingProfile.map(([, label]) => label)
      const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      return `Still needed on the details step: ${list}. Pick ${names.length === 1 ? 'it' : 'them'} above.`
    }

    // A team arena needs the team's own name. The site never makes one up.
    const teamArena = selectedEvents.find((event) => teamRange(event).isTeam)
    if (teamArena) {
      const typed = form.teamName.trim()
      if (!typed) return `Type your team name for ${teamArena.title}, or generate one and keep it.`
      if (typed.length < 2) return 'A team name needs at least two characters.'
      if (nameSource === 'generated' && !nameConfirmed) {
        return 'Say whether the generated team name is the one you want, or type your own.'
      }
    }

    for (const event of selectedEvents) {
      const range = teamRange(event)
      if (!range.isTeam) continue
      const slots = teams[event.id] || []
      if (slots.some((member) => !member.name.trim())) {
        return `Fill every team member name for ${event.title}, or remove the empty slot.`
      }
      const size = teamSizeFor(event.id)
      if (size < range.min) {
        return `${event.title} needs at least ${range.min} members, you included.`
      }
      if (range.max && size > range.max) {
        return `${event.title} allows at most ${range.max} members, you included.`
      }
    }
    return ''
  }

  // Step 1 to step 2. At least one arena has to be ticked, and the page goes
  // back to the top so the details are the first thing on the screen rather
  // than something below a long list.
  const goToDetails = () => {
    if (selectedEvents.length === 0) {
      setError('Pick at least one arena first.')
      return
    }
    setError('')
    setScreen('details')
    try {
      window.history.pushState({ regStep: 'details' }, '')
    } catch {
      /* history refused: the step still changes, only Back cannot undo it */
    }
    const section = document.getElementById('register')
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  // Fills the box with a name nobody has taken. It is only a starting point:
  // the delegate can reroll as often as they like, edit it, or keep it, and
  // the form will not submit a generated name until they say they want it.
  const generateTeamName = async () => {
    setNameBusy(true)
    try {
      const suggestion = await suggestUniqueTeamName()
      setForm((prev) => ({ ...prev, teamName: suggestion }))
      setNameSource('generated')
      setNameConfirmed(false)
    } finally {
      setNameBusy(false)
    }
  }

  const keepGeneratedName = () => {
    setNameConfirmed(true)
  }

  const typeOwnName = () => {
    setForm((prev) => ({ ...prev, teamName: '' }))
    setNameSource('typed')
    setNameConfirmed(true)
    const field = document.querySelector('input[name="teamName"]')
    if (field) field.focus()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    setError('')
    setPhase('paying')

    const regId = editRegId || newDocketId()
    // Exactly what the delegate typed, or nothing at all. No fallback name.
    const teamName = form.teamName.trim()
    const dossier = buildDossier(regId, teamName)
    const pending = {
      ...dossier,
      status: 'Pending Payment',
      paymentMethod: razorpayReady ? 'Razorpay' : 'UPI QR',
    }

    const saved = await submitToPostgres(pending)
    if (!saved.success) {
      setPhase('form')
      // The server's own words when it refused on purpose (an open docket
      // already waiting, an arena already on the pass), the plain fallback
      // when it could not be reached at all.
      const refused = saved.error && saved.error.message && !/^Database error/.test(saved.error.message)
      setError(
        refused
          ? saved.error.message
          : 'We could not reach the registration server. Check the connection and press the button again.',
      )
      return
    }

    rememberLocally(pending)
    submitToGoogleSheets(pending)
    if (editRegId && onDocketEdited) onDocketEdited()

    if (!razorpayReady || overQuotationLine) {
      // The docket is written. Below the quotation line the delegate now pays:
      // UPI QR with their code, then a screenshot, which a human verifies.
      // Above it the payment step asks the committee for a quotation instead,
      // so no order is ever opened for a total the site does not take.
      setResult(pending)
      setPhase('pay')
      return
    }

    try {
      const order = await createOrder(regId)
      const payment = await openRazorpayCheckout({
        order,
        description: `${dossier.items.length} ${dossier.items.length === 1 ? 'arena' : 'arenas'} \u00b7 ${regId}`,
      })

      if (!payment) {
        // The delegate closed the checkout. The docket stays as Pending Payment.
        setResult(pending)
        setPhase('done')
        return
      }

      const verified = await verifyPayment({
        regId,
        orderId: payment.razorpay_order_id,
        paymentId: payment.razorpay_payment_id,
        signature: payment.razorpay_signature,
      })

      const paid = {
        ...pending,
        status: verified.status || 'Payment Verified & Confirmed',
        paymentMethod: 'Razorpay',
        razorpayPaymentId: payment.razorpay_payment_id,
        razorpayOrderId: payment.razorpay_order_id,
      }
      rememberLocally(paid)
      submitToGoogleSheets(paid)
      setResult(paid)
      setPhase('done')
    } catch (err) {
      setResult(pending)
      setPhase('done')
      setError(
        `${err.message || 'The payment did not complete.'} Your docket ${regId} is saved as Pending Payment, so nothing is lost.`,
      )
    }
  }

  const receiptDossier = result
    ? {
        regId: result.regId,
        name: result.name,
        college: result.college,
        event: result.event,
        fee: formatRupees(result.payableAmount),
        status: result.status,
        date: new Date().toLocaleDateString('en-IN'),
        time: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      }
    : null

  // An arena whose entry the console has closed stays listed and explained: no
  // checkbox, no fee, no line it can become. There is no payment path to hide
  // because there is nothing to buy.
  const renderClosedCard = (event) => (
    <div
      key={event.id}
      className="reg-event is-closed"
      aria-disabled="true"
      onClick={() =>
        setError(
          `${event.title} is not open for registration yet, so there is nothing to pay and no way to pay it.`,
        )
      }
      style={{ cursor: 'not-allowed' }}
    >
      <span className="reg-event-body">
        <span className="reg-event-title">
          {event.title}
        </span>
        <span className="reg-event-meta">{event.teamSize}</span>
        <span className="reg-closed-line">COMING SOON &middot; ENTRY NOT OPEN</span>
      </span>
      <span className="reg-event-fee mono" style={{ color: '#8b7fa6' }}>
        Soon
      </span>
    </div>
  )

  const renderEventCard = (event) => {
    if (!isBookable(event)) return renderClosedCard(event)
    const checked = selectedIds.includes(event.id)
    const ok = !courseChosen || qualifies(event, profile)
    const teamEvent = teamRange(event).isTeam
    return (
      <label
        key={event.id}
        className={`reg-event${checked ? ' is-on' : ''}`}
        style={ok ? undefined : { opacity: 0.62, borderColor: 'rgba(148,163,184,0.35)' }}
      >
        <input type="checkbox" checked={checked} onChange={() => toggleEvent(event.id)} />
        <span className="reg-event-mark" aria-hidden="true" />
        <span className="reg-event-body">
          <span className="reg-event-title">{event.title}</span>
          <span className="reg-event-meta">
            {event.teamSize}
            {teamEvent ? ' \u00b7 members named here' : ''}
          </span>
          {audienceLine(event) && (
            <span
              style={{
                fontSize: '0.72rem',
                marginTop: '2px',
                color: event.id === 'hackathon-nexus' ? '#F5D77F' : '#94a3b8',
              }}
            >
              {audienceLine(event)}
            </span>
          )}
          {!ok && (
            <span style={{ fontSize: '0.72rem', marginTop: '2px', color: '#e8a1a1' }}>
              Not eligible for you &mdash; {audienceLine(event)}
            </span>
          )}
        </span>
        <span className="reg-event-fee mono">{formatRupees(eventFee(event))}</span>
      </label>
    )
  }

  const renderTeamEditor = (event) => {
    const range = teamRange(event)
    const slots = teams[event.id] || []
    const size = teamSizeFor(event.id)
    return (
      <div className="reg-team" key={event.id}>
        <div className="reg-team-head">
          <div>
            <strong>{event.title}</strong>
            <span className="reg-team-rule">
              {range.min === range.max
                ? `exactly ${range.min} members`
                : `${range.min} to ${range.max} members`}
              {chargesPerParticipantNote(event, size)}
            </span>
            <span style={{ display: 'block', fontSize: '0.76rem', color: '#94a3b8', marginTop: '4px' }}>
              Name your team members now, here. You can change them from your docket until you pay.
            </span>
          </div>
          <span className="reg-pill mono">{size}</span>
        </div>

        <div className="reg-member reg-member-lead">
          <span className="mono gold">Lead</span>
          <strong>{form.name.trim() || 'The delegate above'}</strong>
        </div>

        {slots.map((member, index) => (
          <div className="reg-member" key={`${event.id}-${index}`}>
            <input
              className="portal-input"
              value={member.name}
              onChange={(e) => handleMember(event.id, index, 'name', e.target.value)}
              placeholder={`Member ${index + 2} name`}
            />
            <input
              className="portal-input"
              value={member.role}
              onChange={(e) => handleMember(event.id, index, 'role', e.target.value)}
              placeholder="Role (optional)"
            />
            {size > range.min && (
              <button
                type="button"
                className="reg-remove"
                onClick={() => removeMember(event.id, index)}
                title="Remove member"
              >
                &#10005;
              </button>
            )}
          </div>
        ))}

        {(!range.max || size < range.max) && (
          <button type="button" className="reg-add" onClick={() => addMember(event.id)}>
            + Add team member
          </button>
        )}
      </div>
    )
  }

  if (phase === 'pay' && result) {
    return (
      <section className="section reg-section" id="register">
        <div className="reg-wrap">
          <RegStepper step={3} />
          {needsQuotation(result.payableAmount) ? (
            <QuotationRequestPanel
              regId={result.regId}
              amount={result.payableAmount}
              items={result.items}
              email={result.email}
              session={delegate}
              onEdit={() => {
                setEditRegId(result.regId)
                setError('')
                setPhase('form')
              }}
              onBack={() => setPhase('done')}
            />
          ) : (
          <UpiPaymentPanel
            regId={result.regId}
            amount={result.payableAmount}
            email={result.email}
            session={delegate}
            onEdit={() => {
              // Back to the form with everything still in it, writing to the
              // docket that already exists: same id, same payment code.
              setEditRegId(result.regId)
              setError('')
              setPhase('form')
            }}
            onDone={(payment) => {
              const submitted = { ...result, status: payment.status, paymentCode: payment.code }
              rememberLocally(submitted)
              submitToGoogleSheets(submitted)
              setResult(submitted)
              setPhase('done')
            }}
            onBack={() => setPhase('done')}
          />
          )}
        </div>
      </section>
    )
  }

  if (phase === 'done' && result) {
    const statusText = String(result.status || '').toLowerCase()
    const paid = statusText.includes('verified') || statusText.includes('confirmed')
    const submitted = !paid && statusText.includes('submitted')
    // Above the quotation line nothing is payable on the site, so the reference
    // page must never tell the delegate to pay by UPI: the next step is the
    // committee's quotation.
    const quoted = !paid && !submitted && needsQuotation(result.payableAmount)
    return (
      <section className="section reg-section" id="register">
        <div className="reg-wrap">
          <div className="reg-done">
            <span className="mono gold">
              {paid ? 'Payment verified' : submitted ? 'Payment sent for verification' : 'Reference reserved'}
            </span>
            <h2>{paid ? 'You are in.' : submitted ? 'Proof received.' : 'Your reference is open.'}</h2>
            <div className="reg-done-docket mono">{result.regId}</div>
            {result.paymentCode && (
              <div className="reg-done-code">
                <span className="mono">Payment code</span>
                <strong className="mono">{result.paymentCode}</strong>
              </div>
            )}
            <p className="reg-done-lead">
              {paid
                ? 'Your seats are confirmed. Your delegate pass is on its way to the address you registered with.'
                : quoted
                  ? `Your selection comes to ${formatRupees(result.payableAmount)}, which is above ${formatRupees(QUOTATION_LIMIT)}, so the committee quotes it by hand. Open this reference and press the mail button: it sends them your arenas, each fee and the total, and they reply with the quotation and how to pay.`
                : submitted
                  ? 'Your screenshot is with the committee. Nothing confirms automatically: a committee member opens your proof and marks it verified, and your delegate pass is mailed the moment they do. Keep this reference number.'
                  : 'We have your details. Payment is pending verification: pay by UPI QR with your payment code, then upload the screenshot of the payment. Your pass is mailed once a committee member verifies it.'}
            </p>

            <ul className="reg-done-list">
              {result.items.map((item) => (
                <li key={item.eventId}>
                  <span>{item.eventTitle}</span>
                  <span className="mono">{formatRupees(item.feeAmount * item.quantity)}</span>
                </li>
              ))}
            </ul>
            <div className="reg-done-total">
              <span>Total</span>
              <strong>{formatRupees(result.payableAmount)}</strong>
            </div>

            {error && <p className="reg-error">{error}</p>}

            <div className="reg-done-actions">
              <button type="button" className="btn" onClick={() => setShowReceipt(true)}>
                View receipt
              </button>
              {onOpenPass && (
                <button type="button" className="btn ghost" onClick={onOpenPass}>
                  Open my delegate pass
                </button>
              )}
              {onBackToDockets && (
                <button type="button" className="btn ghost" onClick={onBackToDockets}>
                  Back to my dockets
                </button>
              )}
              <button type="button" className="btn ghost" onClick={() => { setEditRegId(null); resetForm(); if (onDocketEdited) onDocketEdited() }}>
                Start another docket
              </button>
            </div>
          </div>
        </div>
        {showReceipt && receiptDossier && (
          <ReceiptModal
            dossier={receiptDossier}
            passUrl="/pass"
            onOpenPass={onOpenPass}
            onClose={() => setShowReceipt(false)}
          />
        )}
      </section>
    )
  }

  const teamEvents = selectedEvents.filter((event) => teamRange(event).isTeam)

  // The ₹350 arenas carry the ₹50 food coupon; the hackathon does not.
  const couponArenas = selectedEvents.filter((event) => event.id !== 'hackathon-nexus')
  const hackathonOnly = selectedEvents.length > 0 && couponArenas.length === 0

  return (
    <section className="section reg-section" id="register">
      <div className="reg-wrap">
        <header className="reg-head">
          <div className="mono">Delegate registration</div>
          <Heading>
            Claim your <span className="gold">arena.</span>
          </Heading>
          <p className="reg-lead">
            Pick every arena you want to compete in, from one to every open arena. One docket, one fee,
            one delegate pass. Team arenas collect their own roster here as well.
          </p>
          <p style={{ color: '#94a3b8', fontSize: '0.82rem', margin: '0 0 4px' }}>
            Full detail on every arena:{' '}
            <a href="/events/management" style={{ color: '#F5D77F' }}>management events</a>
            {' '}and{' '}
            <a href="/events/cultural" style={{ color: '#F5D77F' }}>cultural events</a>.
          </p>
        </header>

        <RegStepper step={screen === 'details' ? 2 : 1} />

        <form className="reg-grid" onSubmit={handleSubmit}>
          <div className="reg-main">
            {screen === 'arenas' && (
            <div className="reg-block screen-slide" key="arenas">
              <div className="reg-block-head">
                <div>
                  <span className="mono gold">Step 01</span>
                  <h3>Choose your arenas</h3>
                </div>
                <span className="reg-pill mono">{selectedEvents.length} selected</span>
              </div>

              {editRegId && (
                <div style={{ border: '1px solid rgba(245,215,127,0.45)', borderRadius: '12px', padding: '12px 14px', margin: '0 0 14px', background: 'rgba(197,155,60,0.08)' }}>
                  <p style={{ color: '#F5D77F', fontSize: '0.84rem', margin: 0 }}>
                    Continuing docket {editRegId}. Your arenas and team rosters are as you left them; change what you need and save.
                  </p>
                </div>
              )}

              {rootRegId && !editRegId && (
                <div style={{ border: '1px solid rgba(245,215,127,0.45)', borderRadius: '12px', padding: '12px 14px', margin: '0 0 14px', background: 'rgba(197,155,60,0.08)' }}>
                  <p style={{ color: '#F5D77F', fontSize: '0.84rem', margin: 0 }}>
                    You already hold a pass. This does not make a second one: these arenas are added
                    to the pass you have, and this booking is paid separately.
                  </p>
                  <p style={{ color: '#b9aecb', fontSize: '0.78rem', margin: '6px 0 0' }}>
                    Reference number {rootRegId}
                  </p>
                </div>
              )}
              <div style={{ margin: '0 0 18px' }}>
                <label className="mono" htmlFor="arena-search" style={{ display: 'block', fontSize: '0.66rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: '#cbb9a0', marginBottom: '8px' }}>
                  Find an arena
                </label>
                <input
                  id="arena-search"
                  className="portal-input"
                  type="search"
                  value={arenaQuery}
                  onChange={(e) => setArenaQuery(e.target.value)}
                  placeholder="Search by name or domain, for example FINTORUM or dance"
                  autoComplete="off"
                />
                {query && (
                  <p style={{ color: '#94a3b8', fontSize: '0.76rem', margin: '8px 0 0' }}>
                    {shownCount === 0
                      ? `No arena matches that. Clear the box to see all ${arenaTotal}.`
                      : `${shownCount} arena${shownCount === 1 ? '' : 's'} match. Clear the box to see all ${arenaTotal}.`}
                  </p>
                )}
              </div>

              {shownManagement.length > 0 && (
                <>
                  <div className="reg-track mono">Management events &middot; {shownManagement.filter(isBookable).length}</div>
                  <div className="reg-event-grid">{shownManagement.map(renderEventCard)}</div>
                </>
              )}

              {shownCultural.length > 0 && (
                <>
                  <div className="reg-track mono">Cultural tracks &middot; {shownCultural.filter(isBookable).length}</div>
                  <div className="reg-event-grid">{shownCultural.map(renderEventCard)}</div>
                </>
              )}
            </div>
            )}

            {screen === 'details' && (
            <>
            <div className="reg-block screen-slide" key="details">
              <div className="reg-block-head">
                <div>
                  <span className="mono gold">Step 02</span>
                  <h3>Delegate details</h3>
                </div>
              </div>

              {signedIn ? (
                <p style={{ color: '#cbd5e1', fontSize: '0.88rem', lineHeight: 1.6, margin: '0 0 14px' }}>
                  Registering as <strong style={{ color: '#f8fafc' }}>{delegate.fullName || form.name || delegate.email}</strong>
                  {delegate.phone ? <> &middot; {delegate.phone}</> : null}
                  {delegate.college ? <> &middot; {delegate.college}</> : null}
                  <br />
                  These come from your account, so there is nothing to retype here.
                </p>
              ) : (
                <>
                  <div className="fields-row-2">
                    <div className="field-group">
                      <label className="mono">Full name *</label>
                      <input className="portal-input" name="name" value={form.name} onChange={handleField} placeholder="As printed on your college ID" required />
                    </div>
                    <div className="field-group">
                      <label className="mono">Email *</label>
                      <input className="portal-input" type="email" name="email" value={form.email} onChange={handleField} placeholder="delegate@institution.edu" required />
                    </div>
                  </div>

                  <div className="fields-row-2">
                    <div className="field-group">
                      <label className="mono">College / institution *</label>
                      <input className="portal-input" name="college" value={form.college} onChange={handleField} placeholder="e.g. TSM Madurai" required />
                    </div>
                    <div className="field-group">
                      <label className="mono">WhatsApp number *</label>
                      <input className="portal-input" type="tel" name="phone" value={form.phone} onChange={handleField} placeholder="+91 98765 43210" required />
                    </div>
                  </div>
                </>
              )}

              <div className="fields-row-2">
                <div className="field-group">
                  <label className="mono">Level</label>
                  <select className="portal-input reg-select" name="level" value={form.level} onChange={(event) => chooseLevel(event.target.value)}>
                    <option value="">Choose your level</option>
                    {LEVELS.map((level) => (
                      <option key={level.id} value={level.id}>{level.label}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label className="mono">Stream</label>
                  <select
                    className="portal-input reg-select"
                    name="stream"
                    value={form.stream}
                    disabled={!form.level}
                    onChange={(event) => chooseStream(event.target.value)}
                  >
                    <option value="">{form.level ? 'Choose your stream' : 'Pick a level first'}</option>
                    {streamsFor(form.level).map((stream) => (
                      <option key={stream.id} value={stream.id}>{stream.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="fields-row-2">
                <div className="field-group">
                  <label className="mono">Course</label>
                  <select
                    className="portal-input reg-select"
                    name="course"
                    value={form.course}
                    disabled={!form.stream}
                    onChange={(event) => chooseCourse(event.target.value)}
                  >
                    <option value="">{form.stream ? 'Choose your course' : 'Pick a stream first'}</option>
                    {coursesFor(form.stream).map((course) => (
                      <option key={course} value={course}>{course}</option>
                    ))}
                  </select>
                </div>
                <div className="field-group">
                  <label className="mono">Year</label>
                  <select className="portal-input reg-select" name="year" value={form.year} onChange={(event) => chooseYear(event.target.value)}>
                    <option value="">Choose your year</option>
                    {YEARS.map((year) => (
                      <option key={year} value={year}>{year}</option>
                    ))}
                  </select>
                </div>
              </div>

              <span style={{ display: 'block', marginTop: '-6px', marginBottom: '14px', fontSize: '0.72rem', color: '#94a3b8' }}>
                Each answer narrows the next. The arenas you qualify for move to the top; nothing is hidden.
              </span>

              <div>
                <div className="field-group">
                  <label className="mono">{teamEvents.length > 0 ? 'Team name *' : 'Team name (optional)'}</label>
                  <div className="reg-name-row">
                    <input
                      className="portal-input"
                      name="teamName"
                      value={form.teamName}
                      onChange={handleField}
                      maxLength={40}
                      aria-required={teamEvents.length > 0}
                      placeholder={teamEvents.length > 0 ? 'Type your team name' : 'Only for team arenas'}
                    />
                    <button
                      type="button"
                      className="reg-suggest"
                      title="Fill the box with a name you can reroll or edit"
                      disabled={nameBusy}
                      onClick={generateTeamName}
                    >
                      {nameBusy ? 'Naming\u2026' : form.teamName.trim() ? 'Reroll' : 'Generate a name'}
                    </button>
                  </div>
                  {nameSource === 'generated' && !nameConfirmed ? (
                    <div className="reg-name-confirm">
                      <span>Is this name okay, or would you rather set your own?</span>
                      <div className="reg-name-confirm-actions">
                        <button type="button" className="btn" onClick={keepGeneratedName}>Keep this name</button>
                        <button type="button" className="btn ghost" disabled={nameBusy} onClick={generateTeamName}>Try another</button>
                        <button type="button" className="delegate-link" onClick={typeOwnName}>I&rsquo;ll type my own</button>
                      </div>
                    </div>
                  ) : (
                    <span style={{ display: 'block', marginTop: '4px', fontSize: '0.72rem', color: '#94a3b8' }}>
                      {teamEvents.length > 0
                        ? 'You name your team. Generate only fills the box.'
                        : 'Only needed if you add a team arena.'}
                    </span>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label className="mono">Anything we should know (optional)</label>
                <textarea
                  className="portal-input reg-textarea"
                  name="requirements"
                  value={form.requirements}
                  onChange={handleField}
                  rows={3}
                  placeholder="Accessibility needs, dietary notes for the food coupon, instrument requirements"
                />
              </div>
            </div>

            {teamEvents.length > 0 && (
              <div className="reg-block">
                <div className="reg-block-head">
                  <div>
                    <span className="mono gold">Step 03</span>
                    <h3>Teams for your arenas</h3>
                  </div>
                  <span className="reg-pill mono">{teamEvents.length} team {teamEvents.length === 1 ? 'arena' : 'arenas'}</span>
                </div>
                <p className="reg-note">
                  Each arena has its own team, so you can bring a different squad to each one. You are
                  the lead in every roster below.
                </p>
                {teamEvents.map(renderTeamEditor)}
              </div>
            )}
            </>
            )}
          </div>

          <aside className="reg-summary">
            <div className="reg-summary-card">
              <span className="mono gold">Your docket</span>
              {selectedEvents.length === 0 ? (
                <p className="reg-empty">No arena picked yet. Tick the ones you want to enter.</p>
              ) : (
                <ul className="reg-lines">
                  {selectedEvents.map((event) => (
                    <li key={event.id}>
                      <div>
                        <strong>{event.title}</strong>
                        <span className="reg-line-note">{feeBreakdown(event, teamSizeFor(event.id))}</span>
                      </div>
                      <span className="mono">{formatRupees(lineTotal(event, teamSizeFor(event.id)))}</span>
                    </li>
                  ))}
                </ul>
              )}

              {outsideAudience.length > 0 && (
                <div
                  style={{
                    margin: '0 0 12px',
                    padding: '10px 12px',
                    border: '1px solid rgba(232,161,161,0.55)',
                    borderRadius: '8px',
                    background: 'rgba(232,161,161,0.08)',
                    color: '#f0b8b8',
                    fontSize: '0.82rem',
                    lineHeight: 1.5,
                  }}
                >
                  Outside what you told us: {outsideAudience.map((event) => `${event.title} (${audienceLine(event).replace(/^Open to /, 'open to ')})`).join('; ')}.
                  You can still enter, but the committee may not accept the entry.
                </div>
              )}
              {screen === 'details' && (
                <div className="reg-total">
                  <span>Total payable</span>
                  <strong>{formatRupees(total)}</strong>
                </div>
              )}

              {screen === 'arenas' ? (
                <button type="button" className="btn reg-submit" onClick={goToDetails}>
                  {selectedEvents.length === 0
                    ? 'Pick an arena to continue'
                    : `Proceed to delegate details \u00b7 ${formatRupees(total)}`}
                </button>
              ) : (
                <>
                  <button type="submit" className="btn reg-submit" disabled={phase === 'paying'}>
                    {phase === 'paying'
                      ? 'Saving your docket'
                      : editRegId
                        ? `Update docket and continue \u00b7 ${formatRupees(total)}`
                        : overQuotationLine
                          ? `Next: request a quotation \u00b7 ${formatRupees(total)}`
                          : razorpayReady
                            ? `Next: pay ${formatRupees(total)}`
                            : `Next: payment \u00b7 ${formatRupees(total)}`}
                  </button>
                  <button
                    type="button"
                    className="reg-back"
                    onClick={() => {
                      const state = window.history.state
                      if (state && state.regStep === 'details') window.history.back()
                      else setScreen('arenas')
                    }}
                  >
                    Back to the arenas
                  </button>
                </>
              )}

              {error && (
                <p className={/already have docket/i.test(error) ? 'reg-notice' : 'reg-error'}>
                  {/already have docket/i.test(error)
                    ? `${error} Nothing was lost: that docket is yours, and paying it or cancelling it takes one tap in the list above.`
                    : error}
                </p>
              )}

              <p className="reg-fineprint">
                {overQuotationLine
                  ? `Your total is above ${formatRupees(QUOTATION_LIMIT)}, so the committee quotes it by hand. Your docket is saved first, then the payment step mails them your arenas, their fees and the total; they reply with the quotation and how to pay.`
                  : razorpayReady
                    ? 'Payment runs through Razorpay. Your docket is saved first, so a dropped payment never loses your seats.'
                    : 'Your docket is saved first, then you pay by UPI QR with a code we give you. A committee member verifies the payment, and the pass then shows in your account: download it as a PDF, or ask for it by mail.'}
              </p>
              <p className="reg-fineprint">
                {hackathonOnly
                  ? 'Your docket includes the delegate pass and the event briefs. The hackathon does not carry the \u20b950 food coupon.'
                  : 'Every registered participant gets the delegate pass, the event briefs and a \u20b950 food coupon.'}
              </p>
            </div>
          </aside>
        </form>
      </div>

    </section>
  )
}

/**
 * The three-step stepper above the register flow.
 *
 * Three numbered circles on one line. A finished step is a plain gold outline
 * and the path behind it glows gold; the step you are on is a filled gold
 * circle with a slow pulse, not a hard blink; a step you have not reached is
 * muted. Under prefers-reduced-motion the pulse becomes a static ring, so the
 * current step is still obvious without anything moving.
 */
function RegStepper({ step }) {
  const steps = ['Arenas', 'Details', 'Payment']
  const filled = ((Math.min(step, 3) - 1) / 2) * 100
  return (
    <div className="reg-stepper" aria-label={`Step ${step} of 3`}>
      <div className="reg-stepper-track" aria-hidden="true">
        <span style={{ width: `${filled}%` }} />
      </div>
      {steps.map((label, i) => {
        const n = i + 1
        const cls = n < step ? 'is-done' : n === step ? 'is-current' : 'is-ahead'
        return (
          <div key={label} className={`reg-step ${cls}`}>
            <span className="reg-step-dot mono">{n}</span>
            <span className="reg-step-label mono">{label}</span>
          </div>
        )
      })}
    </div>
  )
}

/** "Open to engineering students, UG and PG" — said on the card, not later. */
function audienceLine(event) {
  const words = String(event?.eligibility?.targetAudience || '').trim()
  if (!words) return ''
  if (/^open to/i.test(words)) return words
  return `Open to ${words}`
}

/** " · ₹300 per participant" when the arena charges each member. */
function chargesPerParticipantNote(event, size) {
  if (event?.participationType !== 'team') return ''
  if (event?.feeStructure?.chargedPer !== 'individual') return ''
  return ` \u00b7 ${formatRupees(eventFee(event))} per participant (${formatRupees(eventFee(event) * size)} for ${size})`
}
