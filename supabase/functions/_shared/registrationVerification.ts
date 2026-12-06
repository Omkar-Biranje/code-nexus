const genericAccountRegistrationRoutes: Record<string, RegExp[]> = {
  'internshala.com': [
    /^\/registration\/student\/?$/i,
    /^\/registration\/college\/?$/i,
    /^\/college_registration\/associate\/?$/i,
  ],
  'unstop.com': [
    /^\/login\/?$/i,
    /^\/signup\/?$/i,
    /^\/register\/?$/i,
    /^\/auth\/(?:login|signup|register)\/?$/i,
  ],
  'devpost.com': [
    /^\/users\/sign_in\/?$/i,
    /^\/users\/sign_up\/?$/i,
  ],
  'devfolio.co': [
    /^\/login\/?$/i,
    /^\/signup\/?$/i,
    /^\/register\/?$/i,
  ],
  'luma.com': [
    /^\/login\/?$/i,
    /^\/signin\/?$/i,
    /^\/signup\/?$/i,
  ],
  'lu.ma': [
    /^\/login\/?$/i,
    /^\/signin\/?$/i,
    /^\/signup\/?$/i,
  ],
  'hack2skill.com': [
    /^\/login\/?$/i,
    /^\/signup\/?$/i,
    /^\/register\/?$/i,
  ],
  'hack2skill.in': [
    /^\/login\/?$/i,
    /^\/signup\/?$/i,
    /^\/register\/?$/i,
  ],
}

export function isGenericAccountRegistrationUrl(value: string | null): boolean {
  if (!value) return false
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password) return true
    const hostname = url.hostname.toLowerCase()
    const pathname = decodeURIComponent(url.pathname).replace(/\/+/g, '/')
    for (const [domain, patterns] of Object.entries(genericAccountRegistrationRoutes)) {
      if (hostname === domain || hostname.endsWith('.' + domain)) {
        return patterns.some((pattern) => pattern.test(pathname))
      }
    }
    return false
  } catch {
    return true
  }
}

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
  eventPageUrls: Array<string | null> = [],
): boolean {
  return sameHttpsPageUrl(registrationUrl, fetchedPageUrl) &&
    !sameHttpsPageUrl(fetchedPageUrl, discoverySourceUrl) &&
    !eventPageUrls.some((eventPageUrl) => sameHttpsPageUrl(fetchedPageUrl, eventPageUrl))
}

export function resolveRegistrationUrlVerifiedAt(input: {
  currentRegistrationUrl: string | null
  finalRegistrationUrl: string | null
  currentVerifiedAt: string | null
  fetchedRegistrationPageUrl: string | null
  discoverySourceUrl: string | null
  eventPageUrls?: Array<string | null>
  now: string
}): string | null {
  const registrationUrlChanged = !sameHttpsPageUrl(
    input.currentRegistrationUrl,
    input.finalRegistrationUrl,
  )
  if (
    input.finalRegistrationUrl &&
    input.eventPageUrls?.some((eventPageUrl) => sameHttpsPageUrl(input.finalRegistrationUrl, eventPageUrl))
  ) {
    return null
  }

  if (
    input.fetchedRegistrationPageUrl &&
    registrationUrlMatchesFetchedPage(
      input.finalRegistrationUrl,
      input.fetchedRegistrationPageUrl,
      input.discoverySourceUrl,
      input.eventPageUrls,
    )
  ) {
    return registrationUrlChanged || !input.currentVerifiedAt
      ? input.now
      : input.currentVerifiedAt
  }

  return registrationUrlChanged ? null : input.currentVerifiedAt
}
