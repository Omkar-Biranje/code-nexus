import { describe, expect, it } from 'vitest'
import { authActionErrorMessage, isEmailConfirmationRequired } from '../authErrors'

describe('Supabase auth email error messages', () => {
  it('explains the external-recipient restriction by error code', () => {
    expect(authActionErrorMessage({
      code: 'email_address_not_authorized',
      message: 'Email address not authorized',
    })).toContain('try again later')
  })

  it('recognizes the external-recipient restriction in an error message', () => {
    expect(authActionErrorMessage(new Error('email_address_not_authorized'))).toContain('support contact')
  })

  it('recognizes the provider wording without the error-code underscores', () => {
    expect(authActionErrorMessage(new Error('Email address not authorized'))).toContain('try again later')
    expect(authActionErrorMessage(new Error('Email address not authorized'))).toContain('support contact')
  })

  it('explains the hosted email rate limit', () => {
    expect(authActionErrorMessage({ code: 'over_email_send_rate_limit' })).toContain('Wait a little')
  })

  it('does not expose backend setup details in student-facing messages', () => {
    const message = authActionErrorMessage(new Error('SMTP error in Supabase project owner redirect URL'))
    expect(message).not.toMatch(/supabase|smtp|project owner|redirect url/i)
    expect(message).toContain('try again later')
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
