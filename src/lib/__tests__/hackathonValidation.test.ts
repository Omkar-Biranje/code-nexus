import { describe, expect, it } from 'vitest'
import type { HackathonRecord } from '../../types/hackathon'
import {
  canMarkVerifiedFromSearchResult,
  findDuplicateOfficialUrlRecords,
  isRegistrationClosedForDisplay,
  isRegistrationOpen,
  isValidHttpUrl,
  normalizeOfficialUrlForComparison,
  normalizeOrganizerName,
  normalizeTitle,
  sanitizeUnknownToNull,
  toNullableString,
  validateDateOrdering,
  validateHackathonRecord,
  validateTeamSize,
  validateUrlField,
} from '../hackathonValidation'

const baseRecord: HackathonRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Sample Event',
  slug: 'sample-event',
  description: null,
  description_source: null,
  organizer_name: null,
  official_url: null,
  organizer_website_url: null,
  official_event_url: null,
  discovery_source_url: null,
  registration_url: null,
  registration_host_type: 'unknown',
  registration_host_name: null,
  event_origin: 'external',
  is_cancelled: null,
  source_name: null,
  source_url: null,
  source_record_id: null,
  mode: null,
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
  registration_deadline: null,
  event_start_at: null,
  event_end_at: null,
  submission_deadline: null,
  verification_status: 'unverified',
  publication_status: 'draft',
  confidence_score: null,
  first_discovered_at: null,
  last_checked_at: null,
  last_updated_at: null,
  created_at: null,
}

describe('URL validation', () => {
  it('accepts valid http(s) URLs', () => {
    expect(isValidHttpUrl('https://example.com/event')).toBe(true)
    expect(isValidHttpUrl('http://example.com')).toBe(true)
  })

  it('rejects invalid or unsupported URLs', () => {
    expect(isValidHttpUrl('ftp://example.com')).toBe(false)
    expect(isValidHttpUrl('not-a-url')).toBe(false)
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false)
  })

  it('treats unknown URL fields as null-compatible and reports invalid values', () => {
    expect(validateUrlField('official_url', null)).toBeNull()
    expect(validateUrlField('official_url', undefined)).toBeNull()
    expect(validateUrlField('official_url', '')).toBeNull()
    expect(validateUrlField('official_url', 'example.com')).toEqual({
      field: 'official_url',
      message: 'official_url must be a valid http(s) URL.',
    })
  })
})

describe('date validation', () => {
  it('accepts logically ordered dates', () => {
    expect(
      validateDateOrdering({
        registration_start_at: '2026-01-01T00:00:00Z',
        registration_deadline: '2026-01-10T00:00:00Z',
        event_start_at: '2026-01-11T00:00:00Z',
        event_end_at: '2026-01-12T00:00:00Z',
        submission_deadline: '2026-01-12T00:00:00Z',
      }),
    ).toEqual([])
  })

  it('rejects impossible or inverted date ranges', () => {
    const issues = validateDateOrdering({
      registration_start_at: '2026-01-10T00:00:00Z',
      registration_deadline: '2026-01-01T00:00:00Z',
      event_start_at: '2026-01-12T00:00:00Z',
      event_end_at: '2026-01-11T00:00:00Z',
      submission_deadline: '2026-01-10T00:00:00Z',
    })

    expect(issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining(['registration_start_at', 'event_start_at', 'submission_deadline']),
    )
  })

  it('does not infer missing dates and allows unknown values', () => {
    expect(
      validateDateOrdering({
        registration_start_at: null,
        registration_deadline: null,
        event_start_at: null,
        event_end_at: '2026-02-01T00:00:00Z',
        submission_deadline: null,
      }),
    ).toEqual([])
  })
})

