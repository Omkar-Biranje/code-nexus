import { assertEquals } from 'jsr:@std/assert@1'
import {
  isManualFieldOverride,
  mergeFieldSourcesPreservingManual,
} from '../_shared/enrichmentProvenance.ts'

Deno.test('manual field sources are identified without trusting unrelated metadata', () => {
  const sources = {
    description: { method: 'manual_official_organizer_site_research' },
    registration_deadline: { method: 'manual_official_faq_research', confirmedAbsent: true },
    mode: { method: 'jsonld.eventAttendanceMode' },
    entry_fee: { url: 'https://example.org/event' },
  }

  assertEquals(isManualFieldOverride(sources, 'description'), true)
  assertEquals(isManualFieldOverride(sources, 'registration_deadline'), true)
  assertEquals(isManualFieldOverride(sources, 'mode'), false)
  assertEquals(isManualFieldOverride(sources, 'entry_fee'), false)
  assertEquals(isManualFieldOverride(null, 'description'), false)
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

  assertEquals(mergeFieldSourcesPreservingManual(existing, incoming), {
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
  assertEquals(merged.registration_deadline, existing.registration_deadline)
})
