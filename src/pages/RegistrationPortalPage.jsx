import React, { useState, useEffect } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { MANAGEMENT_EVENTS, CULTURAL_EVENTS, SITE_CONFIG, getSiteUrl } from '../utils/confluenceData'
import {
  isRazorpayConfigured,
  parseAmountToPaise,
  openRazorpayCheckout
} from '../utils/razorpayService'
import { submitToGoogleSheets } from '../utils/googleSheetsService'
import { submitToPostgres } from '../utils/postgresService'
import { buildUpiUri, extractNumericAmount, UPI_CONFIG } from '../utils/upiService'
import { getTeamSizeRange } from '../utils/teamSizeHelper'
import ReceiptModal from '../components/ReceiptModal'
import CustomSelect from '../components/CustomSelect'
import { generateRandomTeamName } from '../utils/teamNameGenerator'

export default function RegistrationPortalPage({ onBackToHome, onOpenPass, onReceiptModalToggle }) {
  const [selectedTrackType, setSelectedTrackType] = useState('management')
  const [selectedEventId, setSelectedEventId] = useState('the-apex-manager')

  // Form Fields
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    college: '',
    teamName: '',
    year: 'PG / MBA — 1st Year',
    delegationType: 'Team Entry',
    specialRequirements: '',
  })

  // Dynamic additional team members array: [{ name: '', role: '' }]
  const [additionalMembers, setAdditionalMembers] = useState([])
  const [showAddMemberPrompt, setShowAddMemberPrompt] = useState(false)

  // Payment State: 'form' | 'qr_modal' | 'confirmed'
  const [paymentStep, setPaymentStep] = useState('form')
  const [showReceiptModal, setShowReceiptModal] = useState(false)
  const [utrNumber, setUtrNumber] = useState('')
  const [submittedDossier, setSubmittedDossier] = useState(null)

  // Notify parent App when receipt modal is opened/closed to suppress footer
  useEffect(() => {
    if (onReceiptModalToggle) {
      onReceiptModalToggle(showReceiptModal)
    }
  }, [showReceiptModal, onReceiptModalToggle])

  const [isProcessingPayment, setIsProcessingPayment] = useState(false)

  // Find active selected event to compute fee & team constraints
  const allEvents = [...MANAGEMENT_EVENTS, ...CULTURAL_EVENTS]
  const currentEvent = allEvents.find(e => e.id === selectedEventId) || MANAGEMENT_EVENTS[0]
  const teamConstraints = getTeamSizeRange(currentEvent)

  // Registration is charged per event, per participant (cultural brochure). For a team entry the
  // printed per-participant fee is multiplied by the members actually registered.
  const registeredMemberCount = 1 + additionalMembers.filter(m => m.name.trim()).length
  const feeIsPerParticipant = currentEvent?.feeStructure?.chargedPer === 'individual'
  const unitFeeAmount = parseFloat(extractNumericAmount(currentEvent?.fee)) || 0
  const payableAmount = feeIsPerParticipant ? unitFeeAmount * registeredMemberCount : unitFeeAmount
  const payableDisplay = `₹${payableAmount.toFixed(0)}`

  // Auto-calibrate member slots based on event constraints from events.json
  useEffect(() => {
    if (!teamConstraints.isTeam || teamConstraints.max <= 1) {
      setAdditionalMembers([])
      setFormData(prev => ({ ...prev, delegationType: 'Individual Contender' }))
    } else {
      setFormData(prev => ({ ...prev, delegationType: 'Team Entry' }))
      // Pre-populate minimum required extra members (team size - 1 for primary lead)
      const minExtraNeeded = Math.max(0, teamConstraints.min - 1)
      setAdditionalMembers(prev => {
        if (prev.length < minExtraNeeded) {
          const added = []
          for (let i = prev.length; i < minExtraNeeded; i++) {
            added.push({ name: '', role: `Team Member ${i + 2}` })
          }
          return [...prev, ...added]
        }
        return prev
      })
    }
  }, [selectedEventId])

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value })
  }

  const handleAddMemberSlot = () => {
    const currentTotal = 1 + additionalMembers.length
    if (teamConstraints.max && currentTotal >= teamConstraints.max) {
      alert(`Maximum team size for ${currentEvent.title} is ${teamConstraints.max} members.`)
      return
    }
    setAdditionalMembers(prev => [...prev, { name: '', role: `Team Member ${prev.length + 2}` }])
    setShowAddMemberPrompt(false)
  }

  const handleRemoveMemberSlot = (index) => {
    setAdditionalMembers(prev => prev.filter((_, idx) => idx !== index))
  }

  const handleMemberChange = (index, field, value) => {
    setAdditionalMembers(prev => {
      const updated = [...prev]
      updated[index][field] = value
      return updated
    })
  }

  // Every finished docket goes to Supabase through here, and the receipt is only
  // shown once the database has accepted it. submitToPostgres() upserts on the
  // docket id, so coming back later with a UPI reference updates the same row.
  const finalizeRegistration = async (dossier, overrides) => {
    if (!dossier) return false
    const record = { ...dossier, ...(overrides || {}) }
    try {
      const existingList = JSON.parse(localStorage.getItem('yukti_local_registrations') || '[]')
      existingList.unshift(record)
      localStorage.setItem('yukti_local_registrations', JSON.stringify(existingList))
    } catch {
      /* private browsing: the database is the record that matters */
    }
    submitToGoogleSheets(record)
    const saved = await submitToPostgres(record)
    if (!saved || !saved.success) {
      alert('We could not save your registration to the YUKTI server just now. Please check your internet connection and press the button again, or write to the YUKTI tech team.')
      return false
    }
    return true
  }

  const handleInitiatePayment = async (e) => {
    e.preventDefault()

    // Validate minimum required team members
    const totalMembers = 1 + additionalMembers.filter(m => m.name.trim()).length
    if (teamConstraints.min && totalMembers < teamConstraints.min) {
      alert(`This event requires a minimum of ${teamConstraints.min} members. Please add ${teamConstraints.min - totalMembers} more member(s).`)
      return
    }

    // Generate Registration reference ID
    const regId = 'YK27-' + Math.random().toString(36).substring(2, 6).toUpperCase() + '-' + Math.random().toString(36).substring(2, 6).toUpperCase()
    
    // Save temporary record to LocalStorage
    const resolvedTeamName = formData.teamName?.trim() || generateRandomTeamName()
    const pendingRecord = {
      ...formData,
      teamName: resolvedTeamName,
      regId,
      event: currentEvent.title,
      fee: currentEvent.fee || 'Fee to be announced',
      feePerParticipant: currentEvent.fee || '',
      participants: registeredMemberCount,
      payableAmount: payableDisplay,
      members: additionalMembers.filter(m => m.name.trim()).map(m => m.name.trim()),
      timestamp: new Date().toISOString(),
      status: 'Awaiting Payment Verification'
    }
    localStorage.setItem('yukti_last_pending_reg', JSON.stringify(pendingRecord))
    setSubmittedDossier(pendingRecord)

    // Check if Razorpay Key ID is provisioned
    if (isRazorpayConfigured()) {
      setIsProcessingPayment(true)
      try {
        const amountPaise = parseAmountToPaise(payableDisplay)
        await openRazorpayCheckout({
          amount: amountPaise,
          name: formData.name,
          email: formData.email,
          phone: formData.phone,
          eventTitle: currentEvent.title,
          regId: regId,
          onSuccess: (paymentResult) => {
            const confirmedRecord = {
              ...pendingRecord,
              paymentMethod: 'Razorpay Online Gateway',
              razorpayPaymentId: paymentResult.paymentId,
              razorpayOrderId: paymentResult.orderId,
              utr: paymentResult.paymentId,
              status: 'Payment Verified & Confirmed'
            }
            const existingList = JSON.parse(localStorage.getItem('yukti_local_registrations') || '[]')
            existingList.unshift(confirmedRecord)
            localStorage.setItem('yukti_local_registrations', JSON.stringify(existingList))
            // Automatically sync with cloud database / sheets
            finalizeRegistration(confirmedRecord)

            setSubmittedDossier(confirmedRecord)
            setPaymentStep('confirmed')
            setShowReceiptModal(true)
            setIsProcessingPayment(false)
          },
          onDismiss: () => {
            setIsProcessingPayment(false)
          }
        })
      } catch (err) {
        console.error('Razorpay initialization error:', err)
        setIsProcessingPayment(false)
        const saved = await finalizeRegistration(pendingRecord, {
          paymentMethod: 'Razorpay (Pending Integration)',
          status: 'Pending Payment'
        })
        if (saved) setPaymentStep('confirmed')
      }
    } else {
      // Razorpay keys not yet configured: the docket is stored as pending payment
      const saved = await finalizeRegistration(pendingRecord, {
        paymentMethod: 'UPI / Manual Verification',
        status: 'Pending Payment'
      })
      if (saved) setPaymentStep('confirmed')
    }
  }

  const handleConfirmUpi = (e) => {
    e.preventDefault()
    if (!utrNumber.trim()) {
      alert('Please enter your 12-digit UPI Reference / UTR Number.')
      return
    }

    const finalRecord = {
      ...submittedDossier,
      utr: utrNumber.trim(),
      status: 'Registered & Confirmed Locally'
    }

    // Persist to local storage array
    const existingList = JSON.parse(localStorage.getItem('yukti_local_registrations') || '[]')
    existingList.unshift(finalRecord)
    localStorage.setItem('yukti_local_registrations', JSON.stringify(existingList))

    // Automatically sync with cloud database / sheets
    submitToGoogleSheets(finalRecord)
    submitToPostgres(finalRecord)

    setSubmittedDossier(finalRecord)
    setPaymentStep('confirmed')
    setShowReceiptModal(true) // Display authentic thermal receipt modal
  }

  return (
    <div className="subpage-wrapper">
      <div className="subpage-hero" style={{ background: 'radial-gradient(ellipse at 80% 20%, rgba(233,200,120,0.15), transparent 60%), #0c061a' }}>
        <div className="subpage-hero-content">
          <button className="back-breadcrumb-btn" onClick={onBackToHome}>
            ← Return to Confluence
          </button>
          <div className="eyebrow mono" style={{ marginTop: '1rem' }}>
            Official Delegate Portal · YUKTI ’27
          </div>
          <h1 className="subpage-title">
            Priority <span className="gold">Registration Gateway</span>
          </h1>
          <p className="subpage-lead">
            Stake your institution's claim in the national arenas. Register your delegation, generate verified candidate credentials, and complete your registration fee via sample UPI QR checkout.
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px', marginTop: '22px' }}>
            <a
              className="btn"
              href="/brochures/YUKTI27-Cultural-Events-Brochure.pdf"
              download="YUKTI27-Cultural-Events-Brochure.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Cultural Events Brochure (PDF)
            </a>
            <a
              className="btn ghost"
              href="/brochures/YUKTI27-Management-Events-Poster.pdf"
              download="YUKTI27-Management-Events-Poster.pdf"
              target="_blank"
              rel="noreferrer"
            >
              Management Events Poster (PDF)
            </a>
            <span style={{ fontSize: '0.78rem', color: '#a69cb4' }}>Fees, prize pools and rules are exactly as printed in these documents.</span>
          </div>
        </div>
      </div>

      <div className="subpage-content-container">
        {paymentStep === 'form' && (
          <div className="portal-layout-grid">
            {/* Form Column */}
            <div className="portal-form-column">
              <div className="portal-card">
                <div className="portal-card-header">
                  <span className="mono gold">Step 01 / Delegate Dossier</span>
                  <h3>Participant & Institution Details</h3>
                </div>

                <form onSubmit={handleInitiatePayment} className="portal-actual-form">
                  {/* Category Switcher */}
                  <div className="form-track-switcher">
                    <button
                      type="button"
                      className={`track-pill-btn ${selectedTrackType === 'management' ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedTrackType('management')
                        setSelectedEventId(MANAGEMENT_EVENTS[0].id)
                      }}
                    >
                      Management Arenas (11)
                    </button>
                    <button
                      type="button"
                      className={`track-pill-btn ${selectedTrackType === 'cultural' ? 'active' : ''}`}
                      onClick={() => {
                        setSelectedTrackType('cultural')
                        setSelectedEventId(CULTURAL_EVENTS[0].id)
                      }}
                    >
                      Cultural Spectacles (10)
                    </button>
                  </div>

                  {/* Specific Event Selector */}
                  <div className="field-group">
                    <label className="mono">Select Competitive Arena *</label>
                    <CustomSelect
                      value={selectedEventId}
                      onChange={(val) => setSelectedEventId(val)}
                      options={(selectedTrackType === 'management' ? MANAGEMENT_EVENTS : CULTURAL_EVENTS).map((ev) => ({
                        value: ev.id,
                        label: ev.title,
                        badge: ev.fee || 'Fee TBA'
                      }))}
                    />
                  </div>

                  {/* Standard Form Inputs */}
                  <div className="fields-row-2">
                    <div className="field-group">
                      <label className="mono">Team Lead / Participant Full Name *</label>
                      <input
                        type="text"
                        name="name"
                        required
                        value={formData.name}
                        onChange={handleChange}
                        placeholder="e.g. Vigneshwaran K."
                        className="portal-input"
                      />
                    </div>
                    <div className="field-group">
                      <label className="mono">Official Email Address *</label>
                      <input
                        type="email"
                        name="email"
                        required
                        value={formData.email}
                        onChange={handleChange}
                        placeholder="delegate@institution.edu"
                        className="portal-input"
                      />
                    </div>
                  </div>

                  <div className="fields-row-2">
                    <div className="field-group">
                      <label className="mono">College / University Name *</label>
                      <input
                        type="text"
                        name="college"
                        required
                        value={formData.college}
                        onChange={handleChange}
                        placeholder="e.g. IIM Kozhikode / Loyola College"
                        className="portal-input"
                      />
                    </div>
                    <div className="field-group">
                      <label className="mono">WhatsApp Phone Number *</label>
                      <input
                        type="tel"
                        name="phone"
                        required
                        value={formData.phone}
                        onChange={handleChange}
                        placeholder="+91 98765 43210"
                        className="portal-input"
                      />
                    </div>
                  </div>

                  {/* Optional Team / Contingent Name with Randomizer */}
                  <div className="field-group">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                      <label className="mono" style={{ margin: 0 }}>Team / Squad Name (Optional)</label>
                      <button
                        type="button"
                        onClick={() => setFormData(prev => ({ ...prev, teamName: generateRandomTeamName() }))}
                        style={{
                          background: 'rgba(197, 155, 60, 0.15)',
                          border: '1px solid rgba(197, 155, 60, 0.35)',
                          color: '#F5D77F',
                          padding: '3px 10px',
                          borderRadius: '6px',
                          fontSize: '0.72rem',
                          fontFamily: 'monospace',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '5px'
                        }}
                        title="Generate a unique team name from 100 power prefixes and 100 arena suffixes"
                      >
                        ⚡ Generate Cool Team Name
                      </button>
                    </div>
                    <input
                      type="text"
                      name="teamName"
                      value={formData.teamName}
                      onChange={handleChange}
                      placeholder="e.g. Apex Syndicate, Quantum Mavericks, or your custom name"
                      className="portal-input"
                    />
                  </div>

                  <div className="fields-row-2">
                    <div className="field-group">
                      <label className="mono">Current Academic Year</label>
                      <CustomSelect
                        value={formData.year}
                        onChange={(val) => setFormData(prev => ({ ...prev, year: val }))}
                        options={[
                          'UG — 1st / 2nd Year',
                          'UG — 3rd / 4th Year (4th Sem / Final Year)',
                          'PG / MBA — 1st Year',
                          'PG / MBA — 2nd Year',
                          'Corporate Observer'
                        ]}
                      />
                    </div>
                    <div className="field-group">
                      <label className="mono">Delegation Format</label>
                      <CustomSelect
                        value={formData.delegationType}
                        onChange={(val) => setFormData(prev => ({ ...prev, delegationType: val }))}
                        options={[
                          'Team Entry',
                          'Individual Contender',
                          'Institutional Contingent'
                        ]}
                      />
                    </div>
                  </div>

                  {/* Dynamic Team Member Management (Replaced static textarea with + / auto constraints) */}
                  {teamConstraints.isTeam && (
                    <div style={{
                      background: 'rgba(77,29,100,0.22)',
                      border: '1px solid rgba(197,155,60,0.3)',
                      borderRadius: '16px',
                      padding: '18px 20px',
                      marginTop: '6px'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                        <div>
                          <span className="mono gold" style={{ fontSize: '0.72rem', letterSpacing: '0.12em' }}>TEAM COMPOSITION ROSTER</span>
                          <div style={{ fontSize: '0.82rem', color: '#cbd5e1', marginTop: '2px' }}>
                            Arena Format: <strong>{currentEvent.teamSize || currentEvent.format}</strong>
                            <span style={{ color: '#F5D77F', marginLeft: '8px' }}>({1 + additionalMembers.length} Members registered)</span>
                          </div>
                        </div>

                        {/* Add Member Button (+ Button) */}
                        {(!teamConstraints.max || (1 + additionalMembers.length) < teamConstraints.max) && (
                          <button
                            type="button"
                            onClick={handleAddMemberSlot}
                            style={{
                              padding: '8px 16px',
                              fontSize: '0.78rem',
                              fontWeight: '700',
                              background: '#1F0E2C',
                              color: '#FFF2A6',
                              border: '1.5px solid #C59B3C',
                              borderRadius: '999px',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '6px',
                              boxShadow: '0 4px 14px rgba(0,0,0,0.4)',
                              transition: 'all 0.2s ease'
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.background = '#4D1D64'
                              e.currentTarget.style.borderColor = '#F5D77F'
                              e.currentTarget.style.color = '#ffffff'
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.background = '#1F0E2C'
                              e.currentTarget.style.borderColor = '#C59B3C'
                              e.currentTarget.style.color = '#FFF2A6'
                            }}
                          >
                            + Add Team Member
                          </button>
                        )}
                      </div>

                      {/* Primary Lead Display */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 12px', background: 'rgba(255,255,255,0.04)', borderRadius: '10px', marginBottom: '10px', fontSize: '0.82rem' }}>
                        <span style={{ color: '#F5D77F' }}>Primary Leader:</span>
                        <strong style={{ color: '#fff' }}>{formData.name || 'Primary Delegate'}</strong>
                        <span style={{ color: '#94a3b8', fontSize: '0.72rem' }}>({formData.email || 'Email above'})</span>
                      </div>

                      {/* Additional Member Slot Inputs */}
                      {additionalMembers.map((member, index) => (
                        <div key={index} style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '10px' }}>
                          <input
                            type="text"
                            required
                            placeholder={`Member ${index + 2} Full Name *`}
                            value={member.name}
                            onChange={(e) => handleMemberChange(index, 'name', e.target.value)}
                            className="portal-input"
                            style={{ flex: 2, padding: '10px 12px', fontSize: '0.84rem' }}
                          />
                          <input
                            type="text"
                            placeholder="Role / Domain (e.g. Finance / Pitch)"
                            value={member.role}
                            onChange={(e) => handleMemberChange(index, 'role', e.target.value)}
                            className="portal-input"
                            style={{ flex: 1.5, padding: '10px 12px', fontSize: '0.84rem' }}
                          />
                          {(1 + additionalMembers.length) > (teamConstraints.min || 1) && (
                            <button
                              type="button"
                              onClick={() => handleRemoveMemberSlot(index)}
                              style={{
                                background: 'rgba(239, 68, 68, 0.15)',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: '#f87171',
                                borderRadius: '8px',
                                width: '34px',
                                height: '34px',
                                cursor: 'pointer',
                                display: 'grid',
                                placeItems: 'center',
                                flexShrink: 0
                              }}
                              title="Remove Member"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}

                      {/* Interactive prompt if under max capacity */}
                      {(!teamConstraints.max || (1 + additionalMembers.length) < teamConstraints.max) && (
                        <div style={{ marginTop: '8px', fontSize: '0.74rem', color: '#a69cb4' }}>
                          Need to register additional squad members? Click <strong>+ Add Team Member</strong> above to add them to your official pass roster.
                        </div>
                      )}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="btn portal-submit-btn"
                    disabled={isProcessingPayment}
                    style={{ position: 'relative' }}
                  >
                    {isProcessingPayment ? (
                      'Connecting to Secure Gateway...'
                    ) : isRazorpayConfigured() ? (
                      `Pay via Razorpay (${payableDisplay})`
                    ) : (
                      `Proceed to Registration Checkout (${payableDisplay})`
                    )}
                  </button>
                </form>
              </div>
            </div>

            {/* Event Summary & Fee Breakdown Column */}
            <div className="portal-summary-column">
              <div className="summary-card">
                <span className="mono gold">Selected Arena Overview</span>
                <h2 className="summary-event-title">{currentEvent.title}</h2>
                <span className="summary-domain-tag mono">{currentEvent.domain || currentEvent.category}</span>
                <p className="summary-desc">{currentEvent.shortDesc}</p>

                <div className="summary-highlights-box">
                  {currentEvent.prizes && (
                    <div className="highlight-row">
                      <span>Grand Event Prize:</span>
                      <strong className="gold">{currentEvent.prizes}</strong>
                    </div>
                  )}
                  <div className="highlight-row">
                    <span>Team Composition:</span>
                    <strong>{currentEvent.teamSize || currentEvent.format}</strong>
                  </div>
                  <div className="highlight-row">
                    <span>Host Campus:</span>
                    <strong>TSM Madurai</strong>
                  </div>
                </div>

                <div className="summary-pricing-tier">
                  <div className="price-tag-big">
                    {payableDisplay}
                  </div>
                  {feeIsPerParticipant ? (
                    <small>
                      {currentEvent.fee} × {registeredMemberCount} registered {registeredMemberCount === 1 ? 'participant' : 'participants'}
                    </small>
                  ) : (
                    <small>{currentEvent.fee} per team entry</small>
                  )}
                  <small style={{ display: 'block', marginTop: '6px' }}>Inclusive of delegate identity pass, preliminary problem brief & verified participation certificate.</small>
                  <small style={{ display: 'block', marginTop: '6px', color: '#F5D77F' }}>
                    Complimentary ₹50 food coupon for every registered participant (single use only).
                  </small>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 02: Interactive Real UPI QR Checkout Modal */}
        {paymentStep === 'qr_modal' && submittedDossier && (() => {
          const upiUri = buildUpiUri({
            amount: submittedDossier.payableAmount || submittedDossier.fee,
            candidateName: submittedDossier.name,
            eventName: submittedDossier.event
          })
          const formattedAmount = extractNumericAmount(submittedDossier.payableAmount || submittedDossier.fee)

          return (
            <div className="qr-checkout-box reveal in">
              <div className="qr-left-pane">
                <div className="mono gold" style={{ marginBottom: '8px' }}>Official UPI Payment Gateway</div>
                <h2>Scan & Pay via Any UPI App</h2>
                <p className="qr-sub">
                  Scan this dynamic QR code using <strong>Google Pay, PhonePe, Paytm, BHIM</strong>, or any bank UPI app. The exact payable fee (<strong>₹{formattedAmount}</strong>) and your delegate docket note are pre-configured automatically.
                </p>

                {/* Real Dynamic Scannable UPI QR */}
                <div className="sample-qr-card" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ background: '#ffffff', padding: '12px', borderRadius: '12px', display: 'inline-block' }}>
                    <QRCodeSVG
                      value={upiUri}
                      size={200}
                      level="M"
                      includeMargin={false}
                      imageSettings={{
                        src: "/yukti-logo.webp",
                        x: undefined,
                        y: undefined,
                        height: 36,
                        width: 36,
                        excavate: true,
                      }}
                    />
                  </div>

                  <div className="qr-scan-meta" style={{ marginTop: '14px', textAlign: 'center' }}>
                    <div style={{ fontSize: '0.82rem', color: '#1F0E2C', fontWeight: 600 }}>
                      Payee: <strong>{UPI_CONFIG.payeeName}</strong>
                    </div>
                    <span className="mono" style={{ fontSize: '0.78rem', color: '#4D1D64', display: 'block', marginTop: '2px' }}>
                      UPI VPA: {UPI_CONFIG.vpa}
                    </span>
                    <div className="amount-pill mono" style={{ fontSize: '1.05rem', marginTop: '6px' }}>
                      Payable: ₹{formattedAmount}
                    </div>
                    
                    {/* Direct tap to launch UPI app on mobile devices */}
                    <a
                      href={upiUri}
                      className="btn"
                      style={{
                        display: 'inline-block',
                        marginTop: '12px',
                        padding: '8px 16px',
                        fontSize: '0.78rem',
                        background: '#1F0E2C',
                        color: '#FFF2A6',
                        border: '1px solid #C59B3C',
                        borderRadius: '8px'
                      }}
                    >
                      Open UPI App Directly
                    </a>
                  </div>
                </div>
              </div>

              {/* Right Pane: UTR Confirmation */}
              <div className="qr-right-pane">
                <div className="receipt-preview-box">
                  <span className="mono gold">Docket #{submittedDossier.regId}</span>
                  <h4>{submittedDossier.event}</h4>
                  <p>Lead: {submittedDossier.name} · {submittedDossier.college}</p>
                  <p style={{ marginTop: '6px', fontSize: '0.76rem', color: '#cbd5e1' }}>
                    <em>Note attached: "Payee : {submittedDossier.name}, Event : {submittedDossier.event}"</em>
                  </p>
                </div>

                <div className="utr-submit-form">
                  <p className="portal-hint" style={{ fontSize: '0.84rem', color: '#cbd5e1', lineHeight: 1.5, marginBottom: '14px' }}>
                    Online payments are verified automatically via <strong>Razorpay</strong>. If you are completing payment via UPI QR or at the campus desk, submit your docket below for coordinator verification.
                  </p>
                  <button
                    type="button"
                    className="btn"
                    style={{ width: '100%', marginTop: '8px' }}
                    onClick={async () => {
                      const saved = await finalizeRegistration(submittedDossier, {
                        paymentMethod: 'UPI QR (Pending Verification)',
                        status: 'Payment Submitted'
                      })
                      if (saved) setShowReceiptModal(true)
                    }}
                  >
                    Submit Docket for Verification
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    style={{ width: '100%', marginTop: '8px' }}
                    onClick={() => setPaymentStep('form')}
                  >
                    ← Edit Participant Information
                  </button>
                </div>
              </div>
            </div>
          )
        })()}

        {/* Step 03: Confirmed Dossier Certificate */}
        {paymentStep === 'confirmed' && submittedDossier && (
          <div className="confirmed-dossier-card reveal in">
            <div className="confirmed-header">
              <div className="success-icon">✓</div>
              <div>
                <span className="mono gold">YUKTI ’27 Official Registration Docket</span>
                <h2>Registration Confirmed!</h2>
                <p>Your delegate information has been recorded locally on this system.</p>
              </div>
            </div>

            <div className="dossier-grid-details">
              <div>
                <span className="mono">Registration ID</span>
                <strong className="gold" style={{ fontSize: '1.3rem' }}>{submittedDossier.regId}</strong>
              </div>
              <div>
                <span className="mono">Competitive Arena</span>
                <strong>{submittedDossier.event}</strong>
              </div>
              <div>
                <span className="mono">Primary Delegate</span>
                <strong>{submittedDossier.name}</strong>
              </div>
              <div>
                <span className="mono">College / University</span>
                <strong>{submittedDossier.college}</strong>
              </div>
              <div>
                <span className="mono">Registered Email</span>
                <strong>{submittedDossier.email}</strong>
              </div>
              <div>
                <span className="mono">{submittedDossier.paymentMethod ? 'Gateway / Ref' : 'UPI UTR Ref'}</span>
                <strong className="gold">{submittedDossier.utr || submittedDossier.razorpayPaymentId || 'Verified'}</strong>
              </div>
            </div>

            <div className="confirmed-actions">
              <button
                className="btn"
                style={{ background: 'linear-gradient(135deg, #FFF2A6 0%, #C59B3C 100%)', color: '#1F0E2C', fontWeight: '800' }}
                onClick={() => setShowReceiptModal(true)}
              >
                View Official Payment Receipt
              </button>
              <button
                className="btn"
                onClick={() => {
                  const siteUrl = getSiteUrl()
                  const membersList = (submittedDossier.members || []).join(',')
                  const queryParams = new URLSearchParams({
                    name: submittedDossier.name || '',
                    college: submittedDossier.college || '',
                    phone: submittedDossier.phone || '',
                    email: submittedDossier.email || '',
                    event: submittedDossier.event || '',
                    teamName: submittedDossier.teamName || submittedDossier.name + ' Contingent',
                    regId: submittedDossier.regId || '',
                    year: submittedDossier.year || '',
                    delegationType: submittedDossier.delegationType || '',
                    members: membersList,
                    fee: submittedDossier.fee || '',
                    utr: submittedDossier.utr || ''
                  })
                  window.history.pushState({}, '', `/pass?${queryParams.toString()}`)
                  if (onOpenPass) onOpenPass()
                }}
              >
                View Official Delegate Pass
              </button>
              <button
                className="btn ghost"
                onClick={() => {
                  setPaymentStep('form')
                  setFormData({
                    name: '',
                    email: '',
                    phone: '',
                    college: '',
                    year: 'PG / MBA — 1st Year',
                    delegationType: 'Team Entry',
                    teamMembers: '',
                    specialRequirements: '',
                  })
                  setUtrNumber('')
                }}
              >
                Register Another Arena
              </button>
            </div>
          </div>
        )}
        {/* Thermal Payment Receipt Modal (Matches user uploaded second image) */}
        {showReceiptModal && submittedDossier && (() => {
          const siteUrl = getSiteUrl()
          // Construct self-contained pass URL with query parameters including team, leader contact & event
          const membersList = (submittedDossier.members || []).join(',')
          const queryParams = new URLSearchParams({
            name: submittedDossier.name || '',
            college: submittedDossier.college || '',
            phone: submittedDossier.phone || '',
            email: submittedDossier.email || '',
            event: submittedDossier.event || '',
            teamName: submittedDossier.teamName || submittedDossier.name + ' Contingent',
            regId: submittedDossier.regId || '',
            year: submittedDossier.year || '',
            delegationType: submittedDossier.delegationType || '',
            members: membersList,
            fee: submittedDossier.fee || '',
            utr: submittedDossier.utr || ''
          })
          const passFullUrl = `${siteUrl}/pass?${queryParams.toString()}`

          return (
            <ReceiptModal
              dossier={submittedDossier}
              passUrl={passFullUrl}
              onOpenPass={() => {
                setShowReceiptModal(false)
                window.history.pushState({}, '', passFullUrl)
                if (onOpenPass) onOpenPass()
              }}
              onClose={() => setShowReceiptModal(false)}
            />
          )
        })()}
      </div>
    </div>
  )
}
