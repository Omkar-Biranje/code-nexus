import { useEffect, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { Link, NavLink } from 'react-router'
import { Bell, Menu, Network, UserRound, X } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'
import { getSupabaseClient } from '../../lib/supabase'

const primaryNavigation = [
  { label: 'Home', to: '/' },
  { label: 'Explore Hackathons', to: '/explore' },
  { label: 'Compare Hackathons', to: '/compare' },
  { label: 'Find Teammates', to: '/teams' },
  { label: 'Project Guides', to: '/project-guides' },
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
  const [user, setUser] = useState<User | null>(null)
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    const supabase = getSupabaseClient()
    if (!supabase) return

    let active = true
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setUser(data.session?.user ?? null)
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const supabase = getSupabaseClient()
    if (!supabase || !user) return
    let active = true
    const loadUnread = async () => {
      const { count } = await supabase.from('user_notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null)
      if (active) setUnreadCount(count ?? 0)
    }
    void loadUnread()
    const channel = supabase.channel(`header-notifications-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_notifications', filter: `user_id=eq.${user.id}` }, () => { void loadUnread() })
      .subscribe()
    return () => { active = false; void supabase.removeChannel(channel) }
  }, [user])

  const closeMenu = () => setIsMenuOpen(false)

  async function signOut() {
    const supabase = getSupabaseClient()
    if (!supabase) return
    const { error } = await supabase.auth.signOut()
    if (!error) {
      setUser(null)
      closeMenu()
    }
  }

  function accountActions(mobile = false) {
    const base = mobile ? 'w-full justify-center' : ''
    return user ? (
      <>
        <Link to="/dashboard" onClick={closeMenu} className={getButtonClassName('outline', base || 'px-3 py-2')}>
          Dashboard
        </Link>
        <Link to="/profile" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>
          <UserRound className="h-4 w-4" aria-hidden="true" /> Profile
        </Link>
        <Link to="/notifications" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'relative inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>
          <Bell className="h-4 w-4" aria-hidden="true" /> Notifications
          {unreadCount > 0 ? <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">{unreadCount > 99 ? '99+' : unreadCount}</span> : null}
        </Link>
        <Link to="/teams" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>Teams</Link>
        <button type="button" onClick={() => void signOut()} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#172033]'}>
          Sign out
        </button>
      </>
    ) : (
      <>
        <Link to="/login" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#172033] transition hover:bg-white hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none'}>
          Log In
        </Link>
        <Link to="/signup" onClick={closeMenu} className={getButtonClassName('primary', mobile ? base : 'px-4 py-2')}>
          Get Started
        </Link>
      </>
    )
  }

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
          {accountActions()}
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
            <div className={`mt-3 grid grid-cols-1 gap-2 border-t border-[#E5EAF2] pt-3 ${user ? 'sm:grid-cols-2' : 'sm:grid-cols-2'}`}>
              {accountActions(true)}
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  )
}

export default SiteHeader
