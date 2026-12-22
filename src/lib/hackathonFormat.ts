import type { HackathonRecord } from '../types/hackathon'
import { isRegistrationClosedForDisplay, parseIsoDate } from './hackathonValidation'

export const NOT_SPECIFIED = 'Not specified'

export function displayText(value: string | null | undefined): string {
  if (typeof value !== 'string') {
    return NOT_SPECIFIED
  }
  const trimmed = value.trim()
  return trimmed ? trimmed : NOT_SPECIFIED
}

export function displayList(values: string[] | null | undefined): string {
  if (!values || values.length === 0) {
    return NOT_SPECIFIED
  }
  const normalized = values.map((value) => value.trim()).filter(Boolean)
  return normalized.length > 0 ? normalized.join(', ') : NOT_SPECIFIED
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseIsoDate(value)
  if (!date) {
    return NOT_SPECIFIED
  }
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

export function formatDate(value: string | null | undefined): string {
  const date = parseIsoDate(value)
  if (!date) {
    return NOT_SPECIFIED
  }
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date)
}

export function formatMode(mode: string | null | undefined): string {
  if (!mode) return NOT_SPECIFIED
  const normalized = mode.trim().toLowerCase()
  if (normalized === 'in_person') return 'In person'
  if (normalized === 'online') return 'Online'
  if (normalized === 'hybrid') return 'Hybrid'
  if (normalized === 'unknown') return NOT_SPECIFIED
  return mode
}

export function formatVerificationStatus(status: string | null | undefined): string {
  if (!status) return NOT_SPECIFIED
  const normalized = status.trim().toLowerCase()
  if (normalized === 'verified') return 'Verified'
  if (normalized === 'pending') return 'Pending verification'
  if (normalized === 'rejected') return 'Rejected'
  if (normalized === 'unverified') return 'Unverified'
  return status
}

export function getRegistrationStateLabel(
  registrationDeadline: string | null | undefined,
  now: Date = new Date(),
): string {
  const deadline = parseIsoDate(registrationDeadline)
  if (!deadline) {
    return 'Registration deadline not specified'
  }
  if (isRegistrationClosedForDisplay(registrationDeadline, now)) {
    return 'Registration closed'
  }
  return 'Registration open'
}

export function formatTeamSize(min: number | null | undefined, max: number | null | undefined): string {
  if (min == null && max == null) return NOT_SPECIFIED
  if (min != null && max != null) {
    return min === max ? `${min}` : `${min}–${max}`
  }
  if (min != null) return `${min}+`
  return `Up to ${max}`
}

export function formatPrize(record: Pick<HackathonRecord, 'prize_amount' | 'currency' | 'prize_description'>): string {
  if (record.prize_amount != null) {
    const currency = record.currency?.trim() || ''
    const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(record.prize_amount)
    const prefix = currency ? `${currency} ${amount}` : amount
    return record.prize_description?.trim() ? `${prefix} — ${record.prize_description.trim()}` : prefix
  }
  if (record.prize_description?.trim()) {
    return record.prize_description.trim()
  }
  return NOT_SPECIFIED
}

export function formatEntryFee(entryFee: number | null | undefined, currency?: string | null): string {
  if (entryFee == null) return NOT_SPECIFIED
  if (entryFee === 0) return 'Free'
  const curr = currency?.trim() || ''
  const amount = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(entryFee)
  return curr ? `${curr} ${amount}` : amount
}

export function hasMeaningfulPrize(record: Pick<HackathonRecord, 'prize_amount' | 'prize_description'>): boolean {
  return record.prize_amount != null || Boolean(record.prize_description?.trim())
}

/**
 * Only HTTPS links may be opened as external organiser/event destinations.
 * HTTP is intentionally excluded even though ingestion may retain it as
 * source data, because users should not be sent to an unencrypted form.
 */
export function isSafeExternalHttpUrl(value: string | null | undefined): value is string {
  if (!value) return false
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:'
      && Boolean(parsed.hostname)
      && !parsed.username
      && !parsed.password
  } catch {
    return false
  }
}