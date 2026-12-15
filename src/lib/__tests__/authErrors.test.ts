import { describe, expect, it } from 'vitest'
import { authActionErrorMessage, isEmailConfirmationRequired } from '../authErrors'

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

  it('recognizes the provider wording without the error-code underscores', () => {
    expect(authActionErrorMessage(new Error('Email address not authorized'))).toContain('configure custom SMTP')
    expect(authActionErrorMessage(new Error('Email address not authorized'))).toContain('No email was delivered')
  })

  it('explains the hosted email rate limit', () => {
    expect(authActionErrorMessage({ code: 'over_email_send_rate_limit' })).toContain('sending limit')
  })

  it('preserves unrelated provider errors for diagnosis', () => {
    expect(authActionErrorMessage(new Error('Invalid login credentials'))).toBe('Invalid login credentials')
  })

  it('recognizes Supabase email-not-confirmed responses by code and message', () => {
    expect(isEmailConfirmationRequired({ code: 'email_not_confirmed' })).toBe(true)
    expect(isEmailConfirmationRequired(new Error('Email not confirmed'))).toBe(true)
    expect(isEmailConfirmationRequired(new Error('Invalid login credentials'))).toBe(false)
  })

  it('explains the confirmation step and resend option', () => {
    expect(authActionErrorMessage({ code: 'email_not_confirmed' })).toContain('request a new link below')
  })

  it('provides a safe fallback for unknown errors', () => {
    expect(authActionErrorMessage(null)).toBe('Something went wrong. Please try again.')
  })
})
