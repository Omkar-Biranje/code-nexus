import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { BellRing, CalendarPlus, CheckCircle2, ClipboardList, ExternalLink, Megaphone, PlusCircle, RefreshCw, ShieldCheck, Users } from 'lucide-react'
import {
  createHostedEvent, getErrorText, getEventAnnouncements, getEventRegistrations,
  getOrganizerEvents, getOrganizerMemberships, publishEventAnnouncement,
  requestOrganizerProfile, updateRegistrationStatus,
  type EventRegistration, type OrganizerMembership, type OrganizerProfile,
} from '../lib/hostedEvents'
import { getButtonClassName } from '../components/ui/buttonStyles'
import { canResubmitOrganizerApplication, normalizeOrganizerEvidenceUrl } from '../lib/organizerVerification'

type HostedEvent = {
  id: string; title: string; slug: string | null; publication_status: string;
  verification_status: string; registration_deadline: string | null; registration_capacity: number | null;
  registration_waitlist_enabled: boolean; event_start_at: string | null; event_origin: string;
}

const fieldClass = 'w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10'
const labelClass = 'mb-2 block text-sm font-semibold text-[#172033]'

function OrganizerDashboardPage() {
  const [memberships, setMemberships] = useState<OrganizerMembership[]>([])
  const [organizerEvents, setOrganizerEvents] = useState<HostedEvent[]>([])
  const [selectedProfileId, setSelectedProfileId] = useState('')
  const [selectedEventId, setSelectedEventId] = useState('')
  const [registrations, setRegistrations] = useState<EventRegistration[]>([])
  const [announcements, setAnnouncements] = useState<Array<Record<string, unknown>>>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [busyRegistration, setBusyRegistration] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  const [orgName, setOrgName] = useState<string | null>(null)
  const [orgType, setOrgType] = useState<string | null>(null)
  const [orgWebsite, setOrgWebsite] = useState<string | null>(null)
  const [orgEvidenceUrl, setOrgEvidenceUrl] = useState<string | null>(null)
  const [orgDescription, setOrgDescription] = useState<string | null>(null)

  const [eventTitle, setEventTitle] = useState('')
  const [eventDescription, setEventDescription] = useState('')
  const [eventMode, setEventMode] = useState<'online' | 'in_person' | 'hybrid'>('online')
  const [eventLocation, setEventLocation] = useState('')
  const [eventCountry, setEventCountry] = useState('India')
  const [registrationStart, setRegistrationStart] = useState('')
  const [registrationDeadline, setRegistrationDeadline] = useState('')
  const [eventStart, setEventStart] = useState('')
  const [eventEnd, setEventEnd] = useState('')
  const [capacity, setCapacity] = useState('')
  const [waitlistEnabled, setWaitlistEnabled] = useState(true)

  const [announcementTitle, setAnnouncementTitle] = useState('')
  const [announcementBody, setAnnouncementBody] = useState('')

  const selectedMembership = useMemo(
    () => memberships.find((item) => item.organizer_profile_id === selectedProfileId) ?? memberships[0],
    [memberships, selectedProfileId],
  )
  const selectedOrganizer = selectedMembership?.organizer_profiles as OrganizerProfile | undefined
  const hasOrganizerManagementRole =
    selectedMembership?.member_role === 'owner' || selectedMembership?.member_role === 'admin'
  const canPrepareDrafts =
    hasOrganizerManagementRole &&
    (selectedOrganizer?.verification_status === 'pending' || selectedOrganizer?.verification_status === 'verified')
  const canManageParticipants =
    hasOrganizerManagementRole && selectedOrganizer?.verification_status === 'verified'
  const canManageEvents = canPrepareDrafts
  const isResubmission = canResubmitOrganizerApplication(selectedOrganizer?.verification_status)
  const needsEvidence = selectedOrganizer?.verification_status === 'pending' && !selectedOrganizer.verification_evidence_url
  const isUpdatingApplication = isResubmission || needsEvidence
  const orgNameValue = orgName ?? (isUpdatingApplication ? selectedOrganizer?.display_name ?? '' : '')
  const orgTypeValue = orgType ?? (isUpdatingApplication ? selectedOrganizer?.organizer_type ?? 'community' : 'community')
  const orgWebsiteValue = orgWebsite ?? (isUpdatingApplication ? selectedOrganizer?.website_url ?? '' : '')
  const orgEvidenceUrlValue = orgEvidenceUrl ?? (isUpdatingApplication ? selectedOrganizer?.verification_evidence_url ?? '' : '')
  const orgDescriptionValue = orgDescription ?? (isUpdatingApplication ? selectedOrganizer?.description ?? '' : '')
  const selectedEvent = organizerEvents.find((item) => item.id === selectedEventId) ?? organizerEvents[0]
  const activeParticipantCount = registrations.filter((row) => ['registered','accepted'].includes(row.status)).length
  const waitingCount = registrations.filter((row) => row.status === 'waitlisted').length

  const loadWorkspace = useCallback(async () => {
    try {
      const result = await getOrganizerMemberships()
      setMemberships(result)
      const profileId = selectedProfileId && result.some((item) => item.organizer_profile_id === selectedProfileId)
        ? selectedProfileId : result[0]?.organizer_profile_id ?? ''
      setSelectedProfileId(profileId)
      if (!profileId) {
        setOrganizerEvents([]); setRegistrations([]); setAnnouncements([])
      } else {
        const rows = await getOrganizerEvents(profileId) as HostedEvent[]
        setOrganizerEvents(rows)
        const eventId = selectedEventId && rows.some((row) => row.id === selectedEventId)
          ? selectedEventId : rows.find((row) => row.publication_status === 'published')?.id ?? rows[0]?.id ?? ''
        setSelectedEventId(eventId)
        if (eventId && canManageParticipants) {
          const [registrationRows, announcementRows] = await Promise.all([
            getEventRegistrations(eventId), getEventAnnouncements(eventId),
          ])
          setRegistrations(registrationRows); setAnnouncements(announcementRows)
        } else {
          setRegistrations([]); setAnnouncements([])
        }
      }
    } catch (caught) {
      setError(getErrorText(caught))
    } finally { setLoading(false) }
  }, [selectedProfileId, selectedEventId, canManageParticipants])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => { if (active) return loadWorkspace() })
    return () => { active = false }
  }, [loadWorkspace, reload])

  async function applyAsOrganizer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setError(''); setNotice('')
    const evidenceUrl = normalizeOrganizerEvidenceUrl(orgEvidenceUrlValue)
    if (!evidenceUrl) {
      setError('Add a valid public HTTPS evidence link before submitting. Do not upload identity documents, passwords or private information.')
      setSaving(false)
      return
    }
    if (orgWebsiteValue.trim() && !normalizeOrganizerEvidenceUrl(orgWebsiteValue)) {
      setError('The official website must be a valid HTTPS URL.')
      setSaving(false)
      return
    }
    try {
      await requestOrganizerProfile({
        displayName: orgNameValue,
        type: orgTypeValue,
        website: orgWebsiteValue,
        description: orgDescriptionValue,
        evidenceUrl,
      })
      setNotice(isResubmission
        ? 'Your updated organiser application has been resubmitted for review. Your previous review remains in the audit history.'
        : needsEvidence
          ? 'Your verification evidence has been added. Your organiser application remains pending review.'
          : 'Organiser profile submitted. It will remain pending until Code Nexus verifies the organiser identity.')
      setLoading(true)
      setReload((value) => value + 1)
    } catch (caught) { setError(getErrorText(caught)) }
    finally { setSaving(false) }
  }

  async function submitEvent(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setSaving(true); setError(''); setNotice('')
    if (!selectedOrganizer) return
    const deadline = new Date(registrationDeadline).getTime()
    const start = new Date(eventStart).getTime()
    const end = new Date(eventEnd).getTime()
    if (eventDescription.trim().length < 40) {
      setError('Add an event description of at least 40 characters.'); setSaving(false); return
    }
    if (!deadline || !start || !end || deadline <= Date.now() || start <= Date.now() || end < start) {
      setError('Choose future registration and event dates. Event end must be after its start.'); setSaving(false); return
    }
    if (eventMode !== 'online' && !eventLocation.trim()) {
      setError('Add a venue or city for an in-person or hybrid event.'); setSaving(false); return
    }
    const capacityValue = capacity.trim() ? Number(capacity) : null
    if (capacityValue !== null && (!Number.isInteger(capacityValue) || capacityValue < 1 || capacityValue > 100000)) {
      setError('Capacity must be a whole number between 1 and 100,000.'); setSaving(false); return
    }
    try {
      const id = await createHostedEvent({
        title: eventTitle, description: eventDescription, mode: eventMode,
        location: eventMode === 'online' ? null : eventLocation,
        country: eventCountry, registrationStart, registrationDeadline,
        eventStart, eventEnd, capacity: capacityValue, waitlistEnabled,
      }, selectedOrganizer)
      setNotice('Event created. It is visible to the public only after organiser verification and event checks are complete.')
      setLoading(true)
      setEventTitle(''); setEventDescription(''); setEventLocation('')
      setReload((value) => value + 1)
      setSelectedEventId(id)
    } catch (caught) { setError(getErrorText(caught)) }
    finally { setSaving(false) }
  }

  async function loadEvent(eventId: string) {
    setSelectedEventId(eventId); setError('')
    if (!canManageParticipants) {
      setRegistrations([]); setAnnouncements([])
      return
    }
    try {
      const [registrationRows, announcementRows] = await Promise.all([
        getEventRegistrations(eventId), getEventAnnouncements(eventId),
      ])
      setRegistrations(registrationRows); setAnnouncements(announcementRows)
    } catch (caught) { setError(getErrorText(caught)) }
  }

  async function handleStatus(row: EventRegistration, status: 'accepted' | 'rejected' | 'cancelled') {
    if (!canManageParticipants) { setError('Participant management unlocks after organiser verification.'); return }
    setBusyRegistration(row.id); setError(''); setNotice('')
    try {
      await updateRegistrationStatus(row.id, status)
      await loadEvent(selectedEvent?.id ?? row.hackathon_id)
      setNotice(`Registration marked ${status}.`)
    } catch (caught) { setError(getErrorText(caught)) }
    finally { setBusyRegistration('') }
  }

  async function postAnnouncement(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!canManageParticipants) { setError('Announcements unlock after organiser verification.'); return }
    if (!selectedEvent) return
    setSaving(true); setError(''); setNotice('')
    try {
      await publishEventAnnouncement(selectedEvent.id, announcementTitle, announcementBody)
      setAnnouncementTitle(''); setAnnouncementBody('')
      await loadEvent(selectedEvent.id)
      setNotice('Announcement published to registered and accepted participants. WhatsApp delivery is queued only for opted-in, verified recipients.')
    } catch (caught) { setError(getErrorText(caught)) }
    finally { setSaving(false) }
  }

  if (loading) return <section className="cnx-page-shell mx-auto max-w-6xl px-4 py-16 text-sm text-[#65738B]">Loading organiser workspace…</section>

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel flex flex-col gap-5 p-6 sm:p-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Event operations</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Organizer portal</h1>
          <p className="mt-3 text-sm leading-7 text-[#65738B]">Prepare hosted event drafts, and manage participants and announcements once your organisation is verified.</p>
        </div>
        <button type="button" onClick={() => { setLoading(true); setReload((v) => v + 1) }} className={getButtonClassName('outline')}><RefreshCw className="h-4 w-4" /> Refresh data</button>
      </div>
      {error ? <p role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : null}
      {notice ? <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p> : null}

      {memberships.length === 0 || isUpdatingApplication ? (
        <div className="mt-7 grid gap-6 lg:grid-cols-[0.8fr_1.2fr]">
          <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 sm:p-8">
            <ShieldCheck className="h-8 w-8 text-[#4263EB]" />
            <h2 className="mt-4 text-xl font-semibold text-[#172033]">{isResubmission ? 'Update your organiser application' : needsEvidence ? 'Complete your organiser verification' : 'Become a Code Nexus organiser'}</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">Submit an official website and a public evidence link so the moderation team can verify who operates the organisation. Once verified, eligible hosted events can be published on Code Nexus.</p>
            {isResubmission ? <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm leading-6 text-rose-800"><strong>Changes requested by the review team</strong><p className="mt-1">{selectedOrganizer?.verification_review_note || 'Your previous application was not approved. Update the details and supporting evidence, then resubmit.'}</p></div> : null}
            {needsEvidence ? <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900"><strong>One item is needed to complete verification.</strong><p className="mt-1">Your application is already pending. Add a public HTTPS evidence link so the review team can continue checking the organiser identity.</p></div> : null}
            <ul className="mt-5 space-y-2 text-sm text-[#65738B]">
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Organiser identity review</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Your own event registration page</li>
              <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" /> Participant list and announcements</li>
            </ul>
          </div>
          <form onSubmit={applyAsOrganizer} className="rounded-3xl border border-[#E5EAF2] bg-white p-6 sm:p-8">
            <h2 className="text-lg font-semibold text-[#172033]">{isResubmission ? 'Resubmit organiser application' : needsEvidence ? 'Complete verification evidence' : 'Organiser application'}</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">Provide links that the moderation team can open without signing in. We never ask for passwords, payment details or government ID numbers in this form.</p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div><label className={labelClass} htmlFor="org-name">Organisation / host name</label><input id="org-name" required minLength={2} maxLength={120} value={orgNameValue} onChange={(e) => setOrgName(e.target.value)} className={fieldClass} placeholder="Your organisation" /></div>
              <div><label className={labelClass} htmlFor="org-type">Organiser type</label><select id="org-type" value={orgTypeValue} onChange={(e) => setOrgType(e.target.value)} className={fieldClass}><option value="individual">Individual</option><option value="company">Company</option><option value="university">University</option><option value="community">Community</option><option value="nonprofit">Non-profit</option><option value="other">Other</option></select></div>
              <div className="sm:col-span-2"><label className={labelClass} htmlFor="org-website">Official website (HTTPS, optional)</label><input id="org-website" type="url" value={orgWebsiteValue} onChange={(e) => setOrgWebsite(e.target.value)} className={fieldClass} placeholder="https://example.org" /></div>
              <div className="sm:col-span-2"><label className={labelClass} htmlFor="org-evidence">Verification evidence URL (required)</label><input id="org-evidence" type="url" required maxLength={2048} value={orgEvidenceUrlValue} onChange={(e) => setOrgEvidenceUrl(e.target.value)} className={fieldClass} placeholder="https://example.org/about-us or public registry listing" /><p className="mt-2 text-xs leading-5 text-[#8995A9]">Use an official about page, institution directory, company/public registry entry, or an official event page that links this organisation. The link must be HTTPS and publicly accessible.</p></div>
              <div className="sm:col-span-2"><label className={labelClass} htmlFor="org-description">About the organiser</label><textarea id="org-description" rows={4} maxLength={1200} value={orgDescriptionValue} onChange={(e) => setOrgDescription(e.target.value)} className={fieldClass} placeholder="Describe the organisation and the events you host." /></div>
            </div>
            <button type="submit" disabled={saving} className={getButtonClassName('primary','mt-5 w-full justify-center disabled:opacity-60')}>{saving ? (isResubmission ? 'Resubmitting…' : needsEvidence ? 'Saving evidence…' : 'Submitting…') : (isResubmission ? 'Resubmit for verification' : needsEvidence ? 'Submit verification evidence' : 'Submit organiser application')}</button>
          </form>
        </div>
      ) : (
        <>
          <div className="mt-7 grid gap-4 md:grid-cols-3">
            <Metric icon={<ShieldCheck className="h-5 w-5" />} label="Organiser status" value={selectedOrganizer?.verification_status ?? 'pending'} />
            <Metric icon={<ClipboardList className="h-5 w-5" />} label="Hosted events" value={String(organizerEvents.length)} />
            <Metric icon={<Users className="h-5 w-5" />} label="Current event participants" value={String(activeParticipantCount)} hint={waitingCount ? `${waitingCount} on waitlist` : 'Registered / accepted'} />
          </div>
          <div className="mt-7 rounded-2xl border border-[#E5EAF2] bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="text-lg font-semibold text-[#172033]">Organiser profile</h2><p className="mt-1 text-sm text-[#65738B]">{selectedOrganizer?.display_name} · {selectedMembership?.member_role}</p></div>
              <StatusPill value={selectedOrganizer?.verification_status ?? 'pending'} />
            </div>
            {selectedOrganizer?.verification_status === 'verified'
              ? <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Verified organiser. Eligible events can be published after the required event details pass checks.</p>
              : selectedOrganizer?.verification_status === 'suspended'
                ? <p className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm leading-6 text-rose-800">This organiser account is suspended. Event publishing and participant management are disabled. Contact Code Nexus support if you believe this is incorrect.</p>
                : <p className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">Your organiser profile is awaiting verification. You may prepare private event drafts, but events will not be publicly listed or accept registrations until verification and event checks are complete.</p>}
            {selectedOrganizer?.verification_review_note ? <p className="mt-3 rounded-xl border border-[#E5EAF2] bg-[#F7F9FC] px-4 py-3 text-sm leading-6 text-[#65738B]"><strong className="text-[#172033]">Latest review note:</strong> {selectedOrganizer.verification_review_note}</p> : null}
            {selectedOrganizer?.verification_evidence_url ? <a href={selectedOrganizer.verification_evidence_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB]">View submitted verification evidence <ExternalLink className="h-4 w-4" /></a> : null}
            {memberships.length > 1 ? <label className="mt-4 block max-w-sm text-sm font-semibold text-[#172033]">Switch organiser<select value={selectedProfileId} onChange={(e) => setSelectedProfileId(e.target.value)} className={fieldClass + ' mt-2'}>{memberships.map((m) => <option key={m.organizer_profile_id} value={m.organizer_profile_id}>{m.organizer_profiles.display_name}</option>)}</select></label> : null}
          </div>

          <div className="mt-7 grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
            {canPrepareDrafts ? <form onSubmit={submitEvent} className="rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-7">
              <div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><CalendarPlus className="h-5 w-5" /></div><div><h2 className="text-lg font-semibold text-[#172033]">Create a hosted hackathon</h2><p className="text-xs text-[#8995A9]">{selectedOrganizer?.verification_status === 'verified' ? 'Registration will be handled inside Code Nexus.' : 'Drafts stay private until your organisation is verified.'}</p></div></div>
              <div className="mt-5 space-y-4">
                <div><label className={labelClass} htmlFor="event-title">Event title</label><input id="event-title" required minLength={6} maxLength={160} value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} className={fieldClass} placeholder="e.g. Code Nexus Buildathon" /></div>
                <div><label className={labelClass} htmlFor="event-desc">Description</label><textarea id="event-desc" rows={4} required minLength={40} maxLength={5000} value={eventDescription} onChange={(e) => setEventDescription(e.target.value)} className={fieldClass} placeholder="Explain the challenge, eligibility, format, deliverables and who can participate." /></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className={labelClass} htmlFor="event-mode">Mode</label><select id="event-mode" value={eventMode} onChange={(e) => setEventMode(e.target.value as typeof eventMode)} className={fieldClass}><option value="online">Online</option><option value="in_person">In person</option><option value="hybrid">Hybrid</option></select></div>
                  <div><label className={labelClass} htmlFor="event-country">Country</label><input id="event-country" value={eventCountry} onChange={(e) => setEventCountry(e.target.value)} className={fieldClass} /></div>
                </div>
                {eventMode !== 'online' ? <div><label className={labelClass} htmlFor="event-location">Venue / city</label><input id="event-location" required value={eventLocation} onChange={(e) => setEventLocation(e.target.value)} className={fieldClass} placeholder="City or venue" /></div> : null}
                <div className="grid gap-4 sm:grid-cols-2">
                  <DateField label="Registration opens" value={registrationStart} onChange={setRegistrationStart} />
                  <DateField label="Registration deadline" value={registrationDeadline} onChange={setRegistrationDeadline} required />
                  <DateField label="Event starts" value={eventStart} onChange={setEventStart} required />
                  <DateField label="Event ends" value={eventEnd} onChange={setEventEnd} required />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div><label className={labelClass} htmlFor="event-capacity">Participant capacity <span className="font-normal text-[#8995A9]">(optional)</span></label><input id="event-capacity" type="number" min="1" max="100000" value={capacity} onChange={(e) => setCapacity(e.target.value)} className={fieldClass} placeholder="Unlimited" /></div>
                  <label className="flex items-center gap-3 rounded-xl border border-[#E5EAF2] p-3 text-sm text-[#65738B]"><input type="checkbox" checked={waitlistEnabled} onChange={(e) => setWaitlistEnabled(e.target.checked)} className="h-4 w-4 accent-[#4263EB]" /> Enable waitlist when full</label>
                </div>
              </div>
              <button type="submit" disabled={saving} className={getButtonClassName('primary','mt-6 w-full justify-center disabled:opacity-60')}><PlusCircle className="h-4 w-4" />{saving ? 'Creating event…' : 'Create event draft'}</button>
              <p className="mt-3 text-xs leading-5 text-[#8995A9]">The event's Code Nexus URL becomes its official event and registration page. Public publication is subject to organiser verification and validation.</p>
            </form> : <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 text-sm leading-6 text-[#65738B]">You have read access to this organiser workspace. Organiser owners and admins can prepare drafts while verification is pending.</div>}

            <div className="space-y-6">
              <section className="rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-7">
                <h2 className="text-lg font-semibold text-[#172033]">Your hosted events</h2>
                {organizerEvents.length === 0 ? <p className="mt-4 rounded-xl bg-[#F7F9FC] p-4 text-sm text-[#65738B]">You have not created an event yet.</p> : <div className="mt-4 space-y-3">{organizerEvents.map((event) => <button key={event.id} type="button" onClick={() => void loadEvent(event.id)} className={`w-full rounded-xl border p-4 text-left transition ${(selectedEvent?.id ?? '')===event.id ? 'border-[#AAB8FF] bg-[#F5F6FF]' : 'border-[#E5EAF2] hover:border-[#CBD5E1]'}`}><div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-[#172033]">{event.title}</span><StatusPill value={event.publication_status} /></div><p className="mt-1 text-xs text-[#8995A9]">Event verification: {event.verification_status} · {event.registration_capacity ? `Capacity ${event.registration_capacity}` : 'No capacity limit'}</p></button>)}</div>}
              </section>

              {selectedEvent ? (
                <>
                  <section className="rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-7">
                    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-[#172033]">Participant management</h2><p className="mt-1 text-xs text-[#8995A9]">{selectedEvent.title}</p></div><span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{registrations.length} applications</span></div>
                    <p className="mt-3 text-xs leading-5 text-[#8995A9]">This list contains only students who registered through Code Nexus and consented to share their participant profile. External registration platform users are not included.</p>
                    {canManageParticipants ? (registrations.length === 0 ? <p className="mt-4 rounded-xl bg-[#F7F9FC] p-4 text-sm text-[#65738B]">No registrations received yet.</p> : <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="border-b border-[#E5EAF2] text-xs uppercase tracking-wide text-[#8995A9]"><tr><th className="py-3 pr-3">Participant</th><th className="py-3 pr-3">College / branch</th><th className="py-3 pr-3">Team</th><th className="py-3 pr-3">Status</th><th className="py-3">Action</th></tr></thead><tbody className="divide-y divide-[#EEF1F6]">{registrations.map((row) => <tr key={row.id}><td className="py-3 pr-3 font-medium text-[#172033]">{row.participant?.display_name ?? 'Student'}</td><td className="py-3 pr-3 text-xs text-[#65738B]">{row.participant?.college ?? '—'} · {row.participant?.branch ?? '—'}</td><td className="py-3 pr-3 text-xs text-[#65738B]">{row.team_name ?? 'Individual'}</td><td className="py-3 pr-3"><StatusPill value={row.status} /></td><td className="py-3"><div className="flex flex-wrap gap-1">{canManageParticipants && ['registered','waitlisted','accepted'].includes(row.status) ? <><button type="button" disabled={busyRegistration===row.id} onClick={() => void handleStatus(row,'accepted')} className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-50">Accept</button><button type="button" disabled={busyRegistration===row.id} onClick={() => void handleStatus(row,'rejected')} className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 disabled:opacity-50">Reject</button><button type="button" disabled={busyRegistration===row.id} onClick={() => void handleStatus(row,'cancelled')} className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-600 disabled:opacity-50">Cancel</button></> : <span className="text-xs text-[#8995A9]">No action</span>}</div></td></tr>)}</tbody></table></div>) : <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">Participant details, registration decisions and announcements unlock after Code Nexus verifies your organiser identity. While your application is pending, you can prepare private event drafts.</p>}
                  </section>

                  {selectedEvent.publication_status === 'published' && canManageParticipants ? <section className="rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-7"><div className="flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><Megaphone className="h-5 w-5" /></div><div><h2 className="text-lg font-semibold text-[#172033]">Participant announcements</h2><p className="text-xs text-[#8995A9]">Send an important update to registered and accepted students.</p></div></div><form onSubmit={postAnnouncement} className="mt-5 space-y-3"><input required minLength={3} maxLength={160} value={announcementTitle} onChange={(e) => setAnnouncementTitle(e.target.value)} className={fieldClass} placeholder="Announcement title" /><textarea required minLength={3} maxLength={600} rows={3} value={announcementBody} onChange={(e) => setAnnouncementBody(e.target.value)} className={fieldClass} placeholder="Share the important event update…" /><button type="submit" disabled={saving || activeParticipantCount===0} className={getButtonClassName('primary','w-full justify-center disabled:opacity-50')}><BellRing className="h-4 w-4" />{saving ? 'Publishing…' : 'Publish announcement'}</button><p className="text-xs leading-5 text-[#8995A9]">Creates an in-app notification for every registered/accepted participant and queues a WhatsApp message only for users with a verified number and explicit opt-in. Actual delivery also requires Meta WhatsApp configuration.</p></form>{announcements.length ? <div className="mt-5 space-y-3 border-t border-[#EEF1F6] pt-5">{announcements.map((item) => <div key={String(item.id)} className="rounded-xl bg-[#F7F9FC] p-4"><p className="font-semibold text-[#172033]">{String(item.title)}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#65738B]">{String(item.body)}</p><p className="mt-2 text-xs text-[#8995A9]">{new Date(String(item.published_at)).toLocaleString()}</p></div>)}</div> : null}</section> : null}
                </>
              ) : null}
            </div>
          </div>
        </>
      )}
      <div className="mt-8 rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC] p-5 text-sm leading-6 text-[#65738B]"><p className="font-semibold text-[#172033]">Important scope</p><p className="mt-1">This portal currently supports individual participant registrations with an optional team name, organiser approval/rejection, waitlists and announcements. It does not collect registrations made on external event websites, take entry-fee payments, or replace those organisers' existing registration systems.</p></div>
    </section>
  )
}

function Metric({ icon, label, value, hint }: { icon: ReactNode; label: string; value: string; hint?: string }) {
  return <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5"><div className="flex items-center gap-2 text-[#4263EB]">{icon}<span className="text-xs font-medium text-[#8995A9]">{label}</span></div><p className="mt-3 text-2xl font-semibold capitalize text-[#172033]">{value}</p>{hint ? <p className="mt-1 text-xs text-[#8995A9]">{hint}</p> : null}</div>
}
function StatusPill({ value }: { value: string }) {
  const color = value === 'verified' || value === 'published' || value === 'accepted' || value === 'registered'
    ? 'bg-emerald-50 text-emerald-700'
    : value === 'pending' || value === 'draft' || value === 'waitlisted'
      ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'
  return <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${color}`}>{value.replaceAll('_',' ')}</span>
}
function DateField({ label, value, onChange, required = false }: { label: string; value: string; onChange: (value: string) => void; required?: boolean }) {
  return <div><label className={labelClass}>{label}</label><input aria-label={label} type="datetime-local" required={required} value={value} onChange={(e) => onChange(e.target.value)} className={fieldClass} /></div>
}

export default OrganizerDashboardPage
