import { strict as assert } from 'node:assert'
import {
  isManualFieldOverride,
  mergeFieldSourcesPreservingManual,
  removeManuallySourcedPatchFields,
} from '../_shared/enrichmentProvenance.ts'

Deno.test('manual field sources are identified without trusting unrelated metadata', () => {
  const sources = {
    description: { method: 'manual_official_organizer_site_research' },
    registration_deadline: { method: 'manual_official_faq_research', confirmedAbsent: true },
    mode: { method: 'jsonld.eventAttendanceMode' },
    entry_fee: { url: 'https://example.org/event' },
  }

  assert.deepEqual(isManualFieldOverride(sources, 'description'), true)
  assert.deepEqual(isManualFieldOverride(sources, 'registration_deadline'), true)
  assert.deepEqual(isManualFieldOverride(sources, 'mode'), false)
  assert.deepEqual(isManualFieldOverride(sources, 'entry_fee'), false)
  assert.deepEqual(isManualFieldOverride(null, 'description'), false)
})

Deno.test('new enrichment evidence cannot replace manually verified provenance', () => {
  const existing = {
    description: { method: 'manual_official_organizer_site_research', url: 'https://official.example/event' },
    registration_deadline: { method: 'manual_official_faq_research', confirmedAbsent: true },
    mode: { method: 'jsonld.eventAttendanceMode', url: 'https://example.org/event' },
  }
  const incoming = {
    description: { method: 'page_text.main_paragraphs', url: 'https://listing.example/event' },
    registration_deadline: { method: 'page_text.registration_deadline', url: 'https://listing.example/event' },
    mode: { method: 'page_text', url: 'https://listing.example/event' },
    prize_amount: { method: 'page_text.prize', url: 'https://listing.example/event' },
  }

  assert.deepEqual(mergeFieldSourcesPreservingManual(existing, incoming), {
    ...incoming,
    description: existing.description,
    registration_deadline: existing.registration_deadline,
  })
})

Deno.test('manual absence is preserved even when a later page provides a candidate', () => {
  const existing = {
    registration_deadline: { method: 'manual_official_faq_research', confirmedAbsent: true },
  }
  const merged = mergeFieldSourcesPreservingManual(existing, {
    registration_deadline: { method: 'page_text.registration_deadline', url: 'https://listing.example/event' },
  })
  assert.deepEqual(merged.registration_deadline, existing.registration_deadline)
})

Deno.test('manual fields are removed from an enrichment patch, including dependent fields', () => {
  const patch: Record<string, unknown> = {
    description: 'new page summary',
    description_source: 'enriched_page',
    registration_deadline: '2026-12-20T00:00:00.000Z',
    registration_url: 'https://example.org/register',
    registration_url_verified_at: '2026-12-13T00:00:00.000Z',
    mode: 'hybrid',
    prize_amount: 500,
  }
  const sources = {
    description: { method: 'manual_official_organizer_site_research' },
    registration_deadline: { method: 'manual_official_faq_research' },
    registration_url: { method: 'manual_registration_verification' },
  }

  removeManuallySourcedPatchFields(patch, sources)
  assert.deepEqual(patch, { mode: 'hybrid', prize_amount: 500 })
})
