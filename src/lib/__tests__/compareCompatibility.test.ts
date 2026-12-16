import { describe, expect, it } from 'vitest'
import type { HackathonRecord } from '../../types/hackathon'
import { calculateHackathonCompatibility, getCompatibilityRecommendation, isRecommendedCandidate, type CompatibilityProfile } from '../compareCompatibility'

const profile: CompatibilityProfile = {
  branch: 'CSE',
  semester: 1,
  country: 'India',
  interests: ['AI/ML', 'Web Development'],
  skills: [
    { skill_name: 'Python', proficiency: 3 },
    { skill_name: 'React', proficiency: 2 },
  ],
}

const event = (overrides: Partial<HackathonRecord> = {}): HackathonRecord => ({
  id: 'event-1',
  title: 'AI Build Sprint',
  slug: 'ai-build-sprint',
  description: null,
  organizer_name: 'Organizer',
  official_url: null,
  organizer_website_url: null,
  official_event_url: null,
  discovery_source_url: null,
  registration_url: null,
  registration_url_verified_at: null,
  registration_host_type: 'unknown',
  registration_host_name: null,
  event_origin: 'external',
  registration_capacity: null,
  registration_waitlist_enabled: false,
  is_cancelled: false,
  source_name: null,
  source_url: null,
  source_record_id: null,
  mode: 'online',
  location: null,
  country: null,
  themes: ['AI/ML', 'Health'],
  skills: ['Python', 'React', 'Docker'],
  technologies: [],
  difficulty: null,
  eligibility: null,
  eligible_branches: ['CSE', 'ECE'],
  eligible_years: ['1st Year'],
  team_size_min: 2,
  team_size_max: 4,
  prize_description: null,
  prize_amount: null,
  currency: null,
  entry_fee: 0,
  registration_start_at: null,
  registration_deadline: '2027-01-10T00:00:00.000Z',
  event_start_at: null,
  event_end_at: null,
  submission_deadline: null,
  verification_status: 'verified',
  publication_status: 'published',
  confidence_score: null,
  first_discovered_at: null,
  last_checked_at: null,
  last_updated_at: null,
  created_at: null,
  ...overrides,
})