describe('team size validation', () => {
  it('accepts valid team size ranges', () => {
    expect(validateTeamSize({ team_size_min: 1, team_size_max: 4 })).toEqual([])
    expect(validateTeamSize({ team_size_min: null, team_size_max: 4 })).toEqual([])
  })

  it('rejects impossible team size ranges', () => {
    expect(validateTeamSize({ team_size_min: 5, team_size_max: 2 })).toEqual([
      { field: 'team_size_min', message: 'Minimum team size cannot exceed maximum team size.' },
    ])
    expect(validateTeamSize({ team_size_min: 0, team_size_max: 2 })[0]?.field).toBe('team_size_min')
  })
})

describe('duplicate detection and normalization', () => {
  it('normalizes titles and organizer names without fabricating values', () => {
    expect(normalizeTitle('  Code   Nexus  Hack ')).toBe('Code Nexus Hack')
    expect(normalizeOrganizerName('  Open   Source  Club ')).toBe('Open Source Club')
    expect(normalizeTitle('   ')).toBeNull()
  })

  it('normalizes source placeholder organizer values to null', () => {
    for (const placeholder of ['N/A', 'na', 'Unknown', 'TBD', 'Not Available', 'None', 'See listing', 'Listed on Internshala', 'Listed on Devpost']) {
      expect(normalizeOrganizerName(placeholder)).toBeNull()
    }
    expect(normalizeOrganizerName('Open Source Club')).toBe('Open Source Club')
  })

  it('detects duplicate official URLs using normalized comparison', () => {
    const duplicates = findDuplicateOfficialUrlRecords([
      { id: 'a', official_url: 'https://Example.com/events/hack/' },
      { id: 'b', official_url: 'https://example.com/events/hack' },
      { id: 'c', official_url: 'https://different.example.com/events/hack' },
    ])

    expect(duplicates).toHaveLength(1)
    expect(duplicates[0]?.normalizedUrl).toBe('https://example.com/events/hack')
    expect(duplicates[0]?.records.map((record) => record.id)).toEqual(['a', 'b'])
    expect(normalizeOfficialUrlForComparison('not-a-url')).toBeNull()
  })
})

describe('event validation and data quality rules', () => {
  it('aggregates event validation issues', () => {
    const issues = validateHackathonRecord({
      ...baseRecord,
      official_url: 'invalid-url',
      registration_deadline: '2026-01-10T00:00:00Z',
      event_end_at: '2026-01-01T00:00:00Z',
      team_size_min: 4,
      team_size_max: 2,
    })

    expect(issues.map((issue) => issue.field)).toEqual(
      expect.arrayContaining(['official_url', 'registration_deadline', 'team_size_min']),
    )
  })

  it('keeps unknown values null and never marks records verified from search results', () => {
    expect(toNullableString(undefined)).toBeNull()
    expect(toNullableString('  ')).toBeNull()
    expect(sanitizeUnknownToNull(undefined)).toBeNull()
    expect(sanitizeUnknownToNull('known')).toBe('known')
    expect(canMarkVerifiedFromSearchResult()).toBe(false)
  })
})

describe('expired registration handling', () => {
  it('treats expired registrations as closed for display', () => {
    const now = new Date('2026-06-01T12:00:00Z')
    expect(isRegistrationClosedForDisplay('2026-05-01T12:00:00Z', now)).toBe(true)
    expect(isRegistrationClosedForDisplay('2026-07-01T12:00:00Z', now)).toBe(false)
    expect(isRegistrationClosedForDisplay(null, now)).toBe(false)
  })

  it('keeps date-only registration deadlines open through the local calendar day', () => {
    const endOfDeadlineDay = new Date(2026, 5, 1, 18, 0, 0)
    const nextDay = new Date(2026, 5, 2, 0, 1, 0)
    expect(isRegistrationOpen('2026-06-01', endOfDeadlineDay)).toBe(true)
    expect(isRegistrationClosedForDisplay('2026-06-01', endOfDeadlineDay)).toBe(false)
    expect(isRegistrationClosedForDisplay('2026-06-01', nextDay)).toBe(true)
  })
})