import { Outlet } from 'react-router'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'
import PointerMotion from './PointerMotion'

function MainLayout() {
  return (
    <div className="cnx-layout flex min-h-screen flex-col text-[#172033]">
      <div className="cnx-atmosphere" aria-hidden="true">
        <span className="cnx-orb cnx-orb-one" />
        <span className="cnx-orb cnx-orb-two" />
        <span className="cnx-orb cnx-orb-three" />
      </div>
      <PointerMotion />
      <SiteHeader />
      <main id="main-content" className="relative z-10 flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}

export default MainLayout