describe('profile-aware hackathon comparison', () => {
  it('combines profile skill, interest, eligibility and mode signals', () => {
    const result = calculateHackathonCompatibility(event(), profile, Date.parse('2026-12-13T00:00:00Z'))
    expect(result.score).toBe(57)
    expect(result.status).toBe('eligible')
    expect(result.sharedSkills).toEqual(['Python', 'React'])
    expect(result.sharedInterests).toEqual(['AI/ML'])
    expect(result.confidence).toBe(100)
    expect(getCompatibilityRecommendation(result)).toBe('confident')
    expect(isRecommendedCandidate(result)).toBe(true)
  })

  it('uses self-reported proficiency as well as skill overlap', () => {
    const beginner = calculateHackathonCompatibility(
      event(),
      { ...profile, skills: [{ skill_name: 'Python', proficiency: 1 }, { skill_name: 'React', proficiency: 1 }] },
      Date.parse('2026-12-13T00:00:00Z'),
    )
    const confident = calculateHackathonCompatibility(
      event(),
      { ...profile, skills: [{ skill_name: 'Python', proficiency: 5 }, { skill_name: 'React', proficiency: 5 }] },
      Date.parse('2026-12-13T00:00:00Z'),
    )
    expect(confident.score).toBeGreaterThan(beginner.score ?? -1)
  })

  it('does not let missing skill data inflate the overall compatibility estimate', () => {
    const fullProfile = calculateHackathonCompatibility(
      event(),
      profile,
      Date.parse('2026-12-13T00:00:00Z'),
    )
    const profileWithoutSkills = calculateHackathonCompatibility(
      event(),
      { ...profile, skills: [] },
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(fullProfile.score).toBe(57)
    expect(profileWithoutSkills.score).toBe(43)
    expect(profileWithoutSkills.score).toBeLessThan(fullProfile.score ?? 0)
    expect(profileWithoutSkills.confidence).toBe(55)
    expect(getCompatibilityRecommendation(profileWithoutSkills)).toBe('provisional')
    expect(profileWithoutSkills.signals.find(signal => signal.key === 'skills')?.score).toBeNull()
  })

  it('scores the screenshot fixture at 10% fit with 35% evidence coverage and keeps it provisional', () => {
    const screenshotFixture = calculateHackathonCompatibility(
      event({
        skills: [],
        technologies: [],
        themes: ['Health'],
        eligible_branches: [],
        eligible_years: [],
        mode: 'online',
      }),
      { ...profile, skills: [], interests: ['AI/ML'] },
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(screenshotFixture.score).toBe(10)
    expect(screenshotFixture.confidence).toBe(35)
    expect(screenshotFixture.signals.find(signal => signal.key === 'skills')?.score).toBeNull()
    expect(screenshotFixture.signals.find(signal => signal.key === 'interests')?.score).toBe(0)
    expect(getCompatibilityRecommendation(screenshotFixture)).toBe('provisional')
    expect(isRecommendedCandidate(screenshotFixture)).toBe(true)
  })

  it('marks direct profile evidence below 35% coverage as insufficient', () => {
    const lowCoverage = calculateHackathonCompatibility(
      event({
        skills: [],
        technologies: [],
        themes: ['Health'],
        eligible_branches: [],
        eligible_years: [],
        mode: 'unknown',
      }),
      { branch: null, semester: null, country: null, interests: ['AI'], skills: [] },
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(lowCoverage.score).toBe(0)
    expect(lowCoverage.confidence).toBe(25)
    expect(getCompatibilityRecommendation(lowCoverage)).toBe('insufficient')
    expect(isRecommendedCandidate(lowCoverage)).toBe(false)
  })

  it('does not present format-only or low-coverage results as recommendations', () => {
    const formatOnly = calculateHackathonCompatibility(
      event({ skills: [], technologies: [], themes: [], eligible_branches: [], eligible_years: [], mode: 'online' }),
      { branch: null, semester: null, country: null, interests: [], skills: [] },
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(formatOnly.score).toBeNull()
    expect(getCompatibilityRecommendation(formatOnly)).toBe('insufficient')
    expect(isRecommendedCandidate(formatOnly)).toBe(false)
  })

  it('uses a provisional state whenever the fit is below 50 even with at least 50% coverage', () => {
    const result = calculateHackathonCompatibility(
      event(),
      { ...profile, skills: [{ skill_name: 'Python', proficiency: 1 }], interests: [] },
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(result.confidence).toBeGreaterThanOrEqual(50)
    expect(result.score).toBeLessThan(50)
    expect(getCompatibilityRecommendation(result)).toBe('provisional')
  })

  it('does not include unknown signals in the weighted score', () => {
    const result = calculateHackathonCompatibility(
      event({ mode: 'unknown', themes: [], eligible_branches: [], eligible_years: [] }),
      { ...profile, interests: [], skills: [] },
      Date.parse('2026-12-13T00:00:00Z'),
    )
    expect(result.score).toBeNull()
    expect(result.confidence).toBe(0)
  })

  it('treats explicit all-branch and all-year rules as known without profile branch or semester', () => {
    const result = calculateHackathonCompatibility(
      event({ eligible_branches: ['all'], eligible_years: ['all'] }),
      { ...profile, branch: null, semester: null },
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(result.status).toBe('eligible')
    expect(result.signals.find(signal => signal.key === 'eligibility')?.score).toBe(100)
  })

  it('blocks an explicit branch or year mismatch from recommendations', () => {
    const result = calculateHackathonCompatibility(event({ eligible_branches: ['ME'] }), profile, Date.parse('2026-12-13T00:00:00Z'))
    expect(result.status).toBe('not_eligible')
    expect(isRecommendedCandidate(result)).toBe(false)
  })

  it('normalises common branch aliases without matching a different engineering branch', () => {
    const computerScience = calculateHackathonCompatibility(
      event({ eligible_branches: ['Computer Science'] }),
      profile,
      Date.parse('2026-12-13T00:00:00Z'),
    )
    const electronics = calculateHackathonCompatibility(
      event({ eligible_branches: ['Electronics and Communication'] }),
      profile,
      Date.parse('2026-12-13T00:00:00Z'),
    )

    expect(computerScience.status).toBe('eligible')
    expect(electronics.status).toBe('not_eligible')
  })

  it('does not recommend closed or cancelled events', () => {
    const closed = calculateHackathonCompatibility(event({ registration_deadline: '2026-12-01T00:00:00.000Z' }), profile, Date.parse('2026-12-13T00:00:00Z'))
    const cancelled = calculateHackathonCompatibility(event({ is_cancelled: true }), profile, Date.parse('2026-12-13T00:00:00Z'))
    expect(isRecommendedCandidate(closed)).toBe(false)
    expect(isRecommendedCandidate(cancelled)).toBe(false)
  })

  it('keeps a date-only deadline open through the local deadline day in Compare', () => {
    const deadlineDayEvening = new Date(2026, 11, 13, 18, 0, 0)
    const result = calculateHackathonCompatibility(event({ registration_deadline: '2026-12-13' }), profile, deadlineDayEvening.getTime())
    expect(result.registration).toBe('open')
  })

  it('does not award a high profile score from online format alone', () => {
    const result = calculateHackathonCompatibility(
      event({ skills: [], technologies: [], themes: [], eligible_branches: [], eligible_years: [], mode: 'online' }),
      { branch: null, semester: null, country: null, interests: [], skills: [] },
      Date.parse('2026-12-13T00:00:00Z'),
    )
    expect(result.signals.find(signal => signal.key === 'location')?.score).toBe(100)
    expect(result.score).toBeNull()
    expect(isRecommendedCandidate(result)).toBe(false)
  })

  it('keeps unknown profile information unknown rather than guessing', () => {
    const result = calculateHackathonCompatibility(event({ mode: 'in_person', eligible_branches: ['CSE'], eligible_years: ['2nd Year'] }), {
      branch: null, semester: null, country: null, interests: [], skills: [],
    }, Date.parse('2026-12-13T00:00:00Z'))
    expect(result.status).toBe('unknown')
    expect(result.signals.find(signal => signal.key === 'location')?.score).toBeNull()
    expect(result.signals.find(signal => signal.key === 'eligibility')?.score).toBeNull()
  })
})
