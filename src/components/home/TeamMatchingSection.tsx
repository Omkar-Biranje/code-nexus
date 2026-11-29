import { BadgeCheck, Clock3, Code2, Heart, Palette, Sparkles, Target, Users } from 'lucide-react'

const criteria = [
  { label: 'Technical skills', description: 'See where stacks and strengths overlap or complement each other.', icon: Code2 },
  { label: 'Interests', description: 'Align around problem spaces and hackathon themes you care about.', icon: Heart },
  { label: 'Experience', description: 'Balance learning goals with teammates at different experience levels.', icon: BadgeCheck },
  { label: 'Preferred roles', description: 'Form teams with clear ownership across design, frontend, backend, and more.', icon: Target },
  { label: 'Availability', description: 'Coordinate around schedules and collaboration expectations early.', icon: Clock3 },
]

const teamRoles = [
  {
    name: 'Amina',
    role: 'Frontend Developer',
    focus: 'React & accessibility',
    skills: ['React', 'TypeScript'],
    availability: 'Evenings & weekends',
    accent: 'border-[#4263EB]/30 bg-[#EEF2FF] text-[#4263EB]',
    icon: Code2,
  },
  {
    name: 'Jordan',
    role: 'UI/UX Designer',
    focus: 'Flows & visual systems',
    skills: ['Figma', 'Prototyping'],
    availability: 'Flexible hours',
    accent: 'border-[#6C63D9]/30 bg-[#F3F1FF] text-[#6C63D9]',
    icon: Palette,
  },
  {
    name: 'Priya',
    role: 'Backend & APIs',
    focus: 'Data models & integrations',
    skills: ['Node.js', 'Databases'],
    availability: 'Weeknights',
    accent: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    icon: Target,
  },
]

function TeamMatchingSection() {
  return (
    <section className="border-b border-[#E5EAF2] bg-[#F7F9FC]" aria-labelledby="team-matching-heading">
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:px-8 lg:py-20">
        <div>
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Collaboration preview</p>
          <h2 id="team-matching-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
            Build a Team That Complements You.
          </h2>
          <p className="mt-3 max-w-2xl text-base leading-7 text-[#65738B]">
            Connect with teammates based on the qualities that make collaboration work, not just who is available first.
          </p>

          <ul className="mt-8 grid gap-4 sm:grid-cols-2">
            {criteria.map(({ label, description, icon: Icon }) => (
              <li key={label} className="rounded-2xl border border-[#E5EAF2] bg-white p-4 shadow-sm shadow-[#172033]/5">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-[#F7F9FC] text-[#4263EB] ring-1 ring-inset ring-[#E5EAF2]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="font-medium text-[#172033]">{label}</p>
                    <p className="mt-1 text-sm leading-6 text-[#65738B]">{description}</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          <p className="mt-6 text-sm text-[#65738B]">
            Preview only: this section illustrates complementary team roles and does not claim that an automated matching algorithm is already operational.
          </p>
        </div>

        <div className="relative">
          <div className="absolute -inset-2 rounded-[2rem] bg-gradient-to-br from-[#4263EB]/10 via-transparent to-[#6C63D9]/10 blur-2xl" aria-hidden="true" />
          <div className="relative rounded-[2rem] border border-[#E5EAF2] bg-white p-5 shadow-lg shadow-[#172033]/5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5EAF2] pb-4">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-[#4263EB]" aria-hidden="true" />
                <p className="font-semibold text-[#172033]">Complementary team preview</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F7F9FC] px-2.5 py-1 text-xs font-medium text-[#65738B] ring-1 ring-inset ring-[#E5EAF2]">
                <Sparkles className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
                Illustrative example
              </span>
            </div>

            <div className="mt-5 grid gap-4">
              {teamRoles.map(({ name, role, focus, skills, availability, accent, icon: Icon }) => (
                <article key={name} className="rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/70 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-xl border ${accent}`}>
                        <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="font-semibold text-[#172033]">{name}</h3>
                        <p className="text-sm text-[#65738B]">{role}</p>
                      </div>
                    </div>
                    <span className="rounded-full border border-[#E5EAF2] bg-white px-2.5 py-1 text-xs font-medium text-[#65738B]">
                      {availability}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-[#172033]">{focus}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {skills.map((skill) => (
                      <span key={skill} className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[#65738B] ring-1 ring-inset ring-[#E5EAF2]">
                        {skill}
                      </span>
                    ))}
                  </div>
                </article>
              ))}
            </div>

            <div className="mt-5 rounded-xl border border-dashed border-[#D7DEEA] bg-[#F7F9FC] px-4 py-3 text-sm text-[#65738B]">
              A balanced mix of design, frontend, and backend roles helps teams move from idea to submission with clarity.
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default TeamMatchingSection