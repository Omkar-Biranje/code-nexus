import { ArrowRight, ClipboardCheck, Compass, ListChecks, Rocket, Send, Sparkles, Users, Workflow } from 'lucide-react'
import { Link } from 'react-router'

const stages = [
  { number: '01', name: 'Discover', detail: 'Find an opportunity that fits your goals.', icon: Compass },
  { number: '02', name: 'Match', detail: 'Compare skills, interests, roles and availability.', icon: Users },
  { number: '03', name: 'Plan', detail: 'Agree on scope and divide the work.', icon: ClipboardCheck },
  { number: '04', name: 'Build', detail: 'Turn tasks into progress with your team.', icon: Rocket },
  { number: '05', name: 'Track', detail: 'Review owners, deadlines and blockers.', icon: ListChecks },
  { number: '06', name: 'Submit', detail: 'Use the organiser’s official submission route.', icon: Send },
]

function WorkspacePreviewSection() {
  return (
    <section className="border-b border-[#E5EAF2] bg-white" aria-labelledby="workspace-preview-heading">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold tracking-wide text-[#4263EB]">The Code Nexus workflow</p>
            <h2 id="workspace-preview-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
              From discovery to a team submission.
            </h2>
            <p className="mt-3 text-base leading-7 text-[#65738B]">
              Keep the important steps connected: discover the event, form a team with complementary skills, plan the work and track tasks in one shared workspace.
            </p>
            <Link to="/tasks" className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[#DCE3EF] bg-white px-4 py-2.5 text-sm font-semibold text-[#344158] shadow-sm transition hover:-translate-y-0.5 hover:border-[#C7D2FE] hover:text-[#4263EB]">
              Explore team task management
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="rounded-[2rem] border border-[#E2E8F2] bg-[#F8FAFD] p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Project pipeline</p>
                <h3 className="mt-1 text-lg font-semibold text-[#172033]">One connected journey</h3>
              </div>
              <Workflow className="h-6 w-6 text-[#6475D8]" aria-hidden="true" />
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {stages.map(({ number, name, detail, icon: Icon }) => (
                <article key={name} className="relative rounded-2xl border border-[#E3E9F2] bg-white p-4 shadow-[0_8px_22px_rgba(21,34,56,0.035)]">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="text-xs font-semibold tabular-nums text-[#65738B]">{number}</span>
                  </div>
                  <h4 className="mt-3 text-sm font-semibold text-[#172033]">{name}</h4>
                  <p className="mt-1 text-xs leading-5 text-[#65738B]">{detail}</p>
                </article>
              ))}
            </div>

            <p className="mt-4 flex items-start gap-2 border-t border-[#E5EAF2] pt-4 text-xs leading-5 text-[#65738B]">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 flex-none text-[#6475D8]" aria-hidden="true" />
              The pipeline is a guide to the team's journey. Live task status and completion are shown inside each saved project workspace.
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}

export default WorkspacePreviewSection
