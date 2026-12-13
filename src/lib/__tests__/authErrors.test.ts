import { describe, expect, it } from 'vitest'
import { authActionErrorMessage } from '../authErrors'

describe('Supabase auth email error messages', () => {
  it('explains the external-recipient restriction by error code', () => {
    expect(authActionErrorMessage({
      code: 'email_address_not_authorized',
      message: 'Email address not authorized',
    })).toContain('configure custom SMTP')
  })

  it('recognizes the external-recipient restriction in an error message', () => {
    expect(authActionErrorMessage(new Error('email_address_not_authorized'))).toContain('No email was delivered')
  })

  it('explains the hosted email rate limit', () => {
    expect(authActionErrorMessage({ code: 'over_email_send_rate_limit' })).toContain('sending limit')
  })

  it('preserves unrelated provider errors for diagnosis', () => {
    expect(authActionErrorMessage(new Error('Invalid login credentials'))).toBe('Invalid login credentials')
  })

  it('provides a safe fallback for unknown errors', () => {
    expect(authActionErrorMessage(null)).toBe('Something went wrong. Please try again.')
  })
})
