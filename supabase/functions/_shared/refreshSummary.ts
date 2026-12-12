export type RefreshSourceErrorClassification = {
  status: 'already_running' | 'failed'
  reason: string
}

export function classifyRefreshSourceError(error: unknown): RefreshSourceErrorClassification {
  const rawReason = error instanceof Error ? error.message : ''
  const reason = /^[a-z0-9_]{1,80}$/i.test(rawReason) ? rawReason : 'source_run_failed'
  return reason === 'source_already_running'
    ? { status: 'already_running', reason }
    : { status: 'failed', reason }
}
