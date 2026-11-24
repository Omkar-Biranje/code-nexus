import { Outlet } from 'react-router'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

function MainLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <SiteHeader />
      <main className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}

export default MainLayout
