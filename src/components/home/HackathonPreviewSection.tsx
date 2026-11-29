import { Link } from 'react-router'
import { ArrowRight, CalendarClock, Globe2, Layers3, ShieldCheck, Sparkles } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'

const sampleHackathons = [
  {
    title: 'Campus Climate Build',
    theme: 'Sustainability & Civic Tech',
    mode: 'Hybrid',
    difficulty: 'Beginner-friendly',
    skills: ['React', 'UI Design', 'Data Storytelling'],
    registrationStatus: 'Pending verification',
  },
  {
    title: 'HealthLink Sprint',
    theme: 'Digital Health & Accessibility',
    mode: 'Online',
    difficulty: 'Intermediate',
    skills: ['TypeScript', 'APIs', 'Product Thinking'],
    registrationStatus: 'Pending verification',
  },
  {
    title: 'AI for Learning Jam',
    theme: 'Education Technology',
    mode: 'In-person',
    difficulty: 'Open to all levels',
    skills: ['Python', 'Prototyping', 'Presentation'],
    registrationStatus: 'Pending verification',
  },
]

function HackathonPreviewSection() {
  return (
    <section className="border-b border-[#E5EAF2] bg-white" aria-labelledby="hackathon-preview-heading">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Discovery preview</p>
            <h2 id="hackathon-preview-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
              Find Opportunities That Fit.
            </h2>
            <p className="mt-3 text-base leading-7 text-[#65738B]">
              Browse hackathon themes, formats, and skill needs at a glance so you can focus on opportunities that match your goals.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-[#E5EAF2] bg-[#F7F9FC] px-3 py-1.5 text-xs font-medium text-[#65738B]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
            Sample content · Pending verification
          </div>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {sampleHackathons.map((hackathon) => (
            <article
              key={hackathon.title}
              className="group flex h-full flex-col rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/60 p-6 shadow-sm shadow-[#172033]/5 transition duration-200 hover:-translate-y-0.5 hover:border-[#4263EB]/25 hover:bg-white hover:shadow-md motion-reduce:transform-none motion-reduce:transition-none"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-[#6C63D9] ring-1 ring-inset ring-[#E5EAF2]">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Illustrative sample
                  </p>
                  <h3 className="mt-4 text-xl font-semibold tracking-tight text-[#172033]">{hackathon.title}</h3>
                </div>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                  Pending verification
                </span>
              </div>

              <dl className="mt-5 grid flex-1 gap-3 text-sm">
                <div className="flex gap-3">
                  <Layers3 className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
                  <div>
                    <dt className="font-medium text-[#172033]">Theme</dt>
                    <dd className="text-[#65738B]">{hackathon.theme}</dd>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Globe2 className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
                  <div>
                    <dt className="font-medium text-[#172033]">Mode</dt>
                    <dd className="text-[#65738B]">{hackathon.mode}</dd>
                  </div>
                </div>
                <div className="flex gap-3">
                  <CalendarClock className="mt-0.5 h-4 w-4 flex-none text-[#4263EB]" aria-hidden="true" />
                  <div>
                    <dt className="font-medium text-[#172033]">Difficulty</dt>
                    <dd className="text-[#65738B]">{hackathon.difficulty}</dd>
                  </div>
                </div>
                <div>
                  <dt className="font-medium text-[#172033]">Skills</dt>
                  <dd className="mt-2 flex flex-wrap gap-2">
                    {hackathon.skills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-full border border-[#E5EAF2] bg-white px-2.5 py-1 text-xs font-medium text-[#65738B]"
                      >
                        {skill}
                      </span>
                    ))}
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-[#172033]">Registration status</dt>
                  <dd className="mt-1 text-[#65738B]">
                    {hackathon.registrationStatus} (sample listing, not live data)
                  </dd>
                </div>
              </dl>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC] p-5 sm:flex-row sm:items-center">
          <p className="text-sm leading-6 text-[#65738B]">
            These cards are illustrative previews only and do not represent verified or real-time hackathon listings.
          </p>
          <Link to="/explore" className={getButtonClassName('primary', 'w-full sm:w-auto')}>
            Explore Hackathons
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  )
}

export default HackathonPreviewSection