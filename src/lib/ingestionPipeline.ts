import {
  deduplicateEvent,
  normalizeEvent,
  scoreConfidence,
  toHackathonInsert,
  toHackathonUpdate,
  validateNormalizedEvent,
  type ExistingHackathonIdentity,
  type NormalizedHackathon,
  type PipelineOutcome,
  type RawDiscoveredEvent,
  type SourceAdapter,
} from './ingestion.ts'
import { normalizeOrganizerName } from './hackathonValidation.ts'

export function shouldDemoteForPlaceholderOrganizer(
  existing: ExistingHackathonIdentity | undefined,
): boolean {
  return Boolean(
    existing &&
    existing.publication_status === 'published' &&
    existing.verification_status !== 'verified' &&
    existing.organizer_name?.trim() &&
    normalizeOrganizerName(existing.organizer_name) === null
  )
}

export interface PipelineDependencies {
  listExistingHackathons: () => Promise<ExistingHackathonIdentity[]>
  persistRecord?: (input: PersistIngestionRecordInput) => Promise<PersistIngestionRecordResult>
  upsertDiscoveredEvent: (input: {
    sourceId: string
    raw: RawDiscoveredEvent
    normalized: NormalizedHackathon | null
    status: 'discovered' | 'matched' | 'rejected' | 'imported' | 'error' | 'review'
    confidenceScore: number
    linkedHackathonId: string | null
  }) => Promise<{ id: string }>
  createHackathon: (payload: Record<string, unknown>) => Promise<{ id: string }>
  updateHackathon: (id: string, payload: Record<string, unknown>) => Promise<void>
  logVerification: (input: {
    hackathonId: string
    previousVerificationStatus: string | null
    newVerificationStatus: string | null
    previousPublicationStatus: string | null
    newPublicationStatus: string | null
    notes: string
  }) => Promise<void>
  recordSourceHistory: (input: {
    hackathonId: string
    sourceId: string
    discoveredEventId: string
    sourceName: string | null
    sourceUrl: string | null
    sourceRecordId: string | null
    confidenceScore: number | null
    notes: string
  }) => Promise<void>
}

export interface PersistIngestionRecordInput {
  sourceId: string
  raw: RawDiscoveredEvent
  normalized: NormalizedHackathon | null
  status: 'discovered' | 'matched' | 'rejected' | 'imported' | 'error' | 'review'
  confidenceScore: number
  linkedHackathonId: string | null
  hackathonAction?:
    | { type: 'create'; payload: Record<string, unknown> }
    | { type: 'update'; hackathonId: string; payload: Record<string, unknown> }
  verificationNotes?: string
  historyNotes?: string
}

export interface PersistIngestionRecordResult {
  discoveredEventId: string
  hackathonId: string | null
}

export interface RunSourceInput {
  sourceId: string
  adapter: SourceAdapter
  deps: PipelineDependencies
  signal?: AbortSignal
}

export interface RunSourceResult {
  sourceName: string
  sourceHealth: 'healthy' | 'degraded' | 'failed'
  discovered: number
  created: number
  updated: number
  published: number
  duplicate: number
  skipped: number
  review: number
  failed: number
  errors: string[]
  outcomes: PipelineOutcome[]
}

