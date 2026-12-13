const BOILERPLATE_MARKERS = [
  /via\s+(?:unstop|devpost|hack2skill|brabble)/i,
  /register before the deadline/i,
  /free to browse/i,
  /no account(?: required)?/i,
  /put it in your calendar/i,
  /cookie(?:s| policy)?/i,
  /privacy policy/i,
  /terms (?:of|and) service/i,
]

const STRUCTURAL_BOILERPLATE_MARKERS = [
  /take the date with you/i,
  /save a story, square or wide image/i,
  /this listing is read live from/i,
  /registration is handled there, not here/i,
  /dates move without warning/i,
  /only facts from the live listing/i,
]

export type ExtractedPrize = {
  description: string
  amount: number | null
  currency: 'INR' | 'USD' | 'EUR' | 'GBP' | null
}

export function isBoilerplateDescription(value: string | null | undefined): boolean {
  if (!value) return true
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length < 45) return true
  if (STRUCTURAL_BOILERPLATE_MARKERS.some((pattern) => pattern.test(text))) return true
  const markerCount = BOILERPLATE_MARKERS.filter((pattern) => pattern.test(text)).length
  return markerCount >= 2 || /^(?:register now|sign up|learn more|read more|click here)\.?$/i.test(text)
}

export function extractEventDescription(html: string, allowBodyText = true): string | null {
  if (!allowBodyText) return null
  const cleanedHtml = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|button|template)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')

  const focusedSections: string[] = []
  for (const tag of ['main', 'article']) {
    const pattern = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '>', 'gi')
    for (const match of cleanedHtml.matchAll(pattern)) {
      if (match[1]) focusedSections.push(match[1])
    }
  }

  const semanticBlocks = cleanedHtml.match(
    /<(?:section|div)\b(?=[^>]*(?:class|id|itemprop)\s*=\s*["'][^"']*(?:description|overview|about|event-content|event-details|hackathon-details)[^"']*["'])[^>]*>[\s\S]{0,16000}/gi,
  ) ?? []
  focusedSections.push(...semanticBlocks)

  const sources = focusedSections.length > 0 ? focusedSections : [cleanedHtml]
  const paragraphs: string[] = []
  for (const source of sources) {
    const matches = source.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)
    for (const match of matches) {
      const text = cleanHtmlText(match[1] ?? '')
      if (isUsefulParagraph(text) && !paragraphs.includes(text)) paragraphs.push(text)
      if (paragraphs.length >= 8) break
    }
    if (paragraphs.length >= 8) break
  }

  if (paragraphs.length === 0) {
    for (const source of focusedSections) {
      const text = cleanHtmlText(source)
      if (text.length >= 100 && text.length <= 2_500 && !isBoilerplateDescription(text)) {
        paragraphs.push(text)
        break
      }
    }
  }

  if (paragraphs.length === 0) return null
  const selected: string[] = []
  let totalLength = 0
  for (const paragraph of paragraphs) {
    if (totalLength + paragraph.length > 2_400) continue
    selected.push(paragraph)
    totalLength += paragraph.length
    if (selected.length >= 3) break
  }
  const description = selected.join('\n\n').trim()
  return description.length >= 45 && !isBoilerplateDescription(description) ? description : null
}

function isUsefulParagraph(value: string): boolean {
  return value.length >= 65 &&
    value.length <= 1_800 &&
    !isBoilerplateDescription(value) &&
    !/^(?:home|about us|contact|sponsors?|organizers?|judges?|faq|login|sign in|register|apply now)\b/i.test(value)
}

function cleanHtmlText(value: string): string {
  return decodeEntities(
    value
      .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|button)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?\s*>/gi, ' ')
      .replace(/<[^>]*>/g, ' '),
  ).replace(/\s+/g, ' ').trim()
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    '&amp;': '&', '&quot;': '"', '&#39;': "'", '&apos;': "'", '&lt;': '<', '&gt;': '>',
    '&nbsp;': ' ', '&ndash;': '–', '&mdash;': '—', '&rsquo;': '’', '&lsquo;': '‘',
    '&rdquo;': '”', '&ldquo;': '“', '&euro;': '€', '&pound;': '£',
  }
  return value.replace(/&(?:amp|quot|#39|apos|lt|gt|nbsp|ndash|mdash|rsquo|lsquo|rdquo|ldquo|euro|pound);|&#\d+;|&#x[0-9a-f]+;/gi, (entity) => {
    const key = entity.toLowerCase()
    if (named[key]) return named[key]
    if (key.startsWith('&#x')) return String.fromCodePoint(Number.parseInt(key.slice(3, -1), 16))
    if (key.startsWith('&#')) return String.fromCodePoint(Number.parseInt(key.slice(2, -1), 10))
    return entity
  })
}

