export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
export type TaskSort = 'due' | 'priority' | 'newest'

export type TaskFilterOptions = {
  query: string
  priority: 'all' | TaskPriority
  assigneeId: 'all' | 'unassigned' | string
  onlyMine: boolean
  sortBy: TaskSort
}

export type FilterableTask = {
  title: string
  description: string | null
  status: string
  priority: string
  owner_user_id: string | null
  due_at: string | null
  created_at: string
}

const priorityRank: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
}

function timestamp(value: string | null): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function filterProjectTasks<T extends FilterableTask>(
  tasks: T[],
  options: TaskFilterOptions,
  currentUserId: string,
): T[] {
  const query = options.query.trim().toLocaleLowerCase()

  return tasks
    .filter(task => {
      const matchesQuery = !query || [task.title, task.description ?? '']
        .some(value => value.toLocaleLowerCase().includes(query))
      const matchesPriority = options.priority === 'all' || task.priority === options.priority
      const matchesAssignee = options.assigneeId === 'all'
        || (options.assigneeId === 'unassigned' ? !task.owner_user_id : task.owner_user_id === options.assigneeId)
      const matchesMine = !options.onlyMine || task.owner_user_id === currentUserId
      return matchesQuery && matchesPriority && matchesAssignee && matchesMine
    })
    .sort((left, right) => {
      if (options.sortBy === 'priority') {
        const leftRank = priorityRank[left.priority as TaskPriority] ?? 99
        const rightRank = priorityRank[right.priority as TaskPriority] ?? 99
        if (leftRank !== rightRank) return leftRank - rightRank
      }

      if (options.sortBy === 'due') {
        const leftDue = timestamp(left.due_at)
        const rightDue = timestamp(right.due_at)
        if (leftDue === null && rightDue !== null) return 1
        if (leftDue !== null && rightDue === null) return -1
        if (leftDue !== null && rightDue !== null && leftDue !== rightDue) return leftDue - rightDue
      }

      const leftCreated = timestamp(left.created_at) ?? 0
      const rightCreated = timestamp(right.created_at) ?? 0
      return options.sortBy === 'newest' ? rightCreated - leftCreated : leftCreated - rightCreated
    })
}
