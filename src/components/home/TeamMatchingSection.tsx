import { ArrowRight, BadgeCheck, Clock3, Code2, Heart, Target, Users } from 'lucide-react'
import { Link } from 'react-router'

const criteria = [
  { label: 'Technical skills', description: 'Compare the skills a team needs with the skills a student has shared.', icon: Code2 },
  { label: 'Interests', description: 'Find people who care about similar problem spaces and hackathon themes.', icon: Heart },
  { label: 'Availability', description: 'Check whether collaboration schedules are likely to work together.', icon: Clock3 },
  { label: 'Preferred roles', description: 'Understand whether teammates can cover complementary responsibilities.', icon: Target },
]

const signals = [
  { label: 'Technical skills', detail: 'Required skills and proficiency', icon: Code2 },
  { label: 'Shared interests', detail: 'Problem spaces and themes', icon: Heart },
  { label: 'Availability', detail: 'Preferred collaboration times', icon: Clock3 },
  { label: 'Preferred roles', detail: 'Design, frontend, backend and more', icon: Target },
]

function TeamMatchingSection() {
  return (
    <section className="border-b border-[#E5EAF2] bg-[#F7F9FC]" aria-labelledby="team-matching-heading">
      <div className="mx-auto grid w-full max-w-7xl gap-12 px-4 py-16 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:items-center lg:px-8 lg:py-20">
        <div>
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Explainable team matching</p>
          <h2 id="team-matching-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
            Find teammates who complement your strengths.
          </h2>
          <p className="mt-3 max-w-2xl text-base leading-7 text-[#65738B]">
            Code Nexus compares recruiting teams with opted-in student profiles, then explains which shared signals contributed to each match.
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

          <Link to="/teams" className="mt-7 inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold !text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#3556D8] hover:shadow-md">
            Open Team Finder
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="relative">
          <div className="absolute -inset-3 rounded-[2rem] bg-gradient-to-br from-[#4263EB]/10 via-transparent to-[#19A6B8]/10 blur-2xl" aria-hidden="true" />
          <div className="relative overflow-hidden rounded-[2rem] border border-[#E2E8F2] bg-white shadow-xl shadow-[#172033]/[0.07]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E8EDF4] px-5 py-4 sm:px-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Match analysis</p>
                <h3 className="mt-1 text-lg font-semibold text-[#172033]">Why a match makes sense</h3>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Explainable signals
              </span>
            </div>

            <div className="grid gap-5 p-5 sm:p-6">
              <div className="rounded-2xl bg-[#F7F9FC] p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#172033]">
                  <Users className="h-4 w-4 text-[#4263EB]" aria-hidden="true" />
                  Team requirements compared with shared student profiles
                </div>
                <p className="mt-2 text-xs leading-5 text-[#65738B]">The match score uses only the information people choose to share. Missing signals are left out and the remaining factors are reweighted.</p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {signals.map(({ label, detail, icon: Icon }) => (
                  <div key={label} className="flex items-start gap-3 rounded-xl border border-[#E8EDF4] bg-white p-3.5">
                    <span className="flex h-9 w-9 flex-none items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#172033]">{label}</p>
                      <p className="mt-1 text-xs leading-5 text-[#65738B]">{detail}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-[#DBEAFE] bg-[#F4F8FF] p-4">
                <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-white text-[#4263EB]">
                  <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[#172033]">No invented match percentages</p>
                  <p className="mt-1 text-xs leading-5 text-[#65738B]">Each score in Team Finder comes from the current matching logic and includes a breakdown of the signals that were available.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default TeamMatchingSection
