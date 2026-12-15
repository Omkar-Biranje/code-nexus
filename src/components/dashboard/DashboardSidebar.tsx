import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router'
import {
  Bell,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  ListTodo,
  Target,
  UserRound,
  Users,
  X,
} from 'lucide-react'

const workspaceLinks = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/teams', label: 'Teams', icon: Users },
  { to: '/tasks', label: 'Tasks', icon: ListTodo },
  { to: '/skill-gaps', label: 'Skill gaps', icon: Target },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/my-registrations', label: 'My registrations', icon: CalendarDays },
  { to: '/profile', label: 'Profile', icon: UserRound },
]

function DashboardSidebarLinks({
  collapsed = false,
  onNavigate,
  initialFocus = false,
  navId = 'dashboard-workspace-links',
}: {
  collapsed?: boolean
  onNavigate?: () => void
  initialFocus?: boolean
  navId?: string
}) {
  return (
    <nav
      id={navId}
      aria-label="Workspace"
      className="cnx-dashboard-sidebar-nav space-y-1"
    >
      {workspaceLinks.map((item, index) => {
        const Icon = item.icon
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/dashboard'}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            aria-label={collapsed ? item.label : undefined}
            data-drawer-initial-focus={initialFocus && index === 0 ? 'true' : undefined}
            className={({ isActive }) =>
              'cnx-dashboard-sidebar-link' +
              (isActive ? ' is-active' : '') +
              (collapsed ? ' is-collapsed' : '')
            }
          >
            <span className="cnx-dashboard-sidebar-icon"><Icon className="h-4.5 w-4.5 flex-none" aria-hidden="true" /></span>
            <span className={collapsed ? 'sr-only' : 'truncate'}>{item.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}

function DashboardSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem('cnx-dashboard-sidebar-collapsed') === 'true'
    } catch {
      return false
    }
  })
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileTriggerRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    try {
      window.localStorage.setItem('cnx-dashboard-sidebar-collapsed', String(collapsed))
    } catch {
      // The navigation remains usable when browser storage is unavailable.
    }
  }, [collapsed])

  useEffect(() => {
    if (!mobileOpen) return

    const originalOverflow = document.body.style.overflow
    const drawerElement = drawerRef.current
    const mobileTrigger = mobileTriggerRef.current
    document.body.style.overflow = 'hidden'

    const frameId = window.requestAnimationFrame(() => {
      drawerElement
        ?.querySelector<HTMLElement>('[data-drawer-initial-focus="true"]')
        ?.focus()
    })

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        setMobileOpen(false)
        return
      }

      if (event.key !== 'Tab') return
      const focusable = drawerRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )
      if (!focusable?.length) return

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      window.cancelAnimationFrame(frameId)
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = originalOverflow
      if (mobileTrigger?.isConnected) mobileTrigger.focus()
    }
  }, [mobileOpen])

  return (
    <>
      <div className="mb-5 lg:hidden">
        <button
          ref={mobileTriggerRef}
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="dashboard-mobile-drawer"
          onClick={() => setMobileOpen(true)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE3EF] bg-white px-4 py-2.5 text-sm font-semibold text-[#34445E] shadow-sm transition hover:border-[#C9D4FF] hover:text-[#3654C7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
        >
          <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
          Workspace menu
        </button>
      </div>

      <aside className={'cnx-dashboard-sidebar sticky top-24 hidden self-start rounded-3xl p-3 transition-[width] duration-200 motion-reduce:transition-none lg:block ' + (collapsed ? 'w-[4.75rem]' : 'w-64')}>
        <div className={'cnx-dashboard-sidebar-header mb-4 flex items-center gap-2 ' + (collapsed ? 'justify-center' : 'justify-between')}>
          <div className="cnx-dashboard-sidebar-brand">
            <span className="cnx-dashboard-sidebar-brand-icon"><LayoutDashboard className="h-4 w-4" aria-hidden="true" /></span>
            {!collapsed ? (
              <span className="min-w-0">
                <span className="cnx-dashboard-sidebar-brand-kicker">CODE NEXUS</span>
                <span className="cnx-dashboard-sidebar-brand-title">My workspace</span>
              </span>
            ) : <span className="sr-only">Code Nexus workspace</span>}
          </div>
          <button
            type="button"
            aria-label={collapsed ? 'Expand workspace sidebar' : 'Collapse workspace sidebar'}
            aria-expanded={!collapsed}
            aria-controls="dashboard-workspace-links"
            onClick={() => setCollapsed(value => !value)}
            className="cnx-dashboard-sidebar-toggle"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" aria-hidden="true" /> : <ChevronLeft className="h-4 w-4" aria-hidden="true" />}
          </button>
        </div>
        {!collapsed ? <p className="cnx-dashboard-sidebar-section-label">YOUR WORKSPACE</p> : null}
        <DashboardSidebarLinks collapsed={collapsed} />
      </aside>

      <div id="dashboard-mobile-drawer" className={mobileOpen ? 'fixed inset-0 z-[90] lg:hidden' : 'hidden'}>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close workspace navigation"
          onClick={() => setMobileOpen(false)}
          className="absolute inset-0 h-full w-full cursor-default bg-[#172033]/45"
        />
        <div
          ref={drawerRef}
          role="dialog"
          aria-modal="true"
          aria-label="Workspace navigation"
          className="cnx-dashboard-sidebar-drawer absolute inset-y-0 left-0 flex w-[min(21rem,88vw)] flex-col p-4 shadow-2xl motion-safe:animate-[cnx-workspace-drawer-in_180ms_ease-out] motion-reduce:animate-none"
        >
          <div className="cnx-dashboard-sidebar-drawer-head mb-5 flex items-center justify-between pb-4">
            <div className="cnx-dashboard-sidebar-brand">
              <span className="cnx-dashboard-sidebar-brand-icon"><LayoutDashboard className="h-4 w-4" aria-hidden="true" /></span>
              <span>
                <span className="cnx-dashboard-sidebar-brand-kicker">CODE NEXUS</span>
                <span className="cnx-dashboard-sidebar-brand-title">My workspace</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close workspace navigation"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5EAF2] text-[#65738B] hover:bg-[#F7F9FC] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="cnx-dashboard-sidebar-section-label">YOUR WORKSPACE</p>
          <DashboardSidebarLinks onNavigate={() => setMobileOpen(false)} initialFocus navId="dashboard-mobile-workspace-links" />
        </div>
      </div>
    </>
  )
}

export default DashboardSidebar