export function unstopEventPageUrl(value: string): string | null {
  try {
    const url = new URL(value)
    if (
      url.protocol !== 'https:' ||
      url.hostname.toLowerCase() !== 'unstop.com' ||
      !/^\/hackathons\/[^/]+\/?$/i.test(url.pathname)
    ) return null
    url.hostname = 'api.unstop.com'
    return url.toString()
  } catch {
    return null
  }
}


function extractUnstopEventId(value: string | null): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    if (
      url.protocol !== 'https:' ||
      !['unstop.com', 'www.unstop.com', 'api.unstop.com'].includes(url.hostname.toLowerCase())
    ) return null
    const match = url.pathname.match(/(?:^|[-/])(\d{5,})(?:\/register)?\/?$/i)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

/**
 * A title can be abbreviated on Unstop's page chrome. Accept that page only
 * when its stable numeric event ID agrees with the same event's stored
 * organiser/registration URL or Brabble source record ID.
 */
export function unstopEventIdentityMatches(
  candidateUrl: string,
  sourceRecordId: string | null,
  ...knownEventUrls: Array<string | null>
): boolean {
  const candidateId = extractUnstopEventId(candidateUrl)
  if (!candidateId) return false

  const sourceIdMatch = sourceRecordId?.match(/^unstop[-_](\d{5,})$/i)
  const knownIds = new Set(
    knownEventUrls
      .map(extractUnstopEventId)
      .filter((value): value is string => Boolean(value)),
  )
  if (sourceIdMatch?.[1]) knownIds.add(sourceIdMatch[1])
  return knownIds.has(candidateId)
}

export function normalizeEventTitle(value: string): string {
  return value
    .replace(/\s*(?:[-–—|·]\s*)(?:closes?|deadline|registration\s+(?:closes?|ends?)|apply\s+by|register\s+by)\b[\s\S]*$/i, '')
    .replace(/\s*\|\s*(?:unstop|devpost|hack2skill|hackalendar)\s*$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function titlesMatch(a: string, b: string): boolean {
  const left = normalizeEventTitle(a)
  const right = normalizeEventTitle(b)
  if (!left || !right) return false
  if (left === right || left.includes(right) || right.includes(left)) return true
  const leftTokens = new Set(left.split(' '))
  const rightTokens = new Set(right.split(' '))
  const overlap = [...leftTokens].filter((token) => rightTokens.has(token)).length
  return overlap / Math.max(leftTokens.size, rightTokens.size) >= 0.7
}

/**
 * Finds likely event-specific pages from an organiser homepage.
 * Results stay on the exact HTTPS organiser host; callers must also match the event title.
 */
type ExtractedLink = { href: string; text: string; context: string }

function extractLinks(html: string, pageUrl: string): ExtractedLink[] {
  const links: ExtractedLink[] = []
  const pattern = /<a\\b[^>]*>[\\s\\S]*?<\\/a>/gi
  let match: RegExpExecArray | null

  while ((match = pattern.exec(html)) !== null && links.length < 500) {
    const tag = match[0]
    const openingTag = tag.slice(0, tag.indexOf('>') + 1)
    const hrefMatch = openingTag.match(/(?:^|\\s)href\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))/i)
    const rawHref = hrefMatch ? decodeEntities(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '') : ''
    if (!rawHref) continue

    try {
      const base = new URL(pageUrl)
      const url = new URL(rawHref, base)
      if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) continue
      if ([...url.searchParams.keys()].some((key) =>
        /(?:api[_-]?key|access[_-]?token|auth(?:orization)?(?:[_-]?token)?|client[_-]?secret|oauth[_-]?token|password|secret|signature|token)/i.test(key),
      )) continue
      url.hash = ''
      const text = cleanHtmlText(tag.replace(/<[^>]*>/g, ''))
      const context = cleanHtmlText(html.slice(Math.max(0, match.index - 120), match.index))
      links.push({ href: url.toString(), text, context })
    } catch {
      // Ignore malformed or unsafe links; caller applies the organiser host check.
    }
  }
  return links
}

