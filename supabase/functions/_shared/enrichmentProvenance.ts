export function isManualFieldOverride(fieldSources: unknown, field: string): boolean {
  if (!isRecord(fieldSources)) return false
  const evidence = fieldSources[field]
  if (!isRecord(evidence) || typeof evidence.method !== 'string') return false
  return evidence.method.startsWith('manual_')
}

export function mergeFieldSourcesPreservingManual(
  existing: unknown,
  incoming: Record<string, unknown>,
): Record<string, unknown> {
  const previous = isRecord(existing) ? existing : {}
  const merged: Record<string, unknown> = { ...previous, ...incoming }

  for (const [field, evidence] of Object.entries(previous)) {
    if (isManualFieldOverride(previous, field)) {
      merged[field] = evidence
    }
  }

  return merged
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function removeManuallySourcedPatchFields(
  patch: Record<string, unknown>,
  fieldSources: unknown,
): void {
  for (const field of Object.keys(patch)) {
    if (isManualFieldOverride(fieldSources, field)) delete patch[field]
  }
  if (isManualFieldOverride(fieldSources, 'description')) delete patch.description_source
  if (isManualFieldOverride(fieldSources, 'registration_url')) {
    delete patch.registration_url_verified_at
  }
}
