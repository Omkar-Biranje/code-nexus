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
