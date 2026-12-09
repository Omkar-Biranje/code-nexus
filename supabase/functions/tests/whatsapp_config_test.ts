import { assertEquals } from 'jsr:@std/assert@1'

import { getMissingWhatsAppConfiguration } from '../_shared/whatsapp.ts'

const completeConfiguration = {
  WHATSAPP_ACCESS_TOKEN: 'test-access-token',
  WHATSAPP_PHONE_NUMBER_ID: '123456789012345',
  WHATSAPP_APP_SECRET: 'a'.repeat(32),
  WHATSAPP_VERIFY_TOKEN: 'test-verify-token',
  WHATSAPP_BUSINESS_DISPLAY_NUMBER: '+919876543210',
  WHATSAPP_LINK_CODE_PEPPER: 'p'.repeat(48),
  WHATSAPP_TEMPLATE_NAME: 'code_nexus_notification',
  WHATSAPP_TEMPLATE_LANGUAGE: 'en_US',
  WHATSAPP_API_VERSION: 'v27.0',
}

Deno.test('WhatsApp linking is ready only when sender, webhook and template config exist', () => {
  assertEquals(getMissingWhatsAppConfiguration(completeConfiguration), [])
})

Deno.test('WhatsApp config reports missing names without exposing secret values', () => {
  const missing = getMissingWhatsAppConfiguration({})
  assertEquals(missing, [
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_APP_SECRET',
    'WHATSAPP_VERIFY_TOKEN',
    'WHATSAPP_BUSINESS_DISPLAY_NUMBER',
    'WHATSAPP_LINK_CODE_PEPPER',
    'WHATSAPP_TEMPLATE_NAME',
    'WHATSAPP_TEMPLATE_LANGUAGE',
  ])
})

Deno.test('WhatsApp config rejects malformed display numbers and weak secrets', () => {
  const missing = getMissingWhatsAppConfiguration({
    ...completeConfiguration,
    WHATSAPP_BUSINESS_DISPLAY_NUMBER: '9876543210',
    WHATSAPP_APP_SECRET: 'short',
    WHATSAPP_LINK_CODE_PEPPER: 'too-short',
    WHATSAPP_PHONE_NUMBER_ID: 'not-numeric',
  })
  assertEquals(missing, [
    'WHATSAPP_BUSINESS_DISPLAY_NUMBER (must be E.164)',
    'WHATSAPP_PHONE_NUMBER_ID (must be numeric)',
    'WHATSAPP_APP_SECRET (must be at least 16 characters)',
    'WHATSAPP_LINK_CODE_PEPPER (must be at least 32 characters)',
  ])
})
