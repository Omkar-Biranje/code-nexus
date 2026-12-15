import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  clearCompareSelection,
  getCompareSelection,
  removeCompareSelection,
  toggleCompareSelection,
} from '../compareSelection'

function createStorage() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  }
}

describe('compare selection', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: createStorage() })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('adds and removes selected hackathons without duplicates', () => {
    expect(toggleCompareSelection('event-1').ids).toEqual(['event-1'])
    expect(toggleCompareSelection('event-1').ids).toEqual([])
    expect(toggleCompareSelection('event-1').ids).toEqual(['event-1'])
    expect(getCompareSelection()).toEqual(['event-1'])
  })

  it('supports comparing up to four hackathons', () => {
    toggleCompareSelection('event-1')
    toggleCompareSelection('event-2')
    toggleCompareSelection('event-3')
    expect(toggleCompareSelection('event-4')).toMatchObject({ added: true, limitReached: false })
    const result = toggleCompareSelection('event-5')

    expect(result.limitReached).toBe(true)
    expect(result.ids).toEqual(['event-1', 'event-2', 'event-3', 'event-4'])
  })

  it('supports removing one item and clearing the selection', () => {
    toggleCompareSelection('event-1')
    toggleCompareSelection('event-2')
    expect(removeCompareSelection('event-1')).toEqual(['event-2'])
    clearCompareSelection()
    expect(getCompareSelection()).toEqual([])
  })

  it('recovers safely from invalid stored JSON', () => {
    window.localStorage.setItem('code-nexus:compare:v1', '{not-json')
    expect(getCompareSelection()).toEqual([])
  })
})
