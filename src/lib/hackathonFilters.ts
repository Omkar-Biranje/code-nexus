import type { HackathonFilters, HackathonRecord } from '../types/hackathon'
import { isEventExpired, isRegistrationClosedForDisplay } from './hackathonValidation'

export function filterHackathonsClientSide(
  records: HackathonRecord[],
  filters: HackathonFilters,
  now: Date = new Date(),
): HackathonRecord[] {
  const search = filters.search.trim().toLowerCase()
  const skills = splitFilterValues(filters.skills)
  const technologies = splitFilterValues(filters.technologies)
  const themes = splitFilterValues(filters.themes)

  return records.filter((record) => {
    if (search) {
      const haystack = [
        record.title,
        record.description ?? '',
        record.organizer_name ?? '',
        record.location ?? '',
        record.country ?? '',
        record.difficulty ?? '',
        record.eligibility ?? '',
        ...(record.skills ?? []),
        ...(record.technologies ?? []),
        ...(record.themes ?? []),
      ]
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(search)) return false
    }

    if (filters.mode && record.mode !== filters.mode) return false
    if (filters.difficulty && !includesText(record.difficulty, filters.difficulty)) return false
    if (filters.location && !includesText(record.location, filters.location)) return false
    if (filters.country && !includesText(record.country, filters.country)) return false
    if (filters.eligibility && !includesText(record.eligibility, filters.eligibility)) return false
    if (filters.verificationStatus !== 'all' && (record.verification_status ?? 'unverified') !== filters.verificationStatus) return false
    if (filters.registrationLinkStatus === 'verified' && !record.registration_url_verified_at) return false
    if (filters.registrationLinkStatus === 'unverified' && record.registration_url_verified_at) return false

    if (skills.length > 0 && !overlaps(record.skills, skills)) return false
    if (technologies.length > 0 && !overlaps(record.technologies, technologies)) return false
    if (themes.length > 0 && !overlaps(record.themes, themes)) return false

    if (filters.entryFee === 'free' && record.entry_fee !== 0) return false
    if (filters.entryFee === 'paid' && !(record.entry_fee != null && record.entry_fee > 0)) return false
    if (filters.entryFee === 'not_specified' && record.entry_fee != null) return false

    const hasPrize = record.prize_amount != null || Boolean(record.prize_description?.trim())
    if (filters.prize === 'has_prize' && !hasPrize) return false
    if (filters.prize === 'not_specified' && hasPrize) return false

    if (filters.teamSize === '5+') {
      if (record.team_size_max == null || record.team_size_max < 5) return false
    } else if (filters.teamSize) {
      const size = Number.parseInt(filters.teamSize, 10)
      if (Number.isFinite(size) && size > 0) {
        const min = record.team_size_min ?? 1
        const max = record.team_size_max
        if (max == null || !(size >= min && size <= max)) return false
      }
    }

    if (filters.registrationDeadline === 'open') {
      if (isRegistrationClosedForDisplay(record.registration_deadline, now) || record.registration_deadline == null) {
        return false
      }
    }

    // Registration closure is a hard stop, even when the event itself is scheduled later.
    if (isRegistrationClosedForDisplay(record.registration_deadline, now)) return false

    // Expired events should not be treated as open/current records in filtered views.
    if (isEventExpired(record.event_end_at, now)) return false

    return true
  })
}

function splitFilterValues(value: string): string[] {
  return value
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
}

function includesText(value: string | null | undefined, query: string): boolean {
  if (!value) return false
  return value.toLowerCase().includes(query.trim().toLowerCase())
}

function overlaps(values: string[] | null | undefined, wanted: string[]): boolean {
  if (!values || values.length === 0) return false
  const normalized = new Set(values.map((value) => value.toLowerCase()))
  return wanted.some((value) => normalized.has(value))
}