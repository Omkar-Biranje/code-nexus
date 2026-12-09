import { describe, expect, it } from 'vitest'
import { filterProjectTasks, type FilterableTask } from '../taskManager'

const tasks: Array<FilterableTask & { id: string }> = [
  { id: 'one', title: 'Build login', description: 'Auth form', status: 'todo', priority: 'high', owner_user_id: 'student-a', due_at: '2026-12-12T09:00:00.000Z', created_at: '2026-12-01T09:00:00.000Z' },
  { id: 'two', title: 'Review API', description: null, status: 'in_progress', priority: 'urgent', owner_user_id: 'student-b', due_at: null, created_at: '2026-12-03T09:00:00.000Z' },
  { id: 'three', title: 'Write docs', description: 'Project guide', status: 'todo', priority: 'low', owner_user_id: null, due_at: '2026-12-10T09:00:00.000Z', created_at: '2026-12-02T09:00:00.000Z' },
]

const defaults = { query: '', priority: 'all' as const, assigneeId: 'all', onlyMine: false, sortBy: 'due' as const }

describe('project task manager filters', () => {
  it('filters by title and description without mutating source tasks', () => {
    const result = filterProjectTasks(tasks, { ...defaults, query: 'AUTH' }, 'student-a')
    expect(result.map(task => task.id)).toEqual(['one'])
    expect(tasks.map(task => task.id)).toEqual(['one', 'two', 'three'])
  })

  it('filters assigned-to-me and unassigned tasks independently', () => {
    expect(filterProjectTasks(tasks, { ...defaults, onlyMine: true }, 'student-a').map(task => task.id)).toEqual(['one'])
    expect(filterProjectTasks(tasks, { ...defaults, assigneeId: 'unassigned' }, 'student-a').map(task => task.id)).toEqual(['three'])
  })

  it('filters by priority and sorts urgent tasks first', () => {
    const result = filterProjectTasks(tasks, { ...defaults, sortBy: 'priority' }, 'student-a')
    expect(result.map(task => task.id)).toEqual(['two', 'one', 'three'])
    expect(filterProjectTasks(tasks, { ...defaults, priority: 'urgent' }, 'student-a').map(task => task.id)).toEqual(['two'])
  })

  it('sorts tasks with due dates first and undated tasks last', () => {
    const result = filterProjectTasks(tasks, defaults, 'student-a')
    expect(result.map(task => task.id)).toEqual(['three', 'one', 'two'])
  })

  it('sorts newest tasks first when requested', () => {
    const result = filterProjectTasks(tasks, { ...defaults, sortBy: 'newest' }, 'student-a')
    expect(result.map(task => task.id)).toEqual(['two', 'three', 'one'])
  })
})
