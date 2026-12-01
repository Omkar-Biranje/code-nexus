export function sameHttpsPageUrl(left: string | null, right: string | null): boolean {
  if (left === null || right === null) return left === right
  const normalize = (value: string | null): string | null => {
    if (!value) return null
    try {
      const url = new URL(value)
      if (url.protocol !== 'https:' || url.username || url.password) return null
      url.hash = ''
      url.pathname = url.pathname.replace(/\/+$/, '') || '/'
      return url.toString()
    } catch {
      return null
    }
  }

  const normalizedLeft = normalize(left)
  const normalizedRight = normalize(right)
  return normalizedLeft !== null && normalizedRight !== null && normalizedLeft === normalizedRight
}

export function registrationUrlMatchesFetchedPage(
  registrationUrl: string | null,
  fetchedPageUrl: string,
  discoverySourceUrl: string | null,
): boolean {
  return sameHttpsPageUrl(registrationUrl, fetchedPageUrl) &&
    !sameHttpsPageUrl(fetchedPageUrl, discoverySourceUrl)
}

export function resolveRegistrationUrlVerifiedAt(input: {
  currentRegistrationUrl: string | null
  finalRegistrationUrl: string | null
  currentVerifiedAt: string | null
  fetchedRegistrationPageUrl: string | null
  discoverySourceUrl: string | null
  now: string
}): string | null {
  const registrationUrlChanged = !sameHttpsPageUrl(
    input.currentRegistrationUrl,
    input.finalRegistrationUrl,
  )

  if (
    input.fetchedRegistrationPageUrl &&
    registrationUrlMatchesFetchedPage(
      input.finalRegistrationUrl,
      input.fetchedRegistrationPageUrl,
      input.discoverySourceUrl,
    )
  ) {
    return registrationUrlChanged || !input.currentVerifiedAt
      ? input.now
      : input.currentVerifiedAt
  }

  return registrationUrlChanged ? null : input.currentVerifiedAt
}
