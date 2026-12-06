import { describe, expect, it } from 'vitest'
import { getHackathonDetailsToConfirm } from '../hackathonCompleteness'
import type { HackathonRecord } from '../../types/hackathon'

function makeRecord(overrides: Partial<HackathonRecord> = {}): HackathonRecord {
  return {
    id: 'test-hackathon',
    title: 'Test Hackathon',
    slug: 'test-hackathon',
    description: 'Build a useful prototype.',
    description_source: 'source_listing',
    organizer_name: 'Test Organizer',
    official_url: 'https://example.org/event',
    organizer_website_url: 'https://example.org',
    official_event_url: 'https://example.org/event',
    discovery_source_url: 'https://example.org/listing',
    registration_url: 'https://example.org/register',
    registration_url_verified_at: '2026-12-01T10:00:00.000Z',
    registration_host_type: 'organizer_domain',
    registration_host_name: 'Example',
    event_origin: 'external',
    is_cancelled: false,
    source_name: 'Example Source',
    source_url: 'https://example.org/listing',
    source_record_id: 'example-1',
    mode: 'online',
    location: null,
    country: null,
    themes: [],
    skills: [],
    technologies: [],
    difficulty: null,
    eligibility: 'Open to university students.',
    eligible_branches: [],
    eligible_years: [],
    team_size_min: 2,
    team_size_max: 4,
    prize_description: 'Cash prizes.',
    prize_amount: null,
    currency: null,
    entry_fee: 0,
    registration_start_at: null,
    registration_deadline: '2026-12-20T23:59:00.000Z',
    event_start_at: '2027-01-05T09:00:00.000Z',
    event_end_at: null,
    submission_deadline: null,
    verification_status: 'pending',
    publication_status: 'published',
    confidence_score: null,
    first_discovered_at: null,
    last_checked_at: null,
    last_updated_at: null,
    created_at: null,
    ...overrides,
  }
}

describe('getHackathonDetailsToConfirm', () => {
  it('returns no warnings when the key details are available and the registration URL is verified', () => {
    expect(getHackathonDetailsToConfirm(makeRecord())).toEqual([])
  })

  it('warns that a metadata overview is not a full event brief', () => {
    const warnings = getHackathonDetailsToConfirm(makeRecord({
      description_source: 'metadata_summary',
    }))

    expect(warnings).toContain(
      'A full event brief is not available; the current description may only summarize listing metadata.',
    )
  })

  it('lists missing requirements and dates without guessing their values', () => {
    const warnings = getHackathonDetailsToConfirm(makeRecord({
      organizer_name: null,
      description: null,
      eligibility: null,
      team_size_min: null,
      team_size_max: null,
      prize_description: null,
      registration_deadline: null,
      event_start_at: null,
      mode: 'unknown',
      location: null,
      official_event_url: null,
      official_url: null,
      registration_url: null,
    }))

    expect(warnings).toHaveLength(9)
    expect(warnings).toContain('Eligibility requirements are not specified.')
    expect(warnings).toContain('A registration destination is not available.')
    expect(warnings).toContain('Event mode and location are not specified.')
  })

  it('flags an unverified registration destination but not a verified one', () => {
    expect(
      getHackathonDetailsToConfirm(makeRecord({ registration_url_verified_at: null })),
    ).toContain('The registration destination has not been independently verified.')

    expect(
      getHackathonDetailsToConfirm(makeRecord()),
    ).not.toContain('The registration destination has not been independently verified.')
  })
})
