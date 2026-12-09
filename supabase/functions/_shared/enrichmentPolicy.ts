import { sameHttpsPageUrl } from "./registrationVerification.ts";

export interface EnrichmentRetryState {
  status: string;
  attempted_at: string | null;
  attempts?: number;
  error_code?: string | null;
}

const HOUR = 60 * 60 * 1_000;
const DAY = 24 * HOUR;

export interface RegistrationUrlState {
  registration_url?: string | null;
  registration_url_verified_at?: string | null;
  official_event_url?: string | null;
  official_url?: string | null;
  discovery_source_url?: string | null;
}

/**
 * True while the stored registration URL is missing, unverified, or merely
 * repeats a discovery/event page. This is deliberately separate from whether
 * descriptive enrichment has completed.
 */
export function hasRegistrationUrlGap(row: RegistrationUrlState): boolean {
  const registrationUrl = row.registration_url?.trim() ?? "";
  if (!registrationUrl || !row.registration_url_verified_at) return true;
  return [
    row.official_event_url,
    row.official_url,
    row.discovery_source_url,
  ].some((pageUrl) => sameHttpsPageUrl(registrationUrl, pageUrl ?? null));
}

export function shouldSkipEnrichment(
  prior: EnrichmentRetryState | undefined,
  now = Date.now(),
  registrationUrlGap = false,
): boolean {
  if (!prior?.attempted_at) return false;
  const attemptedAt = Date.parse(prior.attempted_at);
  if (!Number.isFinite(attemptedAt)) return false;

  const attempts = Number.isFinite(prior.attempts)
    ? Math.max(1, Math.trunc(prior.attempts ?? 1))
    : 1;

  // Proxy validation failures can be caused by a recently corrected deployment
  // or allowlist. Recheck those promptly instead of using the normal multi-hour
  // upstream-failure backoff.
  if (prior.error_code === "http_status:source_request_rejected") {
    return now - attemptedAt < 5 * 60 * 1_000;
  }

  // A page parse must not put a missing registration destination to sleep for
  // two weeks. Unresolved destinations retry daily; blocked/failed pages use
  // bounded exponential backoff to respect upstream rate limits.
  if (registrationUrlGap) {
    if (prior.status === "succeeded" || prior.status === "needs_review") {
      return now - attemptedAt < DAY;
    }
    const backoff = prior.status === "blocked"
      ? exponentialBackoff(HOUR * 12, 7 * DAY, attempts)
      : exponentialBackoff(HOUR * 3, 2 * DAY, attempts);
    return now - attemptedAt < backoff;
  }

  if (prior.status === "succeeded") return now - attemptedAt < 14 * DAY;
  if (prior.status === "needs_review") return now - attemptedAt < 7 * DAY;

  const backoff = prior.status === "blocked"
    ? exponentialBackoff(HOUR * 24, 7 * DAY, attempts)
    : exponentialBackoff(HOUR * 6, 3 * DAY, attempts);
  return now - attemptedAt < backoff;
}

function exponentialBackoff(base: number, maximum: number, attempts: number): number {
  return Math.min(base * 2 ** Math.min(attempts - 1, 10), maximum);
}
