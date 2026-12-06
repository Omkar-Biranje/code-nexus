import { Outlet } from 'react-router'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F9FC] text-[#172033]">
      <SiteHeader />
      <main id="main-content" className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}

export default MainLayout
