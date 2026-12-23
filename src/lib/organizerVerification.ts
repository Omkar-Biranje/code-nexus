export function normalizeOrganizerEvidenceUrl(value: string): string | null {
  const candidate = value.trim()
  if (!candidate || candidate.length > 2048) return null

  try {
    const url = new URL(candidate)
    if (url.protocol !== 'https:' || !url.hostname || url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}

export function canResubmitOrganizerApplication(status: string | null | undefined): boolean {
  return status === 'rejected'
}
