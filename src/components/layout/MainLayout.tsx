import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import SiteFooter from './SiteFooter'
import SiteHeader from './SiteHeader'

function MainLayout() {
  const { pathname } = useLocation()

  useEffect(() => {
    const canonicalUrl = new URL(pathname, 'https://code-nexus-nu.vercel.app').toString()
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = canonicalUrl

    const openGraphUrl = document.querySelector<HTMLMetaElement>('meta[property="og:url"]')
    if (openGraphUrl) openGraphUrl.content = canonicalUrl
  }, [pathname])

  return (
    <div className="cnx-layout flex min-h-screen flex-col text-[#172033]">
      <div className="cnx-atmosphere" aria-hidden="true">
        <span className="cnx-orb cnx-orb-one" />
        <span className="cnx-orb cnx-orb-two" />
        <span className="cnx-orb cnx-orb-three" />
      </div>
      <a href="#main-content" className="absolute left-4 top-3 z-[100] -translate-y-20 rounded-xl bg-[#172033] px-4 py-3 text-sm font-semibold text-white shadow-lg transition focus:translate-y-0 motion-reduce:transition-none">Skip to main content</a>
      <SiteHeader />
      <main id="main-content" tabIndex={-1} className="relative z-10 flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  )
}

export default MainLayout
