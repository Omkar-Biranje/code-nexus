import { useState } from 'react'
import { Link, NavLink } from 'react-router'
import { Menu, Network, X } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'

const primaryNavigation = [
  { label: 'Home', to: '/' },
  { label: 'Explore Hackathons', to: '/explore' },
  { label: 'Find Teammates', to: '/teams' },
  { label: 'How It Works', to: '/#how-it-works' },
]

function navLinkClassName({ isActive }: { isActive: boolean }): string {
  return `rounded-lg px-3 py-2 text-sm font-medium transition motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] ${
    isActive
      ? 'bg-[#EEF2FF] text-[#4263EB]'
      : 'text-[#65738B] hover:bg-white hover:text-[#172033]'
  }`
}

function SiteHeader() {
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  const closeMenu = () => setIsMenuOpen(false)

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5EAF2]/80 bg-[#F7F9FC]/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="group inline-flex min-w-0 items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
          onClick={closeMenu}
          aria-label="CODE NEXUS home"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E5EAF2] bg-white text-[#4263EB] shadow-sm shadow-[#172033]/5 transition group-hover:border-[#4263EB]/30 group-hover:text-[#3556d8] motion-reduce:transition-none">
            <Network className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-sm font-semibold tracking-[0.18em] text-[#172033]">CODE NEXUS</span>
            <span className="hidden text-[11px] font-medium tracking-wide text-[#65738B] sm:block">
              Discover. Connect. Build.
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Primary">
          {primaryNavigation.map((item) =>
            item.to.includes('#') ? (
              <Link
                key={item.to}
                to={item.to}
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#65738B] transition hover:bg-white hover:text-[#172033] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none"
              >
                {item.label}
              </Link>
            ) : (
              <NavLink
                key={item.to}
                to={item.to}
                className={navLinkClassName}
                end={item.to === '/'}
              >
                {item.label}
              </NavLink>
            ),
          )}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <Link
            to="/login"
            className="rounded-lg px-3 py-2 text-sm font-semibold text-[#172033] transition hover:bg-white hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none"
          >
            Log In
          </Link>
          <Link to="/signup" className={getButtonClassName('primary', 'px-4 py-2')}>
            Get Started
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-lg border border-[#E5EAF2] bg-white p-2 text-[#172033] shadow-sm shadow-[#172033]/5 transition hover:border-[#D7DEEA] hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none lg:hidden"
          aria-expanded={isMenuOpen}
          aria-controls="mobile-navigation"
          aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setIsMenuOpen((open) => !open)}
        >
          {isMenuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {isMenuOpen ? (
        <nav
          id="mobile-navigation"
          className="border-t border-[#E5EAF2] bg-white/95 px-4 py-4 shadow-sm lg:hidden"
          aria-label="Mobile primary"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {primaryNavigation.map((item) =>
              item.to.includes('#') ? (
                <Link
                  key={item.to}
                  to={item.to}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-[#65738B] transition hover:bg-[#F7F9FC] hover:text-[#172033] motion-reduce:transition-none"
                  onClick={closeMenu}
                >
                  {item.label}
                </Link>
              ) : (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2.5 text-sm font-medium transition motion-reduce:transition-none ${
                      isActive
                        ? 'bg-[#EEF2FF] text-[#4263EB]'
                        : 'text-[#65738B] hover:bg-[#F7F9FC] hover:text-[#172033]'
                    }`
                  }
                  end={item.to === '/'}
                  onClick={closeMenu}
                >
                  {item.label}
                </NavLink>
              ),
            )}
            <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#E5EAF2] pt-3 sm:grid-cols-2">
              <Link
                to="/login"
                className={getButtonClassName('outline', 'w-full justify-center')}
                onClick={closeMenu}
              >
                Log In
              </Link>
              <Link
                to="/signup"
                className={getButtonClassName('primary', 'w-full justify-center')}
                onClick={closeMenu}
              >
                Get Started
              </Link>
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  )
}

export default SiteHeader
