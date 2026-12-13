import { ArrowUpRight, CheckCircle2, CircleDot, Compass, ListChecks, Settings2, Sparkles, Users, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'

type StageState = 'ready' | 'active' | 'next' | 'attention'

type Stage = {
  title: string
  subtitle: string
  detail: string
  state: StageState
  icon: LucideIcon
  href?: string
  action?: string
  onClick?: () => void
}

interface ProjectJourneyPanelProps {
  projectDefined: boolean
  memberCount: number
  memberCapacity: number
  requiredSkillCount: number
  uncoveredSkillCount: number
  taskCount: number
  completedTaskCount: number
  onOpenSettings?: () => void
  canInviteTeammates: boolean
  onCreateTask?: () => void
}

const stateLabel: Record<StageState, string> = {
  ready: 'In place',
  active: 'In progress',
  next: 'Next up',
  attention: 'Needs attention',
}

const stateClass: Record<StageState, string> = {
  ready: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  active: 'border-blue-200 bg-blue-50 text-blue-700',
  next: 'border-slate-200 bg-slate-50 text-slate-600',
  attention: 'border-amber-200 bg-amber-50 text-amber-800',
}

function ProjectJourneyPanel({
  projectDefined,
  memberCount,
  memberCapacity,
  requiredSkillCount,
  uncoveredSkillCount,
  taskCount,
  completedTaskCount,
  onOpenSettings,
  canInviteTeammates,
  onCreateTask,
}: ProjectJourneyPanelProps) {
  const teamReady = memberCount >= Math.min(2, Math.max(1, memberCapacity))
  const stages: Stage[] = [
    {
      title: 'Project brief',
      subtitle: 'Define the direction',
      detail: projectDefined ? 'A project description or goal is saved.' : 'Add a clear goal so teammates understand what you are building.',
      state: projectDefined ? 'ready' : 'next',
      icon: Compass,
      action: onOpenSettings ? 'Edit brief' : undefined,
      onClick: onOpenSettings,
    },
    {
      title: 'Team formation',
      subtitle: 'Bring the right people in',
      detail: teamReady
        ? `${memberCount} of ${memberCapacity} available seats are filled.`
        : `${memberCount} of ${memberCapacity} seats filled · invite a teammate to build together.`,
      state: teamReady ? 'ready' : 'active',
      icon: Users,
      href: canInviteTeammates ? '/teams?tab=students' : '/teams',
      action: canInviteTeammates ? 'Find teammates' : 'Explore teams',
    },
    {
      title: 'Skill map',
      subtitle: 'See strengths and gaps',
      detail: requiredSkillCount
        ? `${Math.max(0, requiredSkillCount - uncoveredSkillCount)} of ${requiredSkillCount} requested skill areas are covered by shared member skills.`
        : 'Add required skills to understand what expertise your team still needs.',
      state: requiredSkillCount === 0 ? 'next' : uncoveredSkillCount > 0 ? 'attention' : 'ready',
      icon: Sparkles,
      href: '/skill-gaps',
      action: 'Review skill gaps',
    },
    {
      title: 'Project execution',
      subtitle: 'Plan and move tasks',
      detail: taskCount
        ? `${completedTaskCount} of ${taskCount} saved tasks are marked complete.`
        : 'Create the first task to turn the project plan into clear work.',
      state: taskCount === 0 ? 'next' : completedTaskCount === taskCount ? 'ready' : 'active',
      icon: ListChecks,
      href: taskCount ? '#task-board' : undefined,
      action: taskCount ? 'Open task board' : 'Create first task',
      onClick: taskCount ? undefined : onCreateTask,
    },
  ]

  const completedCount = stages.filter(stage => stage.state === 'ready').length

  return (
    <section className="cnx-glass-card mt-7 overflow-hidden rounded-3xl border border-[#E5EAF2] bg-white p-5 shadow-sm sm:p-6" aria-labelledby="project-pipeline-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="cnx-kicker">Project pipeline</p>
          <h2 id="project-pipeline-title" className="mt-1 text-xl font-semibold tracking-tight text-[#172033] sm:text-2xl">Move the idea forward</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#65738B]">A practical view of your project setup, team, shared skills and saved work.</p>
        </div>
        <div className="rounded-2xl border border-[#E5EAF2] bg-[#F8FAFD] px-4 py-3 sm:min-w-40">
          <p className="text-2xl font-semibold tabular-nums text-[#172033]">{completedCount}<span className="text-base font-medium text-[#8995A9]"> / 4</span></p>
          <p className="text-xs text-[#65738B]">Checkpoints in place</p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {stages.map((stage, index) => {
          const Icon = stage.icon
          return (
            <article key={stage.title} className="relative rounded-2xl border border-[#E6EBF3] bg-white p-4 shadow-[0_8px_24px_rgba(21,34,56,0.035)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F1F4FF] text-[#4263EB]">
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="text-xs font-semibold tabular-nums text-[#A0A9B8]">0{index + 1}</span>
              </div>
              <h3 className="mt-4 text-sm font-semibold text-[#172033]">{stage.title}</h3>
              <p className="mt-1 text-xs font-medium text-[#65738B]">{stage.subtitle}</p>
              <span className={`mt-3 inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${stateClass[stage.state]}`}>
                {stateLabel[stage.state]}
              </span>
              <p className="mt-3 min-h-12 text-xs leading-5 text-[#65738B]">{stage.detail}</p>
              {stage.href ? (
                <Link to={stage.href} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">
                  {stage.action}
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              ) : stage.onClick && stage.action ? (
                <button type="button" onClick={stage.onClick} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#4263EB] hover:text-[#2E4FCB]">
                  {stage.action}
                  <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : (
                <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#8995A9]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Visible to your team
                </span>
              )}
            </article>
          )
        })}
      </div>

      <p className="mt-4 flex items-start gap-2 border-t border-[#EEF1F6] pt-4 text-xs leading-5 text-[#8995A9]">
        <CircleDot className="mt-0.5 h-3.5 w-3.5 flex-none text-[#4263EB]" aria-hidden="true" />
        Checkpoints are derived from saved project details, active memberships, shared skill requirements and task statuses. They are not a prediction of submission readiness.
      </p>
    </section>
  )
}

export default ProjectJourneyPanel
