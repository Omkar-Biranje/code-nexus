import { Link } from 'react-router'
import { ArrowUpRight, Calendar, CheckCircle2, Clock3, ExternalLink, Globe2, MapPin } from 'lucide-react'
import type { HackathonRecord } from '../../types/hackathon'
import {
  displayList,
  formatDate,
  formatDateTime,
  formatMode,
  getRegistrationStateLabel,
  isSafeExternalHttpUrl,
} from '../../lib/hackathonFormat'
import { isRegistrationClosedForDisplay } from '../../lib/hackathonValidation'
import HackathonActions from './HackathonActions'

interface HackathonListCardProps {
  hackathon: HackathonRecord
}

function HackathonListCard({ hackathon }: HackathonListCardProps) {
  const rawRegistrationState = getRegistrationStateLabel(hackathon.registration_deadline)
  const registrationState = rawRegistrationState.startsWith('Registration deadline') ? 'See event page' : rawRegistrationState
  const registrationClosed = isRegistrationClosedForDisplay(hackathon.registration_deadline)
  const detailPath = `/hackathons/${encodeURIComponent(hackathon.slug ?? hackathon.id)}`
  const eventInfoLink = isSafeExternalHttpUrl(hackathon.official_event_url)
    ? hackathon.official_event_url
    : isSafeExternalHttpUrl(hackathon.official_url) ? hackathon.official_url : null
  const organizerWebsiteLink = isSafeExternalHttpUrl(hackathon.organizer_website_url)
    ? hackathon.organizer_website_url
    : null
  const registrationLink = isSafeExternalHttpUrl(hackathon.registration_url) ? hackathon.registration_url : null
  const eventAndRegistrationSame = Boolean(eventInfoLink && registrationLink && eventInfoLink === registrationLink)
  const registrationLinkLabel = eventAndRegistrationSame ? 'Event page / registration' : 'Register'
  const locationText = [hackathon.location, hackathon.country].filter(Boolean).join(', ')
  const modeText = hackathon.mode && hackathon.mode !== 'unknown' ? formatMode(hackathon.mode) : ''
  const eventDateText = hackathon.event_start_at && hackathon.event_end_at
    ? formatDate(hackathon.event_start_at) + ' – ' + formatDate(hackathon.event_end_at)
    : hackathon.event_start_at
      ? 'Starts ' + formatDate(hackathon.event_start_at)
      : hackathon.event_end_at
        ? 'Ends ' + formatDate(hackathon.event_end_at)
        : 'Dates not published in the event listing'
  const themeSkillValues = [...(hackathon.themes ?? []), ...(hackathon.skills ?? [])].filter(Boolean).slice(0, 6)

  return (
    <article className="cnx-event-card cnx-glass-card cnx-card-3d flex h-full flex-col rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5 transition duration-200 hover:-translate-y-0.5 hover:border-[#4263EB]/25 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${
                registrationClosed
                  ? 'bg-slate-100 text-slate-700 ring-slate-200'
                  : 'bg-emerald-50 text-emerald-700 ring-emerald-200'
              }`}
            >
              {registrationState}
            </span>
          </div>
          <h3 className="mt-4 text-xl font-semibold tracking-tight text-[#172033]">
            <Link
              to={detailPath}
              className="rounded-md hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
            >
              {hackathon.title}
            </Link>
          </h3>
          {hackathon.organizer_name?.trim() ? <p className="mt-1 text-sm text-[#65738B]">{hackathon.organizer_name}</p> : null}
          {hackathon.description?.trim() ? (
            <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#65738B]">{hackathon.description}</p>
          ) : null}
        </div>
      </div>

      <dl className="mt-5 grid flex-1 gap-3 text-sm">
        <div className="min-w-0">
          <dt className="flex items-center gap-3 font-medium text-[#172033]">
            <Globe2 className="h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
            Mode / location
          </dt>
          <dd className="mt-0.5 pl-7 text-[#65738B]">{[modeText, locationText].filter(Boolean).join(' · ') || 'Not specified in the event listing'}</dd>
        </div>
        {hackathon.registration_deadline ? (
          <div className="min-w-0">
            <dt className="flex items-center gap-3 font-medium text-[#172033]">
              <Calendar className="h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
              Registration deadline
            </dt>
            <dd className="mt-0.5 pl-7 text-[#65738B]">{formatDateTime(hackathon.registration_deadline)}</dd>
          </div>
        ) : null}
        <div className="min-w-0">
          <dt className="flex items-center gap-3 font-medium text-[#172033]">
            <Clock3 className="h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
            Event dates
          </dt>
          <dd className="mt-0.5 pl-7 text-[#65738B]">{eventDateText}</dd>
        </div>
        {hackathon.last_checked_at ? (
          <div className="min-w-0">
            <dt className="flex items-center gap-3 font-medium text-[#172033]">
              <CheckCircle2 className="h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
              Last checked
            </dt>
            <dd className="mt-0.5 pl-7 text-[#65738B]">{formatDateTime(hackathon.last_checked_at)}</dd>
          </div>
        ) : null}
        {hackathon.source_name?.trim() ? (
          <div className="min-w-0">
            <dt className="flex items-center gap-3 font-medium text-[#172033]">
              <CheckCircle2 className="h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
              Source
            </dt>
            <dd className="mt-0.5 pl-7 text-[#65738B]">{hackathon.source_name}</dd>
          </div>
        ) : null}
        {themeSkillValues.length > 0 ? (
          <div className="min-w-0">
            <dt className="flex items-center gap-3 font-medium text-[#172033]">
              <MapPin className="h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
              Themes / skills
            </dt>
            <dd className="mt-0.5 pl-7 text-[#65738B]">{displayList(themeSkillValues)}</dd>
          </div>
        ) : null}
      </dl>

      <div className="mt-5 border-t border-[#E5EAF2] pt-4">
        <HackathonActions hackathonId={hackathon.id} compact />
      </div>

      <div className="mt-4 flex flex-wrap gap-3 border-t border-[#E5EAF2] pt-4">
        <Link
          to={detailPath}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4263EB] hover:text-[#3556d8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
        >
          View details
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        {registrationLink ? (
          <a
            href={registrationLink}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#65738B] hover:text-[#172033] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
          >
            {registrationLinkLabel}
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
        {eventInfoLink && !eventAndRegistrationSame ? (
          <a href={eventInfoLink} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#65738B] hover:text-[#172033]">
            Event information
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
        {organizerWebsiteLink ? (
          <a href={organizerWebsiteLink} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#65738B] hover:text-[#172033]">
            Organizer website
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </div>
    </article>
  )
}

export default HackathonListCard