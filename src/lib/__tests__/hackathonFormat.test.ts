import { describe, expect, it } from 'vitest'
import { isSafeExternalHttpUrl } from '../hackathonFormat'

describe('safe external organiser links', () => {
  it('accepts valid HTTPS URLs', () => {
    expect(isSafeExternalHttpUrl('https://example.com/event/register')).toBe(true)
    expect(isSafeExternalHttpUrl('HTTPS://example.com/register')).toBe(true)
  })

  it('rejects unencrypted HTTP and unsupported protocols', () => {
    expect(isSafeExternalHttpUrl('http://example.com/register')).toBe(false)
    expect(isSafeExternalHttpUrl('ftp://example.com/register')).toBe(false)
    expect(isSafeExternalHttpUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeExternalHttpUrl('//example.com/register')).toBe(false)
  })

  it('rejects credential-bearing or malformed URLs', () => {
    expect(isSafeExternalHttpUrl('https://student:password@example.com/register')).toBe(false)
    expect(isSafeExternalHttpUrl('not-a-url')).toBe(false)
    expect(isSafeExternalHttpUrl(null)).toBe(false)
    expect(isSafeExternalHttpUrl(undefined)).toBe(false)
  })
})
