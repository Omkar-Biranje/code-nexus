import { Link } from 'react-router'
import { ArrowRight, ArrowUpRight, BookOpen, Code2, Lightbulb, Rocket, Users } from 'lucide-react'

type Starter = {
  title: string
  level: 'Beginner' | 'Beginner–Intermediate' | 'Intermediate'
  theme: string
  problem: string
  firstVersion: string[]
  stretch: string
  skills: string[]
}

const starters: Starter[] = [
  {
    title: 'Campus Lost & Found',
    level: 'Beginner',
    theme: 'Campus utility',
    problem: 'Students often do not know where to report or search for misplaced belongings.',
    firstVersion: [
      'Post an item with a description, category and approximate campus area',
      'Search and filter open reports',
      'Let the poster mark an item as returned',
    ],
    stretch: 'Add image uploads, moderation and private contact hand-off after the core flow works.',
    skills: ['HTML/CSS', 'JavaScript', 'Forms', 'Database basics'],
  },
  {
    title: 'Study Sprint Planner',
    level: 'Beginner',
    theme: 'Productivity',
    problem: 'Study goals become difficult to manage when deadlines and daily tasks are scattered.',
    firstVersion: [
      'Create subjects and short study tasks',
      'Set due dates and mark work complete',
      'Show a weekly progress summary based on saved tasks',
    ],
    stretch: 'Add collaborative study groups and a calendar view after task ownership is reliable.',
    skills: ['React', 'State', 'CRUD', 'Date handling'],
  },
  {
    title: 'Accessible Campus Map',
    level: 'Beginner–Intermediate',
    theme: 'Accessibility',
    problem: 'Visitors may not know which campus routes and facilities are accessible.',
    firstVersion: [
      'List a small set of campus buildings and facilities',
      'Record accessibility notes with a clear last-reviewed date',
      'Filter locations by the facilities a visitor needs',
    ],
    stretch: 'Add map pins and a review workflow. Do not publish unverified accessibility claims.',
    skills: ['Maps', 'Forms', 'Data modelling', 'Accessibility'],
  },
  {
    title: 'Hackathon Opportunity Digest',
    level: 'Intermediate',
    theme: 'Developer community',
    problem: 'Students miss opportunities when listings and deadlines are scattered across channels.',
    firstVersion: [
      'Collect event links from a small, clearly named source list',
      'Show deadlines, eligibility and a direct official event link when available',
      'Allow a student to save events and view upcoming deadlines',
    ],
    stretch: 'Add source freshness checks, duplicate detection and opt-in notifications. Never invent event details.',
    skills: ['APIs', 'Web scraping basics', 'Search', 'Scheduled jobs'],
  },
  {
    title: 'Skill-Based Team Builder',
    level: 'Intermediate',
    theme: 'Collaboration',
    problem: 'A team may have many members but still lack a skill or role needed to finish a project.',
    firstVersion: [
      'Let students opt in to a profile with skills and preferred roles',
      'Let a team list required skills and availability',
      'Explain match factors and show uncovered skill requirements',
    ],
    stretch: 'Add invitations, member approvals and a shared task board with real access controls.',
    skills: ['Profiles', 'Matching logic', 'SQL', 'Authorization'],
  },
]

const resources = [
  {
    name: 'MDN — Learn Web Development',
    description: 'A structured path from getting started to core front-end concepts and practice challenges.',
    href: 'https://developer.mozilla.org/en-US/docs/Learn_web_development',
    topics: 'HTML · CSS · JavaScript',
  },
  {
    name: 'React — Quick Start',
    description: 'Learn components, JSX, events, state and sharing data between components.',
    href: 'https://react.dev/learn',
    topics: 'React · Components · State',
  },
  {
    name: 'Python — Official Tutorial',
    description: 'A hands-on introduction for learners who already understand basic programming concepts.',
    href: 'https://docs.python.org/3/tutorial/',
    topics: 'Python · Data structures · Functions',
  },
  {
    name: 'GitHub Skills',
    description: 'Interactive exercises that teach GitHub workflows using real repository features.',
    href: 'https://skills.github.com/',
    topics: 'Git · Issues · Pull requests',
  },
  {
    name: 'Supabase — Getting Started',
    description: 'Framework quickstarts and guides for building with Postgres, Auth and APIs.',
    href: 'https://supabase.com/docs/guides/getting-started',
    topics: 'Postgres · Auth · Backend',
  },
]

