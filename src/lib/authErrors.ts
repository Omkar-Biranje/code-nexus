type AuthErrorDetails = { code?: unknown; message?: unknown }

export function isEmailConfirmationRequired(error: unknown): boolean {
  const details = error && typeof error === 'object' ? error as AuthErrorDetails : {}
  const code = typeof details.code === 'string' ? details.code.toLowerCase() : ''
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : typeof details.message === 'string' ? details.message : ''
  const normalized = `${code} ${message}`.toLowerCase()
  return normalized.includes('email_not_confirmed') || normalized.includes('email not confirmed')
}

export function authActionErrorMessage(error: unknown): string {
  const details = error && typeof error === 'object' ? error as AuthErrorDetails : {}
  const code = typeof details.code === 'string' ? details.code.toLowerCase() : ''
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : typeof details.message === 'string' ? details.message : ''
  const normalized = `${code} ${message}`.toLowerCase()
  if (normalized.includes('email_not_confirmed') || normalized.includes('email not confirmed')) return 'Your email address is not confirmed yet. Open the confirmation link sent to your inbox, or request a new link below.'
  if (normalized.includes('over_email_send_rate_limit') || normalized.includes('email rate limit exceeded')) return 'Too many messages were requested. Wait a little before trying again.'
  if (/email[_ ]address[_ ]not[_ ]authorized|email_not_authorized|smtp|redirect url|allowed redirect/.test(normalized)) return 'We could not send the message right now. Please try again later or use the support contact provided by your programme.'
  if (/supabase|postgrest|postgres|database schema|project owner/.test(normalized)) return 'Something went wrong while processing your request. Please try again later.'
  return message || 'Something went wrong. Please try again.'
}
