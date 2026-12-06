import { strict as assert } from 'node:assert'
import {
  isGenericAccountRegistrationUrl,
  registrationUrlMatchesFetchedPage,
  resolveRegistrationUrlVerifiedAt,
  sameHttpsPageUrl,
} from '../_shared/registrationVerification.ts'

Deno.test('same HTTPS page URLs ignore trailing slashes and fragments', () => {
  assert.equal(
    sameHttpsPageUrl('https://events.example.com/register/#apply', 'https://events.example.com/register'),
    true,
  )
  assert.equal(
    sameHttpsPageUrl('https://events.example.com/register?event=one', 'https://events.example.com/register?event=two'),
    false,
  )
})

Deno.test('an event landing page cannot verify a different final registration URL', () => {
  assert.equal(
    registrationUrlMatchesFetchedPage(
      'https://luma.com/qv0s1qsl',
      'https://hack.telost.org/',
      'https://brabble.ai/s/hackclub-example',
    ),
    false,
  )
  assert.equal(
    resolveRegistrationUrlVerifiedAt({
      currentRegistrationUrl: 'https://hack.telost.org/',
      finalRegistrationUrl: 'https://luma.com/qv0s1qsl',
      currentVerifiedAt: null,
      fetchedRegistrationPageUrl: 'https://hack.telost.org/',
      discoverySourceUrl: 'https://brabble.ai/s/hackclub-example',
      now: '2026-12-01T18:00:00.000Z',
    }),
    null,
  )
})

Deno.test('an event detail page cannot verify itself as a registration destination', () => {
  const eventUrl = 'https://unstop.com/hackathons/beachhack-season-8-1759192'
  assert.equal(registrationUrlMatchesFetchedPage(eventUrl, eventUrl, null, [eventUrl]), false)
  assert.equal(resolveRegistrationUrlVerifiedAt({
    currentRegistrationUrl: eventUrl,
    finalRegistrationUrl: eventUrl,
    currentVerifiedAt: '2026-12-05T19:25:00.000Z',
    fetchedRegistrationPageUrl: eventUrl,
    discoverySourceUrl: null,
    eventPageUrls: [eventUrl],
    now: '2026-12-06T10:00:00.000Z',
  }), null)
})

Deno.test('a fetched registration page is verified only when it matches the final stored URL', () => {
  assert.equal(
    resolveRegistrationUrlVerifiedAt({
      currentRegistrationUrl: 'https://hack.telost.org/',
      finalRegistrationUrl: 'https://luma.com/qv0s1qsl',
      currentVerifiedAt: null,
      fetchedRegistrationPageUrl: 'https://luma.com/qv0s1qsl/',
      discoverySourceUrl: 'https://brabble.ai/s/hackclub-example',
      now: '2026-12-01T18:00:00.000Z',
    }),
    '2026-12-01T18:00:00.000Z',
  )
})

Deno.test('discovery listings cannot verify themselves as registration pages', () => {
  assert.equal(
    resolveRegistrationUrlVerifiedAt({
      currentRegistrationUrl: null,
      finalRegistrationUrl: 'https://brabble.ai/s/event-123',
      currentVerifiedAt: null,
      fetchedRegistrationPageUrl: 'https://brabble.ai/s/event-123',
      discoverySourceUrl: 'https://brabble.ai/s/event-123',
      now: '2026-12-01T18:00:00.000Z',
    }),
    null,
  )
})

Deno.test('unchanged previously verified links retain their verification timestamp', () => {
  assert.equal(
    resolveRegistrationUrlVerifiedAt({
      currentRegistrationUrl: 'https://events.example.com/register',
      finalRegistrationUrl: 'https://events.example.com/register/',
      currentVerifiedAt: '2026-11-30T10:00:00.000Z',
      fetchedRegistrationPageUrl: null,
      discoverySourceUrl: 'https://listing.example.com/event',
      now: '2026-12-01T18:00:00.000Z',
    }),
    '2026-11-30T10:00:00.000Z',
  )
})

Deno.test('generic platform account routes are not treated as event registration URLs', () => {
  assert.equal(
    isGenericAccountRegistrationUrl('https://internshala.com/registration/student?utm_source=is_competitions'),
    true,
  )
  assert.equal(isGenericAccountRegistrationUrl('https://unstop.com/login'), true)
  assert.equal(
    isGenericAccountRegistrationUrl('https://internshala.com/college_registration/associate/?utm_source=is_competitions'),
    true,
  )
  assert.equal(isGenericAccountRegistrationUrl('https://devpost.com/users/sign_up'), true)
  assert.equal(
    isGenericAccountRegistrationUrl('https://internshala.com/competitions/global-appathon-2027/'),
    false,
  )
  assert.equal(isGenericAccountRegistrationUrl('https://hack.telost.org/register'), false)
})