function ProjectGuidesPage() {
  return (
    <section className="cnx-page-shell mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Learn • Explore • Build</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Project ideas and learning paths</h1>
        <p className="mt-4 text-base leading-7 text-[#65738B]">
          Start with a small, testable problem. Each starter below is an original practice brief—not a live competition, promised client project or verified campus problem. Adapt it after talking to the people who would use it.
        </p>
      </div>


      <section className="mt-8 rounded-3xl border border-[#E5EAF2] bg-white p-6 sm:p-8" aria-labelledby="team-collaboration-guide-title">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]"><Users className="h-5 w-5" aria-hidden="true"/></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#4263EB]">Working together in Code Nexus</p>
            <h2 id="team-collaboration-guide-title" className="mt-1 text-xl font-semibold text-[#172033]">From a team request to shared tasks</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">Send a short introduction when requesting to join, track the decision in Teams → My requests, and check Notifications for the leader’s response. Once you are a member, open a task and use Discuss to keep comments with the work they relate to.</p>
          </div>
        </div>
        <div className="mt-5 grid gap-3 md:grid-cols-3">
          <div className="rounded-2xl bg-[#F7F9FC] p-4">
            <p className="text-sm font-semibold text-[#172033]">1. Introduce yourself</p>
            <p className="mt-1 text-xs leading-5 text-[#65738B]">Add up to 500 characters about your skills, interests or how you can contribute to a recruiting team.</p>
          </div>
          <div className="rounded-2xl bg-[#F7F9FC] p-4">
            <p className="text-sm font-semibold text-[#172033]">2. Track the decision</p>
            <p className="mt-1 text-xs leading-5 text-[#65738B]">See pending, accepted, declined or withdrawn requests. You can withdraw an application while it is pending.</p>
          </div>
          <div className="rounded-2xl bg-[#F7F9FC] p-4">
            <p className="text-sm font-semibold text-[#172033]">3. Discuss each task</p>
            <p className="mt-1 text-xs leading-5 text-[#65738B]">Task comments are the current in-team discussion channel. Code Nexus does not yet provide a separate team-wide chat or direct messages.</p>
          </div>
        </div>
        <Link to="/teams" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB] hover:text-[#2F4EC9]">Find a team <ArrowRight className="h-4 w-4" aria-hidden="true"/></Link>
      </section>

      <div className="mt-9 grid gap-5 lg:grid-cols-2">
        {starters.map((starter, index) => (
          <article key={starter.title} className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{starter.theme}</span>
              <span className="text-xs font-medium text-[#8995A9]">{starter.level}</span>
            </div>
            <div className="mt-5 flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F2F5FA] text-[#4263EB]"><Lightbulb className="h-5 w-5" /></span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#8995A9]">Starter {String(index + 1).padStart(2, '0')}</p>
                <h2 className="mt-1 text-xl font-semibold text-[#172033]">{starter.title}</h2>
              </div>
            </div>
            <p className="mt-4 text-sm leading-6 text-[#65738B]">{starter.problem}</p>
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-[#172033]">Build the first version</h3>
              <ul className="mt-2 space-y-2">
                {starter.firstVersion.map(item => <li key={item} className="flex items-start gap-2 text-sm leading-5 text-[#65738B]"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#4263EB]" />{item}</li>)}
              </ul>
            </div>
            <div className="mt-5 rounded-2xl bg-[#F7F9FC] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#8995A9]">Stretch goal</p>
              <p className="mt-2 text-sm leading-6 text-[#65738B]">{starter.stretch}</p>
            </div>
            <div className="mt-5 flex flex-wrap gap-2">
              {starter.skills.map(skill => <span key={skill} className="rounded-lg border border-[#E5EAF2] px-2.5 py-1 text-xs text-[#65738B]">{skill}</span>)}
            </div>
            <Link to="/teams" className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB] hover:text-[#2F4EC9]">Find collaborators <ArrowRight className="h-4 w-4" /></Link>
          </article>
        ))}
      </div>

      <div className="mt-14">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]"><BookOpen className="h-5 w-5" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#4263EB]">Curated learning links</p>
            <h2 className="mt-1 text-2xl font-semibold text-[#172033]">Learn the skills behind your idea</h2>
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {resources.map(resource => (
            <article key={resource.name} className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
              <h3 className="font-semibold text-[#172033]">{resource.name}</h3>
              <p className="mt-2 text-sm leading-6 text-[#65738B]">{resource.description}</p>
              <p className="mt-3 text-xs font-medium text-[#8995A9]">{resource.topics}</p>
              <a href={resource.href} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB] hover:text-[#2F4EC9]">Open resource <ArrowUpRight className="h-4 w-4" /></a>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-12 grid gap-4 rounded-3xl border border-[#E5EAF2] bg-white p-6 sm:grid-cols-3 sm:p-8">
        <div className="flex items-start gap-3"><Code2 className="mt-1 h-5 w-5 shrink-0 text-[#4263EB]" /><div><h3 className="font-semibold text-[#172033]">Build one outcome</h3><p className="mt-1 text-sm leading-6 text-[#65738B]">Keep the first version small enough to finish and test.</p></div></div>
        <div className="flex items-start gap-3"><Users className="mt-1 h-5 w-5 shrink-0 text-[#4263EB]" /><div><h3 className="font-semibold text-[#172033]">Talk to users</h3><p className="mt-1 text-sm leading-6 text-[#65738B]">Validate the problem before expanding the feature list.</p></div></div>
        <div className="flex items-start gap-3"><Rocket className="mt-1 h-5 w-5 shrink-0 text-[#4263EB]" /><div><h3 className="font-semibold text-[#172033]">Track the work</h3><p className="mt-1 text-sm leading-6 text-[#65738B]">Turn the starter brief into assigned tasks with due dates.</p></div></div>
      </div>
    </section>
  )
}

export default ProjectGuidesPage
