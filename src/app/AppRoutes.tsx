import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router'
import MainLayout from '../components/layout/MainLayout'
import RequireAuth from './RequireAuth'

const AdminDashboardPage = lazy(() => import('../pages/AdminDashboardPage'))
const ComparePage = lazy(() => import('../pages/ComparePage'))
const DashboardPage = lazy(() => import('../pages/DashboardPage'))
const ExplorePage = lazy(() => import('../pages/ExplorePage'))
const HackathonDetailsPage = lazy(() => import('../pages/HackathonDetailsPage'))
const HomePage = lazy(() => import('../pages/HomePage'))
const LoginPage = lazy(() => import('../pages/LoginPage'))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage'))
const OrganizerDashboardPage = lazy(() => import('../pages/OrganizerDashboardPage'))
const HostedEventRegistrationPage = lazy(() => import('../pages/HostedEventRegistrationPage'))
const MyRegistrationsPage = lazy(() => import('../pages/MyRegistrationsPage'))
const ProfilePage = lazy(() => import('../pages/ProfilePage'))
const NotificationsPage = lazy(() => import('../pages/NotificationsPage'))
const ProjectWorkspacePage = lazy(() => import('../pages/ProjectWorkspacePage'))
const ProjectGuidesPage = lazy(() => import('../pages/ProjectGuidesPage'))
const LegalPage = lazy(() => import('../pages/LegalPage'))
const SignupPage = lazy(() => import('../pages/SignupPage'))
const TeamFinderPage = lazy(() => import('../pages/TeamFinderPage'))
const SkillGapAnalysisPage = lazy(() => import('../pages/SkillGapAnalysisPage'))
const TaskManagerPage = lazy(() => import('../pages/TaskManagerPage'))

function PageLoading() {
  return (
    <div
      className="mx-auto w-full max-w-7xl px-4 py-8"
      role="status"
      aria-live="polite"
    >
      <div className="flex min-h-32 items-center justify-center rounded-2xl border border-slate-200 bg-white/90 px-6 text-sm text-slate-600 shadow-sm">
        Loading page…
      </div>
    </div>
  )
}

function FocusPageHeading({ children }: { children: ReactNode }) {
  const pageRef = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      const heading = pageRef.current?.querySelector('h1')
      if (heading instanceof HTMLElement) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
      }
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [pathname])

  return <div ref={pageRef}>{children}</div>
}

function withPageLoading(element: ReactNode) {
  return (
    <Suspense fallback={<PageLoading />}>
      <FocusPageHeading>{element}</FocusPageHeading>
    </Suspense>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={withPageLoading(<HomePage />)} />
        <Route path="explore" element={withPageLoading(<ExplorePage />)} />
        <Route path="hackathons/:hackathonId" element={withPageLoading(<HackathonDetailsPage />)} />
        <Route path="compare" element={withPageLoading(<ComparePage />)} />
        <Route path="project-guides" element={withPageLoading(<ProjectGuidesPage />)} />
        <Route path="terms" element={withPageLoading(<LegalPage kind="terms" />)} />
        <Route path="privacy" element={withPageLoading(<LegalPage kind="privacy" />)} />
        <Route path="build" element={<Navigate to="/tasks" replace />} />
        <Route path="guides" element={<Navigate to="/project-guides" replace />} />
        <Route path="team-finder" element={<Navigate to="/teams" replace />} />
        <Route path="login" element={withPageLoading(<LoginPage />)} />
        <Route path="signup" element={withPageLoading(<SignupPage />)} />
        <Route element={<RequireAuth />}>
          <Route path="dashboard" element={withPageLoading(<DashboardPage />)} />
          <Route path="profile" element={withPageLoading(<ProfilePage />)} />
          <Route path="notifications" element={withPageLoading(<NotificationsPage />)} />
          <Route path="teams" element={withPageLoading(<TeamFinderPage />)} />
          <Route path="skill-gaps" element={withPageLoading(<SkillGapAnalysisPage />)} />
          <Route path="tasks" element={withPageLoading(<TaskManagerPage />)} />
          <Route path="workspace/:projectId" element={withPageLoading(<ProjectWorkspacePage />)} />
          <Route path="organizer" element={withPageLoading(<OrganizerDashboardPage />)} />
          <Route path="my-registrations" element={withPageLoading(<MyRegistrationsPage />)} />
          <Route path="hackathons/:hackathonId/register" element={withPageLoading(<HostedEventRegistrationPage />)} />
          <Route path="admin" element={withPageLoading(<AdminDashboardPage />)} />
        </Route>
        <Route path="*" element={withPageLoading(<NotFoundPage />)} />
      </Route>
    </Routes>
  )
}

export default AppRoutes
