import { Route, Routes } from 'react-router'
import MainLayout from '../components/layout/MainLayout'
import RequireAuth from './RequireAuth'
import AdminDashboardPage from '../pages/AdminDashboardPage'
import ComparePage from '../pages/ComparePage'
import DashboardPage from '../pages/DashboardPage'
import ExplorePage from '../pages/ExplorePage'
import HackathonDetailsPage from '../pages/HackathonDetailsPage'
import HomePage from '../pages/HomePage'
import LoginPage from '../pages/LoginPage'
import NotFoundPage from '../pages/NotFoundPage'
import OrganizerDashboardPage from '../pages/OrganizerDashboardPage'
import HostedEventRegistrationPage from '../pages/HostedEventRegistrationPage'
import MyRegistrationsPage from '../pages/MyRegistrationsPage'
import ProfilePage from '../pages/ProfilePage'
import NotificationsPage from '../pages/NotificationsPage'
import ProjectWorkspacePage from '../pages/ProjectWorkspacePage'
import ProjectGuidesPage from '../pages/ProjectGuidesPage'
import SignupPage from '../pages/SignupPage'
import TeamFinderPage from '../pages/TeamFinderPage'
import SkillGapAnalysisPage from '../pages/SkillGapAnalysisPage'
import TaskManagerPage from '../pages/TaskManagerPage'

function AppRoutes() {
  return (
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<HomePage />} />
        <Route path="explore" element={<ExplorePage />} />
        <Route path="hackathons/:hackathonId" element={<HackathonDetailsPage />} />
        <Route path="compare" element={<ComparePage />} />
        <Route path="project-guides" element={<ProjectGuidesPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="signup" element={<SignupPage />} />
        <Route element={<RequireAuth />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="notifications" element={<NotificationsPage />} />
          <Route path="teams" element={<TeamFinderPage />} />
          <Route path="skill-gaps" element={<SkillGapAnalysisPage />} />
          <Route path="tasks" element={<TaskManagerPage />} />
          <Route path="workspace/:projectId" element={<ProjectWorkspacePage />} />
          <Route path="organizer" element={<OrganizerDashboardPage />} />
          <Route path="my-registrations" element={<MyRegistrationsPage />} />
          <Route path="hackathons/:hackathonId/register" element={<HostedEventRegistrationPage />} />
          <Route path="admin" element={<AdminDashboardPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default AppRoutes
