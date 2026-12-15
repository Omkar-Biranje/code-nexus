import { describe, expect, it } from 'vitest'
import { getTeamTaskProgress } from '../teamTaskProgress'

describe('team task progress', () => {
  it('returns a zeroed progress bar when a team has no tasks', () => {
    expect(getTeamTaskProgress([])).toEqual({ total: 0, completed: 0, percent: 0 })
  })

  it('counts completed tasks and rounds the completion percentage', () => {
    expect(getTeamTaskProgress([
      { status: 'done' },
      { status: 'in_progress' },
      { status: 'todo' },
    ])).toEqual({ total: 3, completed: 1, percent: 33 })
  })

  it('reports full progress only when every task is complete', () => {
    expect(getTeamTaskProgress([
      { status: 'done' },
      { status: 'done' },
    ])).toEqual({ total: 2, completed: 2, percent: 100 })
  })

  it('does not treat blocked or unknown statuses as completed', () => {
    expect(getTeamTaskProgress([
      { status: 'done' },
      { status: 'blocked' },
      { status: 'unknown' },
    ])).toEqual({ total: 3, completed: 1, percent: 33 })
  })
})
