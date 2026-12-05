const STORAGE_KEY = 'code-nexus:compare:v1'
const MAX_COMPARE_ITEMS = 3

export function getCompareSelection(): string[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((value): value is string => typeof value === 'string' && value.trim().length > 0))]
      .slice(0, MAX_COMPARE_ITEMS)
  } catch {
    return []
  }
}

function writeCompareSelection(ids: string[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids.slice(0, MAX_COMPARE_ITEMS)))
  } catch {
    // Comparison remains a convenience; storage failures must not break discovery.
  }
}

export function toggleCompareSelection(id: string): { ids: string[]; added: boolean; limitReached: boolean } {
  const current = getCompareSelection()
  if (current.includes(id)) {
    const ids = current.filter((item) => item !== id)
    writeCompareSelection(ids)
    return { ids, added: false, limitReached: false }
  }
  if (current.length >= MAX_COMPARE_ITEMS) {
    return { ids: current, added: false, limitReached: true }
  }
  const ids = [...current, id]
  writeCompareSelection(ids)
  return { ids, added: true, limitReached: false }
}

export function removeCompareSelection(id: string): string[] {
  const ids = getCompareSelection().filter((item) => item !== id)
  writeCompareSelection(ids)
  return ids
}

export function clearCompareSelection(): void {
  writeCompareSelection([])
}
