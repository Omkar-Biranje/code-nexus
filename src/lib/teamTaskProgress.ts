export type TeamTaskProgress = {
  total: number
  completed: number
  percent: number
}

export function getTeamTaskProgress(tasks: ReadonlyArray<{ status: string }>): TeamTaskProgress {
  const total = tasks.length
  const completed = tasks.filter(task => task.status === 'done').length

  return {
    total,
    completed,
    percent: total === 0 ? 0 : Math.round((completed / total) * 100),
  }
}
