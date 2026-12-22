import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, ArrowRight, Calendar, ExternalLink, Globe2, Users } from 'lucide-react'
import { HackathonConfigState, HackathonErrorState, HackathonLoadingState, HackathonNotFoundState } from '../components/hackathons/HackathonStates'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import {
  displayList,
  formatDateTime,
  formatEntryFee,
  formatMode,
  formatPrize,
  formatTeamSize,
  getRegistrationStateLabel,
  isSafeExternalHttpUrl,
} from '../lib/hackathonFormat'
import { getButtonClassName } from '../components/ui/buttonStyles'
import HackathonActions from '../components/hackathons/HackathonActions'
import ExternalRegistrationTracker from '../components/hackathons/ExternalRegistrationTracker'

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
  const discoverySourceLink = useMemo(
    () => (record && isSafeExternalHttpUrl(record.discovery_source_url) ? record.discovery_source_url : null),
    [record],
  )
  const descriptionSourceLabel = record?.description_source === 'metadata_summary'
    ? 'Event overview · source listing'
    : record?.description_source === 'enriched_page'
      ? 'Event information · organiser/event page'
      : record?.description_source === 'source_listing'
        ? 'Event overview · source listing'
        : 'Event overview'
  const rawRegistrationStatus = record ? getRegistrationStateLabel(record.registration_deadline) : ''
  const registrationStatusLabel = rawRegistrationStatus.startsWith('Registration deadline')
    ? 'See event page'
    : rawRegistrationStatus

  const missingOverviewFields = [
    !(record?.mode && record.mode !== 'unknown') ? 'Mode' : null,
    !record?.location?.trim() ? 'Location' : null,
    !record?.country?.trim() ? 'Country' : null,
    !record?.difficulty?.trim() ? 'Difficulty' : null,
    !record?.themes?.length ? 'Themes' : null,
    !record?.skills?.length ? 'Skills' : null,
    !record?.technologies?.length ? 'Technologies' : null,
  ].filter((field): field is string => field !== null)
  const missingDateFields = [
    !record?.registration_start_at ? 'Registration opens' : null,
    !record?.registration_deadline ? 'Registration deadline' : null,
    !record?.event_start_at ? 'Event start' : null,
    !record?.event_end_at ? 'Event end' : null,
    !record?.submission_deadline ? 'Submission deadline' : null,
  ].filter((field): field is string => field !== null)
  const missingEligibilityFields = [
    !record?.eligibility?.trim() ? 'Eligibility' : null,
    !record?.eligible_branches?.length ? 'Eligible branches' : null,
    !record?.eligible_years?.length ? 'Eligible years' : null,
    record?.team_size_min == null && record?.team_size_max == null ? 'Team size' : null,
    record?.entry_fee == null ? 'Entry fee' : null,
    !record?.prize_description?.trim() && record?.prize_amount == null ? 'Prize' : null,
  ].filter((field): field is string => field !== null)
  const hasOverviewDetails = missingOverviewFields.length < 7
  const hasDateDetails = missingDateFields.length < 5
  const hasEligibilityDetails = missingEligibilityFields.length < 6
  const hasSourceDetails = Boolean(
    officialEventLink || organizerWebsiteLink || legacyEventLink || discoverySourceLink ||
    record?.source_name?.trim() || record?.last_checked_at || record?.last_updated_at
  )

  if (state === 'loading') {
    return (
      <section className="cnx-page-shell mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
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
              <span className="inline-flex items-center rounded-full border border-[#E5EAF2] bg-[#F7F9FC] px-2.5 py-1 text-xs font-medium text-[#65738B]">
                {registrationStatusLabel}
              </span>
            </div>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">{record.title}</h1>
            {record.organizer_name?.trim() ? <p className="mt-2 text-base text-[#65738B]">Organizer: {record.organizer_name}</p> : null}
            <div className="mt-4"><HackathonActions hackathonId={record.id} /></div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row lg:flex-col">
            {record.event_origin === 'hosted' ? (
              <Link to={'/hackathons/' + (record.slug ?? record.id) + '/register'} className={getButtonClassName('primary')}>
                Register on Code Nexus
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            ) : registrationLink ? (
              <a href="#external-registration" className={getButtonClassName('primary')}>
                Start registration
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
            ) : null}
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

        {record.event_origin === 'external' && registrationLink ? (
          <ExternalRegistrationTracker
            hackathonId={record.id}
            registrationUrl={registrationLink}
            providerLabel={record.registration_host_name}
          />
        ) : null}

        {record.description?.trim() ? (
          <section className="mt-6 rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/70 p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">{descriptionSourceLabel}</p>
            <p className="mt-2 whitespace-pre-line text-base leading-7 text-[#65738B]">{record.description}</p>
          </section>
        ) : null}

        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          {hasOverviewDetails ? (
            <DetailSection title="Event overview" icon={<Globe2 className="h-4.5 w-4.5" aria-hidden="true" />}>
              {record.mode && record.mode !== 'unknown' ? <DetailRow label="Mode" value={formatMode(record.mode)} /> : null}
              {record.location?.trim() ? <DetailRow label="Location" value={record.location.trim()} /> : null}
              {record.country?.trim() ? <DetailRow label="Country" value={record.country.trim()} /> : null}
              {record.difficulty?.trim() ? <DetailRow label="Difficulty" value={record.difficulty.trim()} /> : null}
              {record.themes?.length ? <DetailRow label="Themes" value={displayList(record.themes)} /> : null}
              {record.skills?.length ? <DetailRow label="Skills" value={displayList(record.skills)} /> : null}
              {record.technologies?.length ? <DetailRow label="Technologies" value={displayList(record.technologies)} /> : null}
              <MissingFields fields={missingOverviewFields} />
            </DetailSection>
          ) : (
            <DetailSection title="Event overview" icon={<Globe2 className="h-4.5 w-4.5" aria-hidden="true" />}>
              <p className="text-sm leading-6 text-[#65738B]">The listing does not include overview details yet. Check the official event page before applying.</p>
            </DetailSection>
          )}
          {hasDateDetails ? (
            <DetailSection title="Important dates" icon={<Calendar className="h-4.5 w-4.5" aria-hidden="true" />}>
              {record.registration_start_at ? <DetailRow label="Registration opens" value={formatDateTime(record.registration_start_at)} /> : null}
              {record.registration_deadline ? <DetailRow label="Registration deadline" value={formatDateTime(record.registration_deadline)} /> : null}
              {record.event_start_at ? <DetailRow label="Event start" value={formatDateTime(record.event_start_at)} /> : null}
              {record.event_end_at ? <DetailRow label="Event end" value={formatDateTime(record.event_end_at)} /> : null}
              {record.submission_deadline ? <DetailRow label="Submission deadline" value={formatDateTime(record.submission_deadline)} /> : null}
              <MissingFields fields={missingDateFields} />
            </DetailSection>
          ) : (
            <DetailSection title="Important dates" icon={<Calendar className="h-4.5 w-4.5" aria-hidden="true" />}>
              <p className="text-sm leading-6 text-[#65738B]">The listing does not publish registration or event dates yet. Check the official event page before making plans.</p>
              {officialEventLink ? <SourceLink href={officialEventLink} label="Check official event page" /> : null}
            </DetailSection>
          )}
          {hasEligibilityDetails ? (
            <DetailSection title="Eligibility and team requirements" icon={<Users className="h-4.5 w-4.5" aria-hidden="true" />}>
              {record.eligibility?.trim() ? <DetailRow label="Eligibility" value={record.eligibility.trim()} /> : null}
              {record.eligible_branches?.length ? <DetailRow label="Eligible branches" value={displayList(record.eligible_branches)} /> : null}
              {record.eligible_years?.length ? <DetailRow label="Eligible years" value={displayList(record.eligible_years)} /> : null}
              {record.team_size_min != null || record.team_size_max != null ? <DetailRow label="Team size" value={formatTeamSize(record.team_size_min, record.team_size_max)} /> : null}
              {record.entry_fee != null ? <DetailRow label="Entry fee" value={formatEntryFee(record.entry_fee, record.currency)} /> : null}
              {record.prize_description?.trim() || record.prize_amount != null ? <DetailRow label="Prize" value={formatPrize(record)} /> : null}
              <MissingFields fields={missingEligibilityFields} />
            </DetailSection>
          ) : null}
        </div>
        {hasSourceDetails ? (
          <details className="mt-8 rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/70 p-5 sm:p-6">
            <summary className="cursor-pointer list-none text-sm font-semibold text-[#24324B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4263EB]">
              Source links and latest checks
            </summary>
            <div className="mt-4 flex flex-wrap gap-3">
              {officialEventLink ? <SourceLink href={officialEventLink} label="Official event page" /> : null}
              {organizerWebsiteLink ? <SourceLink href={organizerWebsiteLink} label="Organiser website" /> : null}
              {legacyEventLink && legacyEventLink !== officialEventLink ? <SourceLink href={legacyEventLink} label="Event listing" /> : null}
              {discoverySourceLink ? <SourceLink href={discoverySourceLink} label="Original discovery page" /> : null}
            </div>
            <p className="mt-4 text-xs leading-5 text-[#8995A9]">
              Event information is gathered from the linked event and organiser pages. Details are refreshed when the source pages are checked.
            </p>
            {record.last_checked_at ? <p className="mt-2 text-xs text-[#8995A9]">Last checked: {formatDateTime(record.last_checked_at)}</p> : null}
            {record.last_updated_at ? <p className="mt-1 text-xs text-[#8995A9]">Last information update: {formatDateTime(record.last_updated_at)}</p> : null}
          </details>
        ) : null}
      </div>
    </section>
  )
}

function MissingFields({ fields }: { fields: string[] }) {
  if (!fields.length) return null
  return (
    <details className="mt-4 rounded-xl border border-[#E5EAF2] bg-white/80 p-3">
      <summary className="cursor-pointer text-xs font-semibold text-[#65738B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#4263EB]">
        {fields.length} details not included in the listing
      </summary>
      <p className="mt-2 text-xs leading-5 text-[#8995A9]">Not supplied: {fields.join(', ')}.</p>
    </details>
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
  const normalized = value.trim().toLowerCase()
  if (!normalized || ['not specified', 'not provided', 'unknown', 'n/a', '—'].includes(normalized)) return null
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm font-medium text-[#172033]">{label}</dt>
      <dd className="text-sm leading-6 text-[#65738B] break-words">
        {isLink ? (
          <a href={value} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[#4263EB] hover:text-[#3556d8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]">
            {value}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : value}
      </dd>
    </div>
  )
}

function SourceLink({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3EF] bg-white px-3 py-2 text-xs font-semibold text-[#46546D] transition hover:border-[#AEBBFA] hover:text-[#344FBC]">
      {label}
      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  )
}

export default HackathonDetailsPage
