import type { HackathonRecord } from '../types/hackathon'

type HackathonCompletenessRecord = Pick<
  HackathonRecord,
  | 'description'
  | 'description_source'
  | 'organizer_name'
  | 'eligibility'
  | 'team_size_min'
  | 'team_size_max'
  | 'prize_description'
  | 'registration_deadline'
  | 'event_start_at'
  | 'mode'
  | 'location'
  | 'official_event_url'
  | 'official_url'
  | 'registration_url'
  | 'registration_url_verified_at'
>

/**
 * Returns the event facts a student should confirm before applying.
 * Missing facts are reported explicitly; this helper never infers or invents them.
 */
export function getHackathonDetailsToConfirm(record: HackathonCompletenessRecord): string[] {
  const items: string[] = []

  if (!record.organizer_name?.trim()) {
    items.push('The organizer is not specified.')
  }

  if (!record.description?.trim() || record.description_source === 'metadata_summary') {
    items.push('A full event brief is not available; the current description may only summarize listing metadata.')
  }

  if (!record.eligibility?.trim()) {
    items.push('Eligibility requirements are not specified.')
  }

  if (record.team_size_min == null || record.team_size_max == null) {
    items.push('The allowed team size is not specified.')
  }

  if (!record.prize_description?.trim()) {
    items.push('Prize details are not specified.')
  }

  if (!record.registration_deadline && !record.event_start_at) {
    items.push('No registration deadline or event start date is available.')
  }

  const eventPage = record.official_event_url?.trim() || record.official_url?.trim()
  if (!eventPage) {
    items.push('An official event information page is not available.')
  }

  if (!record.registration_url?.trim()) {
    items.push('A registration destination is not available.')
  } else if (!record.registration_url_verified_at) {
    items.push('The registration destination has not been independently verified.')
  }

  if (!record.location?.trim() && (!record.mode || record.mode === 'unknown')) {
    items.push('Event mode and location are not specified.')
  }

  return items
}
