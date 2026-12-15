import { Link } from 'react-router'
import { Network } from 'lucide-react'
import SupportLink from '../ui/SupportLink'

const footerLinks = [
  { label: 'Explore Hackathons', to: '/explore' },
  { label: 'Find Teammates', to: '/teams' },
  { label: 'Project Guides', to: '/project-guides' },
  { label: 'Login', to: '/login' },
  { label: 'Signup', to: '/signup' },
  { label: 'Terms of Use', to: '/terms' },
  { label: 'Privacy Notice', to: '/privacy' },
]

function SiteFooter() {
  const currentYear = new Date().getFullYear()

  return (
    <footer className="border-t border-[#E5EAF2] bg-white">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-start md:justify-between">
          <div className="max-w-sm">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
              aria-label="CODE NEXUS home"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5EAF2] bg-[#F7F9FC] text-[#4263EB]">
                <Network className="h-4.5 w-4.5" aria-hidden="true" />
              </span>
              <span className="text-sm font-semibold tracking-[0.18em] text-[#172033]">CODE NEXUS</span>
            </Link>
            <p className="mt-4 text-base font-medium text-[#172033]">Discover. Connect. Build.</p>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">
              A platform for students to discover hackathons, understand opportunities, find compatible teammates, and manage their journey from idea to submission.
            </p>
            <SupportLink className="mt-4" />
          </div>

          <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-4 md:justify-items-end">
            {footerLinks.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                className="font-medium text-[#65738B] transition hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="border-t border-[#E5EAF2] pt-6 text-sm text-[#65738B]">
          <p>© {currentYear} CODE NEXUS. All rights reserved.</p>
        </div>
      </div>
    </footer>
  )
}

export default SiteFooter