export function discoverOrganizerEventLinks(
  html: string,
  organizerUrl: string,
  eventTitle: string,
  limit = 4,
): string[] {
  let base: URL
  try { base = new URL(organizerUrl) } catch { return [] }
  if (base.protocol !== 'https:' || !eventTitle.trim()) return []

  const seen = new Set<string>()
  const matches: Array<{ href: string; score: number }> = []
  for (const link of extractLinks(html, base.toString())) {
    let candidate: URL
    try { candidate = new URL(link.href) } catch { continue }
    if (candidate.protocol !== 'https:' || candidate.hostname.toLowerCase() !== base.hostname.toLowerCase()) continue
    if (!candidate.pathname || candidate.pathname === '/') continue

    const pathText = candidate.pathname.replaceAll('-', ' ').replaceAll('_', ' ').replaceAll('/', ' ')
    const linkMatch = Boolean(link.text && titlesMatch(eventTitle, link.text))
    const pathMatch = titlesMatch(eventTitle, pathText)
    if (!linkMatch && !pathMatch) continue

    candidate.hash = ''
    const href = candidate.toString()
    if (seen.has(href)) continue
    seen.add(href)
    matches.push({
      href,
      score: (linkMatch ? 2 : 0) + (pathMatch ? 2 : 0) + (/event|hackathon|competition|challenge/i.test(candidate.pathname) ? 1 : 0),
    })
  }
  return matches
    .sort((a, b) => b.score - a.score || a.href.localeCompare(b.href))
    .slice(0, Math.max(1, Math.min(8, Math.trunc(limit))))
    .map((item) => item.href)
}

export function extractPrizeFromText(text: string): ExtractedPrize | null {
  const amountToken = '(?:(?:₹|INR\\s*|USD\\s*|US\\$|\\$|EUR\\s*|€|GBP\\s*|£)\\s*)?\\d[\\d,]*(?:\\.\\d{1,2})?\\s*(?:k|m|b|lakh|lakhs|lac|lacs|crore|cr)?\\s*(?:(?:INR|USD|EUR|GBP))?'
  const patterns = [
    new RegExp('(' + amountToken + ')\\s*(?:in\\s+(?:cash\\s+)?prizes?|prize\\s+pool|cash\\s+prizes?|total\\s+prizes?)', 'i'),
    new RegExp('(?:prize(?:\\s+pool)?|grand\\s+prize|first\\s+place|1st\\s+place)\\s*[:-]?\\s*(' + amountToken + ')', 'i'),
  ]
  const match = patterns.map((pattern) => text.match(pattern)).find(Boolean)
  if (!match?.[1]) return null
  const description = match[1].replace(/\s+/g, ' ').trim()
  const numeric = description.match(/(\d[\d,]*(?:\.\d{1,2})?)\s*(k|m|b|lakh|lakhs|lac|lacs|crore|cr)?/i)
  if (!numeric) return { description, amount: null, currency: detectCurrency(description) }
  const base = Number(numeric[1].replace(/,/g, ''))
  const multiplierLabel = (numeric[2] ?? '').toLowerCase()
  const multiplier =
    multiplierLabel === 'k' ? 1_000 :
    multiplierLabel === 'm' ? 1_000_000 :
    multiplierLabel === 'b' ? 1_000_000_000 :
    ['lakh', 'lakhs', 'lac', 'lacs'].includes(multiplierLabel) ? 100_000 :
    ['crore', 'cr'].includes(multiplierLabel) ? 10_000_000 : 1
  const amount = base * multiplier
  return {
    description,
    amount: Number.isFinite(amount) && amount >= 0 && amount <= 9_999_999_999.99
      ? Math.round(amount * 100) / 100
      : null,
    currency: detectCurrency(description),
  }
}

function detectCurrency(value: string): ExtractedPrize['currency'] {
  if (value.includes('₹') || /\bINR\b/i.test(value)) return 'INR'
  if (value.includes('€') || /\bEUR\b/i.test(value)) return 'EUR'
  if (value.includes('£') || /\bGBP\b/i.test(value)) return 'GBP'
  if (value.includes('$') || /\b(?:USD|US\$)\b/i.test(value)) return 'USD'
  return null
}
