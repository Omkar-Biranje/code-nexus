import { describe, expect, it } from 'vitest'
import { buildHostedEventPayload, slugifyEventTitle } from '../hostedEvents'
import type { HostedEventDraft, OrganizerProfile } from '../hostedEvents'

const organizer: OrganizerProfile = {
  id: 'organizer-id',
  display_name: 'Code Nexus Community',
  organizer_type: 'community',
  website_url: 'https://example.org',
  description: 'Student builder community',
  verification_status: 'verified',
  verification_evidence_url: 'https://example.org/about',
  verification_review_note: null,
  reviewed_at: null,
  created_at: '2026-12-23T00:00:00Z',
}

const draft: HostedEventDraft = {
  title: 'Code Nexus Buildathon',
  description: 'A practical buildathon for student teams to prototype useful software tools.',
  mode: 'online',
  location: null,
  country: 'India',
  registrationStart: '2027-01-01T10:00',
  registrationDeadline: '2027-01-10T18:00',
  eventStart: '2027-01-20T09:00',
  eventEnd: '2027-01-21T18:00',
  capacity: 120,
  waitlistEnabled: true,
}

describe('hosted event registration helpers', () => {
  it('creates stable, URL-safe slugs from event titles', () => {
    expect(slugifyEventTitle('  AI & Robotics: Build Week 2027  ')).toBe('ai-robotics-build-week-2027')
  })

  it('routes hosted events to their own Code Nexus registration page', () => {
    const payload = buildHostedEventPayload(draft, organizer, 'user-id', 'https://code-nexus.example/', '12345678abcdef')
    expect(payload.event_origin).toBe('hosted')
    expect(payload.registration_host_type).toBe('code_nexus')
    expect(payload.registration_url).toBe('https://code-nexus.example/hackathons/code-nexus-buildathon-12345678')
    expect(payload.official_event_url).toBe(payload.registration_url)
    expect(payload.registration_capacity).toBe(120)
    expect(payload.registration_waitlist_enabled).toBe(true)
    expect(payload.publication_status).toBe('draft')
  })
})
