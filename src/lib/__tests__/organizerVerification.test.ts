import { describe, expect, it } from 'vitest'
import { canResubmitOrganizerApplication, normalizeOrganizerEvidenceUrl } from '../organizerVerification'

describe('organizer verification helpers', () => {
  it('accepts a public HTTPS evidence link and normalizes it', () => {
    expect(normalizeOrganizerEvidenceUrl(' https://registry.example.org/organisations/123 ')).toBe(
      'https://registry.example.org/organisations/123',
    )
  })

  it.each([
    '',
    'not a url',
    'http://registry.example.org/proof',
    'javascript:alert(1)',
    'https://user:password@registry.example.org/proof',
    'https://',
  ])('rejects unsafe or incomplete evidence URL: %s', (value) => {
    expect(normalizeOrganizerEvidenceUrl(value)).toBeNull()
  })

  it('does not accept an oversized evidence URL', () => {
    expect(normalizeOrganizerEvidenceUrl('https://evidence.example.org/' + 'a'.repeat(2050))).toBeNull()
  })

  it('allows resubmission only after an organiser rejection', () => {
    expect(canResubmitOrganizerApplication('rejected')).toBe(true)
    expect(canResubmitOrganizerApplication('pending')).toBe(false)
    expect(canResubmitOrganizerApplication('verified')).toBe(false)
    expect(canResubmitOrganizerApplication('suspended')).toBe(false)
    expect(canResubmitOrganizerApplication(undefined)).toBe(false)
  })
})