export async function runSourceIngestion(input: RunSourceInput): Promise<RunSourceResult> {
  const { adapter, deps, sourceId, signal } = input
  const discovery = await adapter.discover(signal)
  const outcomes: PipelineOutcome[] = []
  let created = 0
  let updated = 0
  let published = 0
  let duplicate = 0
  let skipped = 0
  let review = 0
  let failed = Math.max(discovery.errors.length, discovery.sourceHealth === 'healthy' ? 0 : 1)
  const errors = [...discovery.errors]
  let existingHackathons: ExistingHackathonIdentity[] = []
  if (discovery.events.length > 0) {
    try {
      existingHackathons = await deps.listExistingHackathons()
    } catch {
      const outcomes: PipelineOutcome[] = []
      for (const raw of discovery.events) {
        let normalized: NormalizedHackathon | null = null
        try {
          normalized = normalizeEvent(adapter.normalize(raw))
        } catch {
          errors.push('Record normalization failed.')
        }
        try {
          await persistDiscovery(deps, {
            sourceId,
            raw,
            normalized,
            status: 'error',
            confidenceScore: 0,
            linkedHackathonId: null,
          })
        } catch {
          errors.push('Failed to persist a record processing error.')
        }
        outcomes.push({
          status: 'error',
          confidenceScore: 0,
          issues: [{ field: 'pipeline', message: 'Existing-record lookup failed.', severity: 'error' }],
          reason: 'Existing records could not be checked; ingestion stopped.',
        })
      }
      errors.unshift('Existing-record lookup failed.')
      return {
        sourceName: adapter.name,
        sourceHealth: 'failed',
        discovered: discovery.events.length,
        created: 0,
        updated: 0,
        published: 0,
        duplicate: 0,
        skipped: 0,
        review: 0,
        failed: Math.max(discovery.events.length, 1),
        errors,
        outcomes,
      }
    }
  }

  for (const raw of discovery.events) {
    if (signal?.aborted) {
      failed += 1
      errors.push('Ingestion run was cancelled or its lease was lost.')
      outcomes.push({
        status: 'error',
        confidenceScore: 0,
        issues: [{ field: 'pipeline', message: 'Ingestion run stopped before record processing.', severity: 'error' }],
        reason: 'Record was not processed because the ingestion run stopped.',
      })
      continue
    }

    let persistedChange: { kind: 'created' | 'updated'; hackathonId: string } | null = null
    let normalizedForError: NormalizedHackathon | null = null
    let confidenceForError = 0
    try {
      const normalized = normalizeEvent(adapter.normalize(raw))
      normalizedForError = normalized
      const validation = validateNormalizedEvent(normalized)
      const confidence = scoreConfidence(normalized, validation.issues, adapter.trustLevel)
      confidenceForError = confidence.score
      normalized.confidenceScore = confidence.score

      const dedup = deduplicateEvent(normalized, existingHackathons)

      if (!validation.valid) {
        await persistDiscovery(deps, {
          sourceId,
          raw,
          normalized,
          status: 'review',
          confidenceScore: confidence.score,
          linkedHackathonId: dedup.matchedHackathonId,
        })
        review += 1
        outcomes.push({
          status: 'review',
          confidenceScore: confidence.score,
          issues: validation.issues,
          reason: 'Validation failed; record requires admin review.',
        })
        continue
      }

      if (dedup.action === 'skip') {
        await persistDiscovery(deps, {
          sourceId,
          raw,
          normalized,
          status: 'matched',
          confidenceScore: confidence.score,
          linkedHackathonId: dedup.matchedHackathonId,
        })
        duplicate += 1
        skipped += 1
        outcomes.push({ status: 'skipped', confidenceScore: confidence.score, issues: validation.issues, reason: dedup.reason })
        continue
      }

      if (dedup.action === 'review' || confidence.requiresReview) {
        const matchedExisting = dedup.matchedHackathonId
          ? existingHackathons.find((hackathon) => hackathon.id === dedup.matchedHackathonId)
          : undefined
        const shouldDemote = shouldDemoteForPlaceholderOrganizer(matchedExisting)
        const demotionPayload = shouldDemote
          ? {
              organizer_name: null,
              confidence_score: confidence.score,
              publication_status: 'draft',
              last_checked_at: new Date().toISOString(),
              last_updated_at: new Date().toISOString(),
            }
          : undefined
        const historyNotes = shouldDemote
          ? 'Demoted from public listing: placeholder organizer; queued for review.'
          : dedup.matchedHackathonId ? `Queued for review: ${dedup.reason}` : undefined

        // This is intentionally a narrow REST patch, not persist_ingestion_record's
        // full-row update action: the moderation payload must not null unrelated fields.
        if (shouldDemote && dedup.matchedHackathonId && demotionPayload) {
          await deps.updateHackathon(dedup.matchedHackathonId, demotionPayload)
          if (matchedExisting) {
            matchedExisting.organizer_name = null
            matchedExisting.publication_status = 'draft'
          }
        }

        let discoveredEventId: string
        if (deps.persistRecord) {
          const persisted = await deps.persistRecord({
            sourceId,
            raw,
            normalized,
            status: 'review',
            confidenceScore: confidence.score,
            linkedHackathonId: dedup.matchedHackathonId,
            historyNotes,
          })
          discoveredEventId = persisted.discoveredEventId
        } else {
          const discovered = await deps.upsertDiscoveredEvent({
            sourceId,
            raw,
            normalized,
            status: 'review',
            confidenceScore: confidence.score,
            linkedHackathonId: dedup.matchedHackathonId,
          })
          discoveredEventId = discovered.id
        }
        if (dedup.matchedHackathonId && !deps.persistRecord) {
          await deps.recordSourceHistory({
            hackathonId: dedup.matchedHackathonId,
            sourceId,
            discoveredEventId,
            sourceName: normalized.sourceName,
            sourceUrl: normalized.sourceUrl,
            sourceRecordId: normalized.sourceRecordId,
            confidenceScore: confidence.score,
            notes: historyNotes ?? `Queued for review: ${dedup.reason}`,
          })
        }
        review += 1
        outcomes.push({
          status: 'review',
          hackathonId: dedup.matchedHackathonId ?? undefined,
          confidenceScore: confidence.score,
          issues: validation.issues,
          reason: shouldDemote
            ? 'Published record demoted to draft because its organizer was a source placeholder; queued for review.'
            : confidence.requiresReview ? `Review required: ${confidence.reasons.join(', ')}` : dedup.reason,
        })
        continue
      }

      if (dedup.action === 'update' && dedup.matchedHackathonId) {
        duplicate += 1
        const matched = existingHackathons.find((hackathon) => hackathon.id === dedup.matchedHackathonId)
        const payload = toHackathonUpdate(normalized, confidence)
        if (matched?.registration_url_verified_at && matched.registration_url) {
          payload.registration_url = matched.registration_url
          if (matched.registration_host_type) payload.registration_host_type = matched.registration_host_type
          else delete payload.registration_host_type
          if (matched.registration_host_name) payload.registration_host_name = matched.registration_host_name
          else delete payload.registration_host_name
        }
        // Slugs are stable identifiers. In particular, preserve a source-specific
        // slug assigned when this external event collided with another event's title slug.
        if (matched?.slug) payload.slug = matched.slug
        const persistence = deps.persistRecord
          ? await deps.persistRecord({
              sourceId,
              raw,
              normalized,
              status: 'imported',
              confidenceScore: confidence.score,
              linkedHackathonId: dedup.matchedHackathonId,
              hackathonAction: {
                type: 'update',
                hackathonId: dedup.matchedHackathonId,
                payload,
              },
              historyNotes: 'Automated update.',
            })
          : null
        if (!persistence) await deps.updateHackathon(dedup.matchedHackathonId, payload)
        persistedChange = { kind: 'updated', hackathonId: dedup.matchedHackathonId }
        updated += 1
        if (matched?.publication_status === 'published') {
          published += 1
        }
        if (!persistence) {
          const discovered = await deps.upsertDiscoveredEvent({
            sourceId,
            raw,
            normalized,
            status: 'imported',
            confidenceScore: confidence.score,
            linkedHackathonId: dedup.matchedHackathonId,
          })
          await deps.recordSourceHistory({
            hackathonId: dedup.matchedHackathonId,
            sourceId,
            discoveredEventId: discovered.id,
            sourceName: normalized.sourceName,
            sourceUrl: normalized.sourceUrl,
            sourceRecordId: normalized.sourceRecordId,
            confidenceScore: confidence.score,
            notes: 'Automated update.',
          })
        }
        outcomes.push({
          status: 'updated',
          hackathonId: dedup.matchedHackathonId,
          confidenceScore: confidence.score,
          issues: validation.issues,
          reason: dedup.reason,
          publicationStatus: matched?.publication_status ?? null,
        })
        if (matched) {
          Object.assign(matched, {
            title: normalized.title,
            organizer_name: normalized.organizerName,
            official_url: normalized.officialUrl,
            source_name: normalized.sourceName,
            source_record_id: normalized.sourceRecordId,
          })
        }
      } else {
        const eventForInsert = withCollisionSafeSlug(normalized, existingHackathons)
        const payload = toHackathonInsert(eventForInsert, confidence)
        const verificationNotes = `Automated ingestion create from ${adapter.name}. ${confidence.reasons.join('; ')}`
        const persistence = deps.persistRecord
          ? await deps.persistRecord({
              sourceId,
              raw,
              normalized,
              status: 'imported',
              confidenceScore: confidence.score,
              linkedHackathonId: null,
              hackathonAction: { type: 'create', payload },
              verificationNotes,
              historyNotes: 'Automated create.',
            })
          : null
        const createdHackathon = persistence?.hackathonId
          ? { id: persistence.hackathonId }
          : persistence
            ? null
            : await deps.createHackathon(payload)
        if (!createdHackathon) throw new Error('atomic_create_missing_hackathon_id')
        persistedChange = { kind: 'created', hackathonId: createdHackathon.id }
        created += 1
        const publicationStatus = payload.publication_status === 'published' ? 'published' : 'draft'
        if (publicationStatus === 'published') published += 1
        existingHackathons.push({
          id: createdHackathon.id,
          title: eventForInsert.title,
          slug: eventForInsert.slug,
          event_origin: 'external',
          organizer_name: eventForInsert.organizerName,
          official_url: normalized.officialUrl,
          source_name: eventForInsert.sourceName,
          source_record_id: eventForInsert.sourceRecordId,
          publication_status: publicationStatus,
        })
        if (!persistence) {
          const discovered = await deps.upsertDiscoveredEvent({
            sourceId,
            raw,
            normalized,
            status: 'imported',
            confidenceScore: confidence.score,
            linkedHackathonId: createdHackathon.id,
          })
          await deps.logVerification({
            hackathonId: createdHackathon.id,
            previousVerificationStatus: null,
            newVerificationStatus: String(payload.verification_status ?? 'pending'),
            previousPublicationStatus: null,
            newPublicationStatus: String(payload.publication_status ?? 'draft'),
            notes: verificationNotes,
          })
          await deps.recordSourceHistory({
            hackathonId: createdHackathon.id,
            sourceId,
            discoveredEventId: discovered.id,
            sourceName: normalized.sourceName,
            sourceUrl: normalized.sourceUrl,
            sourceRecordId: normalized.sourceRecordId,
            confidenceScore: confidence.score,
            notes: 'Automated create.',
          })
        }
        outcomes.push({
          status: 'created',
          hackathonId: createdHackathon.id,
          confidenceScore: confidence.score,
          issues: validation.issues,
          reason: 'Created from validated ingestion.',
          publicationStatus,
        })
      }
    } catch (error) {
      failed += 1
      const safeError = safeRecordProcessingError(error)
      errors.push(safeError)
      outcomes.push({
        status: 'error',
        confidenceScore: 0,
        issues: [{ field: 'pipeline', message: safeError, severity: 'error' }],
        reason: 'Pipeline processing failed; record requires review.',
      })
      try {
        await persistDiscovery(deps, {
          sourceId,
          raw,
          normalized: normalizedForError,
          status: 'error',
          confidenceScore: confidenceForError,
          linkedHackathonId: persistedChange?.hackathonId ?? null,
        })
      } catch {
        errors.push('Failed to persist a record processing error.')
      }
    }
  }

  const sourceHealth =
    failed === 0 && discovery.sourceHealth === 'healthy'
      ? 'healthy'
      : discovery.events.length > 0 && (created + updated + skipped + review > 0)
        ? 'degraded'
        : 'failed'

  return {
    sourceName: adapter.name,
    sourceHealth,
    discovered: discovery.events.length,
    created,
    updated,
    published,
    duplicate,
    skipped,
    review,
    failed,
    errors,
    outcomes,
  }
}

function withCollisionSafeSlug(
  event: NormalizedHackathon,
  existing: ExistingHackathonIdentity[],
): NormalizedHackathon {
  const baseSlug = event.slug
  if (!baseSlug || !existing.some((row) => row.slug === baseSlug)) return event

  const identity = [event.sourceName, event.sourceRecordId?.trim() || event.officialUrl || event.registrationUrl]
    .filter((value): value is string => Boolean(value?.trim()))
    .join('-')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96) || 'external-event'

  let candidate = `${baseSlug}-${identity}`
  let suffix = 2
  while (existing.some((row) => row.slug === candidate)) {
    candidate = `${baseSlug}-${identity}-${suffix}`
    suffix += 1
  }

  return { ...event, slug: candidate }
}

async function persistDiscovery(
  deps: PipelineDependencies,
  input: Omit<PersistIngestionRecordInput, 'hackathonAction' | 'verificationNotes' | 'historyNotes'>,
): Promise<void> {
  if (deps.persistRecord) {
    await deps.persistRecord(input)
    return
  }
  await deps.upsertDiscoveredEvent(input)
}

function safeRecordProcessingError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) {
      return `Record processing failed (database error ${code}).`
    }
  }
  return 'Record processing failed.'
}
