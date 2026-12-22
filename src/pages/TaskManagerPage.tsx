import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowRight, CalendarDays, CheckCircle2, Circle, Clock3, ListTodo, RefreshCw, Search, Users } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import type { Tables } from '../types/database'

type Task = Tables<'project_tasks'>
type Team = Pick<Tables<'team_projects'>, 'id' | 'name'>
type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done'
type Priority = 'low' | 'medium' | 'high' | 'urgent'
type TaskWithTeam = Task & { team_name: string }

const statuses: Array<{ value: TaskStatus; label: string }> = [
  { value: 'todo', label: 'To do' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'done', label: 'Done' },
]

function TaskManagerPage() {
  const supabase = getSupabaseClient()
  const [userId, setUserId] = useState('')
  const [tasks, setTasks] = useState<TaskWithTeam[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [assigneeNames, setAssigneeNames] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all')
  const [priorityFilter, setPriorityFilter] = useState<'all' | Priority>('all')
  const [teamFilter, setTeamFilter] = useState('all')
  const [assignmentFilter, setAssignmentFilter] = useState<'all' | 'mine' | 'unassigned'>('all')
  const [loading, setLoading] = useState(true)
  const [busyTaskId, setBusyTaskId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(() => new Date())

  const loadTasks = useCallback(async () => {
    if (!supabase) {
      setError('Your team tasks are temporarily unavailable. Please try again later.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError || !auth.user) {
      setError(authError?.message ?? 'Sign in to view your team tasks.')
      setTasks([])
      setTeams([])
      setLoading(false)
      return
    }

    setUserId(auth.user.id)
    const { data: memberships, error: membershipError } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('user_id', auth.user.id)
      .eq('status', 'active')

    if (membershipError) {
      setError(membershipError.message)
      setLoading(false)
      return
    }

    const teamIds = [...new Set((memberships ?? []).map(row => row.team_id))]
    if (teamIds.length === 0) {
      setTasks([])
      setTeams([])
      setAssigneeNames({})
      setLoading(false)
      return
    }

    const [taskResult, teamResult] = await Promise.all([
      supabase.from('project_tasks').select('*').in('team_id', teamIds)
        .order('due_at', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: false }),
      supabase.from('team_projects').select('id,name').in('id', teamIds),
    ])

    if (taskResult.error || teamResult.error) {
      setError(taskResult.error?.message ?? teamResult.error?.message ?? 'Unable to load team tasks.')
      setLoading(false)
      return
    }

    const availableTeams = teamResult.data ?? []
    const teamNames = new Map(availableTeams.map(team => [team.id, team.name]))
    const taskRows = (taskResult.data ?? []).map(task => ({
      ...task,
      team_name: teamNames.get(task.team_id) ?? 'Team workspace',
    }))
    const ownerIds = [...new Set(taskRows.map(task => task.owner_user_id).filter((id): id is string => Boolean(id)))]
    const { data: ownerProfiles, error: ownerError } = ownerIds.length
      ? await supabase.from('student_profiles').select('user_id,display_name').in('user_id', ownerIds)
      : { data: [], error: null }

    if (ownerError) {
      setError(ownerError.message)
      setLoading(false)
      return
    }

    setTeams(availableTeams)
    setTasks(taskRows)
    setAssigneeNames(Object.fromEntries((ownerProfiles ?? []).map(profile => [profile.user_id, profile.display_name])))
    setLoading(false)
  }, [supabase])

  // Load the signed-in user's real team tasks from Supabase.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadTasks() }, [loadTasks])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const summary = useMemo(() => {
    const nowTime = now.getTime()
    return {
      total: tasks.length,
      inProgress: tasks.filter(task => task.status === 'in_progress').length,
      blocked: tasks.filter(task => task.status === 'blocked').length,
      overdue: tasks.filter(task => task.status !== 'done' && task.due_at && new Date(task.due_at).getTime() < nowTime).length,
    }
  }, [tasks, now])

  const filteredTasks = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    return tasks.filter(task => {
      const matchesQuery = !normalizedQuery || [task.title, task.description ?? '', task.team_name]
        .some(value => value.toLocaleLowerCase().includes(normalizedQuery))
      const matchesStatus = statusFilter === 'all' || task.status === statusFilter
      const matchesPriority = priorityFilter === 'all' || task.priority === priorityFilter
      const matchesTeam = teamFilter === 'all' || task.team_id === teamFilter
      const matchesAssignment = assignmentFilter === 'all'
        || (assignmentFilter === 'mine' && task.owner_user_id === userId)
        || (assignmentFilter === 'unassigned' && !task.owner_user_id)
      return matchesQuery && matchesStatus && matchesPriority && matchesTeam && matchesAssignment
    })
  }, [tasks, query, statusFilter, priorityFilter, teamFilter, assignmentFilter, userId])

  async function updateStatus(task: TaskWithTeam, nextStatus: TaskStatus) {
    if (!supabase || busyTaskId) return
    setBusyTaskId(task.id)
    setError('')
    setNotice('')
    const { data, error: updateError } = await supabase
      .from('project_tasks')
      .update({ status: nextStatus })
      .eq('id', task.id)
      .eq('team_id', task.team_id)
      .select('id')
      .maybeSingle()

    if (updateError) {
      setError(updateError.message)
    } else if (!data) {
      setError('This task was not updated. It may have been removed or your team access may have changed.')
    } else {
      setTasks(current => current.map(item => item.id === task.id ? { ...item, status: nextStatus } : item))
      setNotice('Task status updated.')
    }
    setBusyTaskId('')
  }

  const clearFilters = () => {
    setQuery('')
    setStatusFilter('all')
    setPriorityFilter('all')
    setTeamFilter('all')
    setAssignmentFilter('all')
  }

  return (
    <section className="cnx-page-shell cnx-feature-page cnx-task-manager mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel cnx-feature-hero p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="cnx-kicker">Execution · Team workspace</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Task manager</h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-[#65738B] sm:text-base">
              Keep team commitments visible. Review ownership, priorities and deadlines across every active team you belong to, then open the workspace for discussion and editing.
            </p>
          </div>
          <button type="button" onClick={() => void loadTasks()} disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#D9DDF4] bg-white/85 px-4 py-3 text-sm font-semibold text-[#555ED3] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md disabled:opacity-50">
            <RefreshCw className={loading ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Refresh tasks
          </button>
        </div>
      </div>

      {error ? <div role="alert" className="mt-6 flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div> : null}
      {notice ? <div role="status" className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><CheckCircle2 className="mr-2 inline h-4 w-4" />{notice}</div> : null}

      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<ListTodo className="h-5 w-5" />} label="Tasks in your teams" value={summary.total} detail="Real workspace tasks" />
        <Metric icon={<Clock3 className="h-5 w-5" />} label="In progress" value={summary.inProgress} detail="Currently being worked on" />
        <Metric icon={<Circle className="h-5 w-5" />} label="Blocked" value={summary.blocked} detail="Needs attention" />
        <Metric icon={<CalendarDays className="h-5 w-5" />} label="Overdue" value={summary.overdue} detail="Past deadline and not complete" />
      </div>

      <div className="cnx-task-filters cnx-glass-card mt-7 rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
          <label className="min-w-0 flex-1">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#65738B]">Search tasks</span>
            <span className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" />
              <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search title, description or team…" className="w-full rounded-xl border border-[#D7DEEA] bg-white px-10 py-3 text-sm text-[#172033] outline-none transition focus:border-[#6672E8] focus:ring-4 focus:ring-[#6672E8]/10" />
            </span>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#65738B]">Team</span>
            <select value={teamFilter} onChange={event => setTeamFilter(event.target.value)} className="w-full rounded-xl border border-[#D7DEEA] bg-white px-3 py-3 text-sm text-[#172033]">
              <option value="all">All active teams</option>
              {teams.map(team => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#65738B]">Status</span>
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value as 'all' | TaskStatus)} className="w-full rounded-xl border border-[#D7DEEA] bg-white px-3 py-3 text-sm text-[#172033]">
              <option value="all">All statuses</option>
              {statuses.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
            </select>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#65738B]">Priority</span>
            <select value={priorityFilter} onChange={event => setPriorityFilter(event.target.value as 'all' | Priority)} className="w-full rounded-xl border border-[#D7DEEA] bg-white px-3 py-3 text-sm text-[#172033]">
              <option value="all">All priorities</option>
              {(['urgent', 'high', 'medium', 'low'] as Priority[]).map(priority => <option key={priority} value={priority}>{priority}</option>)}
            </select>
          </label>
          <label className="min-w-0 flex-1">
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#65738B]">Assignment</span>
            <select value={assignmentFilter} onChange={event => setAssignmentFilter(event.target.value as 'all' | 'mine' | 'unassigned')} className="w-full rounded-xl border border-[#D7DEEA] bg-white px-3 py-3 text-sm text-[#172033]">
              <option value="all">Everyone</option>
              <option value="mine">Assigned to me</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E7EBF5] pt-4">
          <p className="text-xs text-[#8995A9]">Showing <strong className="text-[#344158]">{filteredTasks.length}</strong> of {tasks.length} tasks</p>
          <button type="button" onClick={clearFilters} className="text-xs font-semibold text-[#555ED3] hover:text-[#343EAA]">Clear filters</button>
        </div>
      </div>

      {loading ? (
        <div className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[1, 2, 3].map(item => <div key={item} className="h-48 animate-pulse rounded-3xl bg-white/75" />)}</div>
      ) : teams.length === 0 ? (
        <div className="cnx-glass-card mt-7 rounded-3xl p-8 text-center sm:p-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDEBFF] to-[#DFF9FB] text-[#625EE0] shadow-inner"><Users className="h-7 w-7" /></div>
          <h2 className="mt-5 text-xl font-semibold text-[#172033]">Join or create a team to start managing tasks</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[#65738B]">This page shows tasks from your real active team workspaces. Create a team or accept an invitation, then tasks will appear here without sample or placeholder records.</p>
          <Link to="/teams" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#465DE5] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#5968DB]/20 transition hover:-translate-y-0.5">Find or create a team <ArrowRight className="h-4 w-4" /></Link>
        </div>
      ) : tasks.length === 0 ? (
        <div className="cnx-glass-card mt-7 rounded-3xl p-8 text-center">
          <ListTodo className="mx-auto h-8 w-8 text-[#6670D8]" />
          <h2 className="mt-3 text-lg font-semibold text-[#172033]">No tasks have been created yet</h2>
          <p className="mt-2 text-sm leading-6 text-[#65738B]">Open a workspace to assign the first deliverable, set its deadline and track progress here.</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">{teams.map(team => <Link key={team.id} to={`/workspace/${team.id}`} className="rounded-xl border border-[#D9DDF4] bg-white px-4 py-2.5 text-sm font-semibold text-[#555ED3] hover:bg-[#F6F7FF]">{team.name}</Link>)}</div>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div className="mt-7 rounded-3xl border border-dashed border-[#D7DEEA] bg-white/60 p-8 text-center">
          <Search className="mx-auto h-7 w-7 text-[#8995A9]" />
          <h2 className="mt-3 font-semibold text-[#172033]">No tasks match these filters</h2>
          <p className="mt-1 text-sm text-[#65738B]">Clear one or more filters to widen the results.</p>
          <button type="button" onClick={clearFilters} className="mt-4 text-sm font-semibold text-[#555ED3]">Reset filters</button>
        </div>
      ) : (
        <div className="mt-7 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredTasks.map(task => {
            const overdue = task.status !== 'done' && Boolean(task.due_at) && new Date(task.due_at as string).getTime() < now.getTime()
            return (
              <article key={task.id} className="cnx-task-card cnx-card-3d rounded-3xl border border-[#E0E6EF] bg-white/90 p-5 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className={priorityClass(task.priority)}>{task.priority}</span>
                  {overdue ? <span className="rounded-full bg-rose-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-rose-700">Overdue</span> : null}
                </div>
                <h2 className="mt-4 text-lg font-semibold leading-snug text-[#172033]">{task.title}</h2>
                {task.description ? <p className="mt-2 line-clamp-3 text-sm leading-6 text-[#65738B]">{task.description}</p> : null}
                <div className="mt-4 space-y-2 border-t border-[#E9EDF5] pt-4 text-xs text-[#65738B]">
                  <p><Users className="mr-1 inline h-3.5 w-3.5" />{task.team_name}</p>
                  <p>{task.owner_user_id ? `Assigned to ${assigneeNames[task.owner_user_id] ?? (task.owner_user_id === userId ? 'you' : 'a teammate')}` : 'Unassigned'}</p>
                  <p><CalendarDays className="mr-1 inline h-3.5 w-3.5" />{task.due_at ? new Date(task.due_at).toLocaleString() : 'No deadline set'}</p>
                </div>
                <div className="mt-4 flex items-center gap-2">
                  <label className="min-w-0 flex-1">
                    <span className="sr-only">Update status for {task.title}</span>
                    <select value={task.status} disabled={busyTaskId === task.id} onChange={event => void updateStatus(task, event.target.value as TaskStatus)}
                      className="w-full rounded-xl border border-[#DCE3EF] bg-[#FAFBFD] px-3 py-2.5 text-xs font-semibold text-[#344158] outline-none focus:border-[#6672E8]">
                      {statuses.map(status => <option key={status.value} value={status.value}>{status.label}</option>)}
                    </select>
                  </label>
                  <Link to={`/workspace/${task.team_id}`} className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#465DE5] px-3 py-2.5 text-xs font-semibold text-white transition hover:-translate-y-0.5">Workspace <ArrowRight className="h-3.5 w-3.5" /></Link>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

function Metric({ icon, label, value, detail }: { icon: ReactNode; label: string; value: number; detail: string }) {
  return <div className="cnx-metric-tile cnx-card-3d p-5"><div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">{label}</span><span className="text-[#6670D8]">{icon}</span></div><p className="mt-3 text-3xl font-semibold tabular-nums text-[#172033]">{value}</p><p className="mt-1 text-xs text-[#8995A9]">{detail}</p></div>
}

function priorityClass(priority: string) {
  return `inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${priority === 'urgent' ? 'bg-rose-100 text-rose-700' : priority === 'high' ? 'bg-amber-100 text-amber-700' : priority === 'low' ? 'bg-slate-100 text-slate-600' : 'bg-blue-50 text-blue-700'}`
}

export default TaskManagerPage
