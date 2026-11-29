import {
  ClipboardCheck,
  Compass,
  Hammer,
  Lightbulb,
  ListChecks,
  Send,
  UserSearch,
  Users,
} from 'lucide-react'

const stages = [
  { label: 'DISCOVER', description: 'Find hackathons and opportunities aligned with your interests.', icon: Compass },
  { label: 'UNDERSTAND', description: 'Review themes, expectations, and eligibility details before committing.', icon: Lightbulb },
  { label: 'MATCH', description: 'Identify complementary skills, interests, and availability.', icon: UserSearch },
  { label: 'TEAM', description: 'Connect with collaborators and form a balanced team.', icon: Users },
  { label: 'PLAN', description: 'Define scope, roles, and milestones for your project.', icon: ListChecks },
  { label: 'BUILD', description: 'Turn ideas into working prototypes and meaningful solutions.', icon: Hammer },
  { label: 'TRACK', description: 'Monitor progress across tasks from kickoff to review.', icon: ClipboardCheck },
  { label: 'SUBMIT', description: 'Prepare deliverables and complete your hackathon submission journey.', icon: Send },
]

function HowItWorksSection() {
  return (
    <section
      id="how-it-works"
      className="scroll-mt-24 border-b border-[#E5EAF2] bg-[#F7F9FC]"
      aria-labelledby="how-it-works-heading"
    >
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">How it works</p>
          <h2 id="how-it-works-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
            A clear path from discovery to submission.
          </h2>
          <p className="mt-3 text-base leading-7 text-[#65738B]">
            Move through each stage with clarity as you explore opportunities, form the right team, and bring your project to life.
          </p>
        </div>

        <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Hackathon journey stages">
          {stages.map((stage, index) => {
            const Icon = stage.icon
            return (
              <li
                key={stage.label}
                className="relative flex h-full flex-col rounded-2xl border border-[#E5EAF2] bg-white p-5 shadow-sm shadow-[#172033]/5"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB] ring-1 ring-inset ring-[#D7DEEA]">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-semibold tracking-wide text-[#65738B]">Step {index + 1}</span>
                </div>
                <h3 className="mt-4 text-sm font-semibold tracking-[0.14em] text-[#172033]">{stage.label}</h3>
                <p className="mt-2 text-sm leading-6 text-[#65738B]">{stage.description}</p>
                {index < stages.length - 1 ? (
                  <span
                    className="pointer-events-none mt-4 hidden items-center text-xs font-medium tracking-wide text-[#6C63D9] lg:inline-flex"
                    aria-hidden="true"
                  >
                    Next stage →
                  </span>
                ) : null}
              </li>
            )
          })}
        </ol>

        <div className="mt-8 overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white px-4 py-4 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#65738B]">Journey flow</p>
          <p className="mt-3 min-w-max text-sm font-medium text-[#172033] sm:text-base">
            DISCOVER <span className="text-[#4263EB]">→</span> UNDERSTAND <span className="text-[#4263EB]">→</span> MATCH{' '}
            <span className="text-[#4263EB]">→</span> TEAM <span className="text-[#4263EB]">→</span> PLAN{' '}
            <span className="text-[#4263EB]">→</span> BUILD <span className="text-[#4263EB]">→</span> TRACK{' '}
            <span className="text-[#4263EB]">→</span> SUBMIT
          </p>
        </div>
      </div>
    </section>
  )
}

export default HowItWorksSection