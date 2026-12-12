import { describe, expect, it } from 'vitest'
import type { HackathonFilters, HackathonRecord } from '../../types/hackathon'
import { filterHackathonsClientSide } from '../hackathonFilters'

const now = new Date('2026-06-01T12:00:00Z')

const baseFilters: HackathonFilters = {
  search: '',
  skills: '',
  technologies: '',
  themes: '',
  difficulty: '',
  mode: '',
  location: '',
  country: '',
  teamSize: '',
  entryFee: 'all',
  prize: 'all',
  registrationDeadline: 'all',
  eligibility: '',
  verificationStatus: 'all',
  registrationLinkStatus: 'all',
  sort: 'registration_deadline_asc',
  page: 1,
  pageSize: 9,
}

function makeRecord(overrides: Partial<HackathonRecord>): HackathonRecord {
  return {
    id: crypto.randomUUID(),
    title: 'Hackathon',
    slug: null,
    description: null,
    description_source: null,
    organizer_name: null,
    official_url: null,
    organizer_website_url: null,
    official_event_url: null,
    discovery_source_url: null,
    registration_url: null,
    registration_url_verified_at: null,
    registration_host_type: 'unknown',
    registration_host_name: null,
    event_origin: 'external',
    is_cancelled: null,
    source_name: null,
    source_url: null,
    source_record_id: null,
    mode: 'online',
    location: null,
    country: null,
    themes: null,
    skills: null,
    technologies: null,
    difficulty: null,
    eligibility: null,
    eligible_branches: null,
    eligible_years: null,
    team_size_min: null,
    team_size_max: null,
    prize_description: null,
    prize_amount: null,
    currency: null,
    entry_fee: null,
    registration_start_at: null,
    registration_deadline: '2026-07-01T00:00:00Z',
    event_start_at: '2026-07-10T00:00:00Z',
    event_end_at: '2026-07-12T00:00:00Z',
    submission_deadline: null,
    verification_status: 'verified',
    publication_status: 'published',
    confidence_score: null,
    first_discovered_at: null,
    last_checked_at: null,
    last_updated_at: null,
    created_at: null,
    ...overrides,
  }
}

describe('hackathon filtering', () => {
  it('filters by search, skills, mode, and eligibility', () => {
    const records = [
      makeRecord({ id: '1', title: 'AI Builders', skills: ['React', 'ML'], mode: 'online', eligibility: 'Students' }),
      makeRecord({ id: '2', title: 'Robotics Jam', skills: ['C++'], mode: 'in_person', eligibility: 'Professionals' }),
    ]

    expect(
      filterHackathonsClientSide(records, { ...baseFilters, search: 'AI', skills: 'React', mode: 'online', eligibility: 'Students' }, now).map((r) => r.id),
    ).toEqual(['1'])
  })

  it('filters by entry fee, prize, and team size', () => {
    const records = [
      makeRecord({ id: '1', entry_fee: 0, prize_amount: 1000, team_size_min: 2, team_size_max: 4 }),
      makeRecord({ id: '2', entry_fee: 25, prize_description: null, prize_amount: null, team_size_min: 1, team_size_max: 1 }),
    ]

    expect(filterHackathonsClientSide(records, { ...baseFilters, entryFee: 'free', prize: 'has_prize', teamSize: '3' }, now).map((r) => r.id)).toEqual(['1'])
    expect(filterHackathonsClientSide(records, { ...baseFilters, entryFee: 'paid', prize: 'not_specified', teamSize: '1' }, now).map((r) => r.id)).toEqual(['2'])
  })

  it('treats 5+ as any known team capacity of at least five', () => {
    const records = [
      makeRecord({ id: 'small', team_size_min: 2, team_size_max: 4 }),
      makeRecord({ id: 'exact-five', team_size_min: 2, team_size_max: 5 }),
      makeRecord({ id: 'larger-team', team_size_min: 6, team_size_max: 8 }),
      makeRecord({ id: 'unknown-capacity', team_size_min: 1, team_size_max: null }),
    ]

    expect(
      filterHackathonsClientSide(records, { ...baseFilters, teamSize: '5+' }, now).map((record) => record.id),
    ).toEqual(['exact-five', 'larger-team'])
  })

  it('excludes expired registrations from open registration filter', () => {
    const records = [
      makeRecord({ id: 'open', registration_deadline: '2026-07-01T00:00:00Z' }),
      makeRecord({ id: 'closed', registration_deadline: '2026-05-01T00:00:00Z' }),
    ]

    expect(
      filterHackathonsClientSide(records, { ...baseFilters, registrationDeadline: 'open' }, now).map((r) => r.id),
    ).toEqual(['open'])
  })

  it('handles unknown fields without treating them as matches for specific filters', () => {
    const records = [
      makeRecord({ id: 'unknown', skills: null, technologies: null, themes: null, entry_fee: null, prize_amount: null, prize_description: null }),
      makeRecord({ id: 'known', skills: ['React'], entry_fee: 0, prize_description: 'Swag' }),
    ]

    expect(filterHackathonsClientSide(records, { ...baseFilters, skills: 'React' }, now).map((r) => r.id)).toEqual(['known'])
    expect(filterHackathonsClientSide(records, { ...baseFilters, entryFee: 'not_specified', prize: 'not_specified' }, now).map((r) => r.id)).toEqual(['unknown'])
  })

  it('excludes expired events from filtered results', () => {
    const records = [
      makeRecord({ id: 'current', event_end_at: '2026-07-01T00:00:00Z' }),
      makeRecord({ id: 'expired', event_end_at: '2026-05-01T00:00:00Z', registration_deadline: '2026-04-01T00:00:00Z' }),
    ]

    expect(filterHackathonsClientSide(records, baseFilters, now).map((r) => r.id)).toEqual(['current'])
  })

  it('removes closed registrations even when the event date is in the future', () => {
    const records = [
      makeRecord({ id: 'open-later', registration_deadline: '2026-06-10T00:00:00Z', event_end_at: '2026-07-01T00:00:00Z' }),
      makeRecord({ id: 'registration-closed', registration_deadline: '2026-05-31T23:59:00Z', event_end_at: '2026-07-01T00:00:00Z' }),
    ]

    expect(filterHackathonsClientSide(records, baseFilters, now).map((r) => r.id)).toEqual(['open-later'])
  })

  it('filters event verification and registration-link verification independently', () => {
    const records = [
      makeRecord({ id: 'both-verified', verification_status: 'verified', registration_url_verified_at: '2026-05-30T10:00:00Z' }),
      makeRecord({ id: 'event-pending', verification_status: 'pending', registration_url_verified_at: null }),
      makeRecord({ id: 'event-verified-link-pending', verification_status: 'verified', registration_url_verified_at: null }),
      makeRecord({ id: 'event-unverified', verification_status: 'unverified', registration_url_verified_at: null }),
    ]

    expect(filterHackathonsClientSide(records, { ...baseFilters, verificationStatus: 'verified' }, now).map((r) => r.id))
      .toEqual(['both-verified', 'event-verified-link-pending'])
    expect(filterHackathonsClientSide(records, { ...baseFilters, verificationStatus: 'pending' }, now).map((r) => r.id))
      .toEqual(['event-pending'])
    expect(filterHackathonsClientSide(records, { ...baseFilters, registrationLinkStatus: 'verified' }, now).map((r) => r.id))
      .toEqual(['both-verified'])
    expect(filterHackathonsClientSide(records, { ...baseFilters, registrationLinkStatus: 'unverified' }, now).map((r) => r.id))
      .toEqual(['event-pending', 'event-verified-link-pending', 'event-unverified'])
  })

})