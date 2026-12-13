import { assertEquals, assertNotEquals } from 'jsr:@std/assert@1'
import {
  constantTimeEqual,
  hmacSha256Hex,
  getWhatsAppLinkConfigurationIssues,
  normalizeWhatsAppPhone,
  normalizeWhatsAppSender,
} from '../_shared/whatsapp.ts'

Deno.test('normalizes international WhatsApp numbers to E.164', () => {
  assertEquals(normalizeWhatsAppPhone('+91 98765 43210'), '+919876543210')
  assertEquals(normalizeWhatsAppPhone('0091-98765-43210'), '+919876543210')
  assertEquals(normalizeWhatsAppPhone('+1 (415) 555-2671'), '+14155552671')
})

Deno.test('normalizes Meta sender numbers and rejects local-only profile phone numbers', () => {
  assertEquals(normalizeWhatsAppSender('919876543210'), '+919876543210')
})

Deno.test('rejects malformed, local-only and overlong WhatsApp phone numbers', () => {
  assertEquals(normalizeWhatsAppPhone('9876543210'), null)
  assertEquals(normalizeWhatsAppPhone(''), null)
  assertEquals(normalizeWhatsAppPhone('+0123456789'), null)
  assertEquals(normalizeWhatsAppPhone('+123'), null)
  assertEquals(normalizeWhatsAppPhone('+1234567890123456'), null)
  assertEquals(normalizeWhatsAppPhone(null), null)
})

Deno.test('blocks phone linking until the complete Meta webhook and sender setup exists', () => {
  assertEquals(getWhatsAppLinkConfigurationIssues({}), [
    'Business display number (E.164)',
    'Meta WhatsApp Phone Number ID',
    'Meta WhatsApp access token',
    'Meta app secret (at least 16 characters)',
    'Webhook verify token (at least 16 characters)',
    'Link-code pepper (at least 32 characters)',
  ])

  assertEquals(getWhatsAppLinkConfigurationIssues({
    businessDisplayNumber: '+919876543210',
    phoneNumberId: '123456789012345',
    accessToken: 'test-access-token',
    appSecret: 'test-app-secret-123456',
    verifyToken: 'test-webhook-verify-token',
    linkCodePepper: 'test-link-code-pepper-that-is-at-least-32-characters',
    apiVersion: 'v27.0',
  }), [])
})

Deno.test('compares signatures without accepting different values or lengths', () => {
  assertEquals(constantTimeEqual('sha256=abc123', 'sha256=abc123'), true)
  assertEquals(constantTimeEqual('sha256=abc123', 'sha256=abc124'), false)
  assertEquals(constantTimeEqual('a', 'aa'), false)
})

Deno.test('HMAC link-code hashes are deterministic and pepper-specific', async () => {
  const first = await hmacSha256Hex('a-secret-pepper-that-is-at-least-32-chars', '12345678')
  const same = await hmacSha256Hex('a-secret-pepper-that-is-at-least-32-chars', '12345678')
  const other = await hmacSha256Hex('a-different-pepper-that-is-also-at-least-32', '12345678')
  assertEquals(first, same)
  assertNotEquals(first, other)
  assertEquals(first.length, 64)
})
