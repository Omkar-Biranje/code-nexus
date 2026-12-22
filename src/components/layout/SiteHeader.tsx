import { useEffect, useRef, useState } from 'react'
import type { User } from '@supabase/supabase-js'
import { Link, NavLink } from 'react-router'
import { Bell, BookOpen, CalendarDays, ChevronDown, Menu, Network, ShieldCheck, Target, UserRound, Users, X } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'
import { getSupabaseClient } from '../../lib/supabase'

const primaryNavigation = [
  { label: 'Explore', to: '/explore' },
  { label: 'Compare', to: '/compare' },
  { label: 'Teams', to: '/teams' },
  { label: 'Build', to: '/tasks' },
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
  const menuToggleRef = useRef<HTMLButtonElement>(null)
  const accountMenuRef = useRef<HTMLDivElement>(null)
  const accountToggleRef = useRef<HTMLButtonElement>(null)
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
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
    void supabase.rpc('is_admin', { uid: user.id }).then(({ data, error }) => {
      if (active) setIsAdmin(!error && data === true)
    })
    return () => { active = false }
  }, [user])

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

  useEffect(() => {
    if (!isMenuOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setIsMenuOpen(false)
      setIsAccountMenuOpen(false)
      window.requestAnimationFrame(() => menuToggleRef.current?.focus())
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isMenuOpen])

  useEffect(() => {
    if (!isAccountMenuOpen) return

    function handlePointerDown(event: PointerEvent) {
      const target = event.target
      if (target instanceof Node && !accountMenuRef.current?.contains(target)) {
        setIsAccountMenuOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setIsAccountMenuOpen(false)
      window.requestAnimationFrame(() => accountToggleRef.current?.focus())
    }

    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isAccountMenuOpen])

  const closeMenu = () => { setIsMenuOpen(false); setIsAccountMenuOpen(false) }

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
        <Link to="/organizer" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>Become an organizer</Link>
        <Link to="/my-registrations" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>My registrations</Link>
        <Link to="/profile" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>
          <UserRound className="h-4 w-4" aria-hidden="true" /> Profile
        </Link>
        <Link to="/notifications" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'relative inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>
          <Bell className="h-4 w-4" aria-hidden="true" /> Notifications
          {unreadCount > 0 ? <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">{unreadCount > 99 ? '99+' : unreadCount}</span> : null}
        </Link>
        {isAdmin ? <Link to="/admin" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#4263EB]'}>Admin operations</Link> : null}
        <button type="button" onClick={() => void signOut()} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#65738B] transition hover:bg-white hover:text-[#172033]'}>
          Sign out
        </button>
      </>
    ) : (
      <>
        <Link to="/dashboard" onClick={closeMenu} className="inline-flex w-full justify-center rounded-lg border border-[#E5EAF2] bg-white px-3 py-2 text-sm font-semibold text-[#53627A] transition hover:border-[#C9D4FF] hover:text-[#3654C7]">
          Dashboard
        </Link>
        <Link to="/login" onClick={closeMenu} className={mobile ? getButtonClassName('outline', base) : 'rounded-lg px-3 py-2 text-sm font-semibold text-[#172033] transition hover:bg-white hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none'}>
          Log In
        </Link>
        <Link to="/signup" onClick={closeMenu} className={getButtonClassName('primary', mobile ? base : 'px-4 py-2')}>
          Get Started
        </Link>
      </>
    )
  }

  function desktopAccountActions() {
    return user ? (
      <div className="flex items-center gap-2">
        <Link to="/dashboard" onClick={closeMenu} className={getButtonClassName('outline', 'px-3 py-2')}>Dashboard</Link>
        <Link to="/notifications" onClick={closeMenu} aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'} className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E4EAF3] bg-white text-[#596A83] shadow-sm transition hover:border-[#CCD7EC] hover:bg-[#F6F8FF] hover:text-[#455BCF]">
          <Bell className="h-4 w-4" aria-hidden="true" />
          {unreadCount > 0 ? <span className="absolute -right-1 -top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full border-2 border-white bg-rose-500 px-1 text-[9px] font-bold text-white">{unreadCount > 9 ? '9+' : unreadCount}</span> : null}
        </Link>
        <div className="relative" ref={accountMenuRef}>
          <button
            ref={accountToggleRef}
            id="account-menu-toggle"
            type="button"
            aria-expanded={isAccountMenuOpen}
            aria-haspopup="true"
            aria-controls="account-menu-panel"
            aria-label={isAccountMenuOpen ? 'Close account menu' : 'Open account menu'}
            onClick={() => setIsAccountMenuOpen((open) => !open)}
            className="inline-flex items-center gap-2 rounded-xl border border-[#DCE3F2] bg-white px-3 py-2 text-sm font-semibold text-[#34445E] shadow-sm transition hover:border-[#BAC7F3] hover:bg-[#F5F7FF] hover:text-[#354DB8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-br from-[#E7EBFF] to-[#DDF6F5] text-[#465BC8]"><UserRound className="h-4 w-4" aria-hidden="true" /></span>
            <span>Account</span>
            <ChevronDown className={isAccountMenuOpen ? 'h-3.5 w-3.5 rotate-180 transition' : 'h-3.5 w-3.5 transition'} aria-hidden="true" />
          </button>
          {isAccountMenuOpen ? (
            <div id="account-menu-panel" aria-labelledby="account-menu-toggle" className="cnx-menu-panel absolute right-0 top-full z-50 mt-3 w-72">
              <div className="cnx-menu-profile">
                <span className="cnx-menu-profile-avatar"><UserRound className="h-5 w-5" aria-hidden="true" /></span>
                <span className="min-w-0">
                  <span className="cnx-menu-profile-title">Your account</span>
                  <span className="cnx-menu-profile-email">{user.email ?? 'Signed-in account'}</span>
                </span>
              </div>

              <div className="cnx-menu-section" aria-label="Account">
                <p className="cnx-menu-section-label">ACCOUNT</p>
                <NavLink to="/profile" onClick={closeMenu} className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                  <span className="cnx-menu-icon"><UserRound className="h-4 w-4" aria-hidden="true" /></span><span>Profile</span>
                </NavLink>
                <NavLink to="/my-registrations" onClick={closeMenu} className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                  <span className="cnx-menu-icon"><CalendarDays className="h-4 w-4" aria-hidden="true" /></span><span>My registrations</span>
                </NavLink>
                <NavLink to="/notifications" onClick={closeMenu} className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                  <span className="cnx-menu-icon"><Bell className="h-4 w-4" aria-hidden="true" /></span><span>Notifications</span>
                  {unreadCount > 0 ? <span className="cnx-menu-count">{unreadCount > 99 ? '99+' : unreadCount}</span> : null}
                </NavLink>
              </div>

              <div className="cnx-menu-section" aria-label="Workspace tools">
                <p className="cnx-menu-section-label">WORKSPACE</p>
                <NavLink to="/organizer" onClick={closeMenu} aria-label="Become an organizer" aria-describedby="organizer-access-help" className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                  <span className="cnx-menu-icon"><Users className="h-4 w-4" aria-hidden="true" /></span>
                  <span className="min-w-0">
                    <span className="block">Become an organizer</span>
                    <span id="organizer-access-help" className="mt-0.5 block text-[10px] font-medium leading-4 text-[#8995A9]">Apply for access · verified members manage events</span>
                  </span>
                </NavLink>
                <NavLink to="/skill-gaps" onClick={closeMenu} className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                  <span className="cnx-menu-icon"><Target className="h-4 w-4" aria-hidden="true" /></span><span>Skill gap analysis</span>
                </NavLink>
                <NavLink to="/project-guides" onClick={closeMenu} className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                  <span className="cnx-menu-icon"><BookOpen className="h-4 w-4" aria-hidden="true" /></span><span>Project guides</span>
                </NavLink>
              </div>

              {isAdmin ? (
                <div className="cnx-menu-section" aria-label="Administration">
                  <p className="cnx-menu-section-label">ADMINISTRATION</p>
                  <NavLink to="/admin" onClick={closeMenu} className={({ isActive }) => 'cnx-menu-item' + (isActive ? ' is-active' : '')}>
                    <span className="cnx-menu-icon"><ShieldCheck className="h-4 w-4" aria-hidden="true" /></span><span>Admin operations</span>
                  </NavLink>
                </div>
              ) : null}

              <div className="cnx-menu-footer">
                <button type="button" onClick={() => void signOut()} className="cnx-menu-item cnx-menu-item-danger w-full text-left">
                  <span className="cnx-menu-icon"><X className="h-4 w-4" aria-hidden="true" /></span><span>Sign out</span>
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    ) : (
      <div className="flex items-center gap-2">
        <Link to="/dashboard" onClick={closeMenu} className="rounded-xl border border-[#E5EAF2] bg-white px-3 py-2 text-sm font-semibold text-[#53627A] transition hover:border-[#C9D4FF] hover:text-[#3654C7]">Dashboard</Link>
        <Link to="/login" onClick={closeMenu} className="rounded-xl px-3 py-2 text-sm font-semibold text-[#53627A] transition hover:bg-white hover:text-[#172033]">Log In</Link>
        <Link to="/signup" onClick={closeMenu} className={getButtonClassName('primary', 'px-4 py-2')}>Get Started</Link>
      </div>
    )
  }

  return (
    <header className="cnx-header-glass sticky top-0 z-40 border-b border-[#E5EAF2]/80 bg-[#F7F9FC]/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="group inline-flex min-w-0 items-center gap-2 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
          onClick={closeMenu}
          aria-label="CODE NEXUS home"
        >
          <span className="cnx-header-brand-mark flex h-9 w-9 items-center justify-center rounded-xl border border-[#DBDFFC] bg-gradient-to-br from-white via-[#F3F1FF] to-[#E4FBFC] text-[#555FE0] shadow-[0_10px_24px_-12px_rgba(81,91,205,.48)] transition group-hover:-translate-y-0.5 group-hover:shadow-[0_16px_28px_-12px_rgba(81,91,205,.52)] motion-reduce:transition-none">
            <Network className="h-4.5 w-4.5" aria-hidden="true" />
          </span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-sm font-semibold tracking-[0.18em] text-[#172033]">CODE NEXUS</span>
            <span className="hidden text-[11px] font-medium tracking-wide text-[#65738B] sm:block">
              Discover. Connect. Build.
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-0.5 xl:flex" aria-label="Primary">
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
                className={({ isActive }) => `cnx-nav-link ${navLinkClassName({ isActive })}`}
                end={item.to === '/'}
              >
                {item.label}
              </NavLink>
            ),
          )}
</nav>

        <div className="hidden items-center gap-2 xl:flex">
          {desktopAccountActions()}
        </div>

        <button
          ref={menuToggleRef}
          type="button"
          className="inline-flex items-center justify-center rounded-lg border border-[#E5EAF2] bg-white p-2 text-[#172033] shadow-sm shadow-[#172033]/5 transition hover:border-[#D7DEEA] hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB] motion-reduce:transition-none xl:hidden"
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
          className="border-t border-[#E5EAF2] bg-white/95 px-4 py-4 shadow-sm xl:hidden"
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
            <div className="cnx-mobile-account-panel mt-3">
              <p className="cnx-menu-section-label">ACCOUNT AND WORKSPACE</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {accountActions(true)}
              </div>
            </div>
          </div>
        </nav>
      ) : null}
    </header>
  )
}

export default SiteHeader
