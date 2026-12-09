import { Link } from 'react-router'
import { ArrowUpRight, Calendar, CheckCircle2, Clock3, ExternalLink, Globe2, MapPin, Shield } from 'lucide-react'
import type { HackathonRecord } from '../../types/hackathon'
import {
  displayList,
  displayText,
  formatDate,
  formatDateTime,
  formatMode,
  formatVerificationStatus,
  getRegistrationStateLabel,
  isSafeExternalHttpUrl,
} from '../../lib/hackathonFormat'
import { isRegistrationClosedForDisplay } from '../../lib/hackathonValidation'
import HackathonActions from './HackathonActions'

interface HackathonListCardProps {
  hackathon: HackathonRecord
}

function HackathonListCard({ hackathon }: HackathonListCardProps) {
  const registrationState = getRegistrationStateLabel(hackathon.registration_deadline)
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
  const registrationLinkLabel = eventAndRegistrationSame
    ? 'Event page / registration'
    : hackathon.registration_url_verified_at
      ? 'Registration link'
      : 'Registration destination (unverified)'

  return (
    <article className="cnx-glass-card cnx-card-3d flex h-full flex-col rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5 transition duration-200 hover:-translate-y-0.5 hover:border-[#4263EB]/25 hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5EAF2] bg-[#F7F9FC] px-2.5 py-1 text-xs font-medium text-[#65738B]">
              <Shield className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
              {formatVerificationStatus(hackathon.verification_status)}
            </span>
            <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${
              hackathon.registration_url_verified_at
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}>
              {hackathon.registration_url_verified_at
                ? 'Registration destination verified'
                : registrationLink
                  ? 'Registration destination unverified'
                  : 'Registration destination not provided'}
            </span>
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
          <p className="mt-1 text-sm text-[#65738B]">{displayText(hackathon.organizer_name)}</p>
          <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#65738B]">
            {hackathon.description?.trim() || 'The organiser has not provided a detailed event description yet.'}
          </p>
        </div>
      </div>

      <dl className="mt-5 grid flex-1 gap-3 text-sm">
        <div className="flex gap-3">
          <Globe2 className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
          <div>
            <dt className="font-medium text-[#172033]">Mode / location</dt>
            <dd className="text-[#65738B]">
              {formatMode(hackathon.mode)}
              {hackathon.location || hackathon.country
                ? ` · ${[hackathon.location, hackathon.country].filter(Boolean).join(', ')}`
                : ''}
            </dd>
          </div>
        </div>
        <div className="flex gap-3">
          <Calendar className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
          <div>
            <dt className="font-medium text-[#172033]">Registration deadline</dt>
            <dd className="text-[#65738B]">{formatDateTime(hackathon.registration_deadline)}</dd>
          </div>
        </div>
        <div className="flex gap-3">
          <Clock3 className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
          <div>
            <dt className="font-medium text-[#172033]">Event dates</dt>
            <dd className="text-[#65738B]">
              {formatDate(hackathon.event_start_at)} – {formatDate(hackathon.event_end_at)}
            </dd>
          </div>
        </div>
        <div className="flex gap-3">
          <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
          <div>
            <dt className="font-medium text-[#172033]">Source & last checked</dt>
            <dd className="text-[#65738B]">
              {displayText(hackathon.source_name)}
            </dd>
          </div>
        </div>
        <div className="flex gap-3">
          <MapPin className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
          <div>
            <dt className="font-medium text-[#172033]">Themes / skills</dt>
            <dd className="text-[#65738B]">
              {displayList([...(hackathon.themes ?? []), ...(hackathon.skills ?? [])].slice(0, 6))}
            </dd>
          </div>
        </div>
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
        ) : (
          <span className="text-sm text-[#65738B]">Registration link: Not specified</span>
        )}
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