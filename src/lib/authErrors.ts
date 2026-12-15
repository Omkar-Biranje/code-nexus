type AuthErrorDetails = {
  code?: unknown
  message?: unknown
}

/**
 * Turns common Supabase email-delivery failures into instructions a tester can act on.
 * This does not bypass confirmation or claim that an email was delivered.
 */
/** Detects the Supabase response used when an account still needs email confirmation. */
export function isEmailConfirmationRequired(error: unknown): boolean {
  const details = error && typeof error === 'object' ? error as AuthErrorDetails : {}
  const code = typeof details.code === 'string' ? details.code.toLowerCase() : ''
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : typeof details.message === 'string'
        ? details.message
        : ''
  const normalized = `${code} ${message}`.toLowerCase()
  return normalized.includes('email_not_confirmed') || normalized.includes('email not confirmed')
}

export function authActionErrorMessage(error: unknown): string {
  const details = error && typeof error === 'object' ? error as AuthErrorDetails : {}
  const code = typeof details.code === 'string' ? details.code.toLowerCase() : ''
  const message = error instanceof Error
    ? error.message
    : typeof error === 'string'
      ? error
      : typeof details.message === 'string'
        ? details.message
        : ''
  const normalized = `${code} ${message}`.toLowerCase()

  if (normalized.includes('email_not_confirmed') || normalized.includes('email not confirmed')) {
    return 'Your email address is not confirmed yet. Open the confirmation link sent to your inbox, or request a new link below.'
  }

  if (
    normalized.includes('email_address_not_authorized') ||
    normalized.includes('email address not authorized') ||
    normalized.includes('email_not_authorized')
  ) {
    return 'Supabase blocked this email address because the project’s built-in sender only delivers to organization team addresses. The project owner must configure custom SMTP in Supabase → Authentication → SMTP Settings before external students can receive confirmation or reset emails. No email was delivered.'
  }

  if (normalized.includes('over_email_send_rate_limit') || normalized.includes('email rate limit exceeded')) {
    return 'Supabase’s built-in email sending limit has been reached. The project owner should configure custom SMTP for external tester emails before retrying.'
  }

  if (normalized.includes('smtp') && /(failed|error|reject|timeout|timed out)/.test(normalized)) {
    return 'The configured email server rejected or could not process this message. Ask the project owner to check the SMTP host, port, sender domain and provider logs in Supabase.'
  }

  return message || 'Something went wrong. Please try again.'
}
