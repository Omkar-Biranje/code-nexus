import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Calendar, ExternalLink, Globe2, MapPin, Shield, Users } from 'lucide-react'
import { HackathonConfigState, HackathonErrorState, HackathonLoadingState, HackathonNotFoundState } from '../components/hackathons/HackathonStates'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import {
  displayList,
  displayText,
  formatDateTime,
  formatEntryFee,
  formatMode,
  formatPrize,
  formatTeamSize,
  formatVerificationStatus,
  getRegistrationStateLabel,
  isSafeExternalHttpUrl,
  NOT_SPECIFIED,
} from '../lib/hackathonFormat'
import { getButtonClassName } from '../components/ui/buttonStyles'
import { getHackathonDetailsToConfirm } from '../lib/hackathonCompleteness'
import HackathonActions from '../components/hackathons/HackathonActions'

type LoadState = 'loading' | 'ready' | 'error' | 'not_configured' | 'not_found'

function HackathonDetailsPage() {
  const { hackathonId } = useParams()
  const [state, setState] = useState<LoadState>('loading')
  const [record, setRecord] = useState<HackathonRecord | null>(null)
  const [error, setError] = useState<string | undefined>()
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!hackathonId) {
        setState('not_found')
        setRecord(null)
        return
      }

      setState('loading')
      setError(undefined)
      const result = await fetchPublishedHackathonById(hackathonId)
      if (cancelled) return

      if (result.status === 'ready' && result.data) {
        setRecord(result.data)
        setState('ready')
        return
      }
      if (result.status === 'not_found') {
        setRecord(null)
        setState('not_found')
        return
      }
      if (result.status === 'not_configured') {
        setRecord(null)
        setState('not_configured')
        return
      }
      setRecord(null)
      setError(result.error)
      setState('error')
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [hackathonId, reloadKey])

  const registrationLink = useMemo(
    () => (record && isSafeExternalHttpUrl(record.registration_url) ? record.registration_url : null),
    [record],
  )
  const officialEventLink = useMemo(
    () => (record && isSafeExternalHttpUrl(record.official_event_url) ? record.official_event_url : null),
    [record],
  )
  const organizerWebsiteLink = useMemo(
    () => (record && isSafeExternalHttpUrl(record.organizer_website_url) ? record.organizer_website_url : null),
    [record],
  )
  const legacyEventLink = useMemo(
    () => (record && isSafeExternalHttpUrl(record.official_url) ? record.official_url : null),
    [record],
  )
  const eventAndRegistrationSame = Boolean(
    registrationLink &&
    (
      officialEventLink === registrationLink ||
      (!officialEventLink && legacyEventLink === registrationLink)
    ),
  )
  const registrationLinkLabel = eventAndRegistrationSame
    ? 'Event page / registration'
    : record?.registration_url_verified_at
      ? 'Registration link'
      : 'Registration destination (unverified)'

  const discoverySourceLink = useMemo(
    () => (record && isSafeExternalHttpUrl(record.discovery_source_url) ? record.discovery_source_url : null),
    [record],
  )
  const descriptionSourceLabel = record?.description_source === 'metadata_summary'
    ? 'Metadata overview · generated from source listing details'
    : record?.description_source === 'enriched_page'
      ? 'Event details extracted from the event page'
      : record?.description_source === 'source_listing'
        ? 'Description supplied by the source listing'
        : 'Event description'

  const detailsToConfirm = useMemo(
    () => (record ? getHackathonDetailsToConfirm(record) : []),
    [record],
  )

  if (state === 'loading') {
    return (
      <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <HackathonLoadingState label="Loading hackathon details…" />
      </section>
    )
  }

  if (state === 'not_configured') {
    return (
      <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <HackathonConfigState />
      </section>
    )
  }

  if (state === 'error') {
    return (
      <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <HackathonErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
      </section>
    )
  }

  if (state === 'not_found' || !record) {
    return (
      <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <HackathonNotFoundState
          action={
            <Link to="/explore" className={getButtonClassName('primary')}>
              Back to Explore
            </Link>
          }
        />
      </section>
    )
  }

  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <Link
        to="/explore"
        className="inline-flex items-center gap-2 rounded-lg text-sm font-medium text-[#65738B] hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Explore
      </Link>

      <div className="mt-6 rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm shadow-[#172033]/5 sm:p-8 lg:p-10">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EAF2] bg-[#F7F9FC] px-2.5 py-1 text-xs font-medium text-[#65738B]">
                <Shield className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
                Verification: {formatVerificationStatus(record.verification_status)}
              </span>
              <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
                record.registration_url_verified_at
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}>
                {record.registration_url_verified_at
                  ? 'Registration destination verified'
                  : registrationLink
                    ? 'Registration destination unverified'
                    : 'Registration destination not provided'}
              </span>
              <span className="inline-flex items-center rounded-full border border-[#E5EAF2] bg-[#F7F9FC] px-2.5 py-1 text-xs font-medium text-[#65738B]">
                {getRegistrationStateLabel(record.registration_deadline)}
              </span>
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">{record.title}</h1>
            <p className="mt-2 text-base text-[#65738B]">Organizer: {displayText(record.organizer_name)}</p>
            <div className="mt-4"><HackathonActions hackathonId={record.id} /></div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
            {registrationLink ? (
              <a href={registrationLink} target="_blank" rel="noreferrer noopener" className={getButtonClassName('primary')}>
                {registrationLinkLabel}
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : (
              <span className="inline-flex items-center justify-center rounded-xl border border-[#E5EAF2] bg-[#F7F9FC] px-5 py-2.5 text-sm font-medium text-[#65738B]">
                Registration link: Not specified
              </span>
            )}
            {officialEventLink && officialEventLink !== registrationLink ? (
              <a href={officialEventLink} target="_blank" rel="noreferrer noopener" className={getButtonClassName('secondary')}>
                Official event page
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
            {organizerWebsiteLink ? (
              <a href={organizerWebsiteLink} target="_blank" rel="noreferrer noopener" className={getButtonClassName('secondary')}>
                Organizer website
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
            {!officialEventLink && !organizerWebsiteLink && legacyEventLink && legacyEventLink !== registrationLink ? (
              <a href={legacyEventLink} target="_blank" rel="noreferrer noopener" className={getButtonClassName('secondary')}>
                Event link
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
          </div>
        </div>

        <section className="mt-6 rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/70 p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">{descriptionSourceLabel}</p>
          <p className="mt-2 whitespace-pre-line text-base leading-7 text-[#65738B]">{displayText(record.description)}</p>
          {record.description_source === 'metadata_summary' ? (
            <p className="mt-3 text-xs leading-5 text-[#65738B]">
              This is a transparent summary of available listing metadata, not the organiser’s full event brief. Open the source listing for the original details.
            </p>
          ) : null}
        </section>

        {detailsToConfirm.length > 0 ? (
          <section
            className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-5 sm:p-6"
            aria-labelledby="details-to-confirm-heading"
            role="note"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="details-to-confirm-heading" className="text-base font-semibold text-amber-950">
                Check these details before applying
              </h2>
              <span className="rounded-full bg-white/80 px-2.5 py-1 text-xs font-semibold text-amber-900">
                {detailsToConfirm.length} {detailsToConfirm.length === 1 ? 'item' : 'items'} to confirm
              </span>
            </div>
            <p className="mt-2 text-sm leading-6 text-amber-900">
              The source did not provide enough evidence for the following information. Check the event organiser’s page before making a registration decision.
            </p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {detailsToConfirm.map((item) => (
                <li key={item} className="flex items-start gap-2 text-sm leading-6 text-amber-950">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-700" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <DetailSection title="Event overview" icon={<Globe2 className="h-4.5 w-4.5" aria-hidden="true" />}>
            <DetailRow label="Mode" value={formatMode(record.mode)} />
            <DetailRow label="Location" value={displayText(record.location)} />
            <DetailRow label="Country" value={displayText(record.country)} />
            <DetailRow label="Difficulty" value={displayText(record.difficulty)} />
            <DetailRow label="Themes" value={displayList(record.themes)} />
            <DetailRow label="Skills" value={displayList(record.skills)} />
            <DetailRow label="Technologies" value={displayList(record.technologies)} />
          </DetailSection>

          <DetailSection title="Important dates" icon={<Calendar className="h-4.5 w-4.5" aria-hidden="true" />}>
            <DetailRow label="Registration opens" value={formatDateTime(record.registration_start_at)} />
            <DetailRow label="Registration deadline" value={formatDateTime(record.registration_deadline)} />
            <DetailRow label="Event start" value={formatDateTime(record.event_start_at)} />
            <DetailRow label="Event end" value={formatDateTime(record.event_end_at)} />
            <DetailRow label="Submission deadline" value={formatDateTime(record.submission_deadline)} />
          </DetailSection>

          <DetailSection title="Eligibility and team requirements" icon={<Users className="h-4.5 w-4.5" aria-hidden="true" />}>
            <DetailRow label="Eligibility" value={displayText(record.eligibility)} />
            <DetailRow label="Eligible branches" value={displayList(record.eligible_branches)} />
            <DetailRow label="Eligible years" value={displayList(record.eligible_years)} />
            <DetailRow label="Team size" value={formatTeamSize(record.team_size_min, record.team_size_max)} />
            <DetailRow label="Entry fee" value={formatEntryFee(record.entry_fee, record.currency)} />
            <DetailRow label="Prize" value={formatPrize(record)} />
          </DetailSection>

          <DetailSection title="Source and verification" icon={<MapPin className="h-4.5 w-4.5" aria-hidden="true" />}>
            <DetailRow label="Discovered via" value={displayText(record.source_name)} />
            <DetailRow label="Original listing" value={discoverySourceLink ?? NOT_SPECIFIED} isLink />
            <DetailRow label="Description source" value={descriptionSourceLabel} />
            <DetailRow
              label="Registration link verification"
              value={
                record.registration_url
                  ? record.registration_url_verified_at
                    ? formatDateTime(record.registration_url_verified_at)
                    : 'Not independently verified'
                  : NOT_SPECIFIED
              }
            />
            <DetailRow label="Registration host" value={displayText(record.registration_host_name)} />
            <DetailRow label="Registration host type" value={displayText(record.registration_host_type)} />
            <DetailRow label="Verification status" value={formatVerificationStatus(record.verification_status)} />
            <DetailRow label="Publication status" value={displayText(record.publication_status)} />
            <DetailRow label="Last checked" value={formatDateTime(record.last_checked_at)} />
            <DetailRow label="Last updated" value={formatDateTime(record.last_updated_at)} />
          </DetailSection>
        </div>
      </div>
    </section>
  )
}

function DetailSection({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/60 p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-[#4263EB] ring-1 ring-inset ring-[#E5EAF2]">{icon}</span>
        <h2 className="text-lg font-semibold text-[#172033]">{title}</h2>
      </div>
      <dl className="mt-4 space-y-3">{children}</dl>
    </section>
  )
}

function DetailRow({ label, value, isLink = false }: { label: string; value: string; isLink?: boolean }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm font-medium text-[#172033]">{label}</dt>
      <dd className="text-sm leading-6 text-[#65738B] break-words">
        {isLink && value !== NOT_SPECIFIED ? (
          <a href={value} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[#4263EB] hover:text-[#3556d8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]">
            {value}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : (
          value
        )}
      </dd>
    </div>
  )
}

export default HackathonDetailsPage
