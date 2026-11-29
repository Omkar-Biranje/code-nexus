import { useEffect } from 'react'
import { useLocation } from 'react-router'
import FinalCtaSection from '../components/home/FinalCtaSection'
import HeroSection from '../components/home/HeroSection'
import HowItWorksSection from '../components/home/HowItWorksSection'
import PublishedHackathonsSection from '../components/home/PublishedHackathonsSection'
import TeamMatchingSection from '../components/home/TeamMatchingSection'
import WorkspacePreviewSection from '../components/home/WorkspacePreviewSection'

function HomePage() {
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) {
      return
    }

    const id = hash.replace('#', '')
    const element = document.getElementById(id)
    if (!element) {
      return
    }

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' })
  }, [hash])

  return (
    <>
      <HeroSection />
      <PublishedHackathonsSection />
      <TeamMatchingSection />
      <WorkspacePreviewSection />
      <HowItWorksSection />
      <FinalCtaSection />
    </>
  )
}

export default HomePage
