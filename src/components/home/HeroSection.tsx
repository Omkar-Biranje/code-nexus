import { Link } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'
import NetworkIllustration from './NetworkIllustration'

function HeroSection() {
  const shouldReduceMotion = useReducedMotion()
  const initial = shouldReduceMotion ? false : { opacity: 0, y: 16 }
  const animate = shouldReduceMotion ? {} : { opacity: 1, y: 0 }

  return (
    <section className="relative overflow-hidden border-b border-[#E5EAF2] bg-[#F7F9FC] cnx-hero-scene">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_top,_rgba(66,99,235,0.12),_transparent_60%)]" aria-hidden="true" />
      <div className="cnx-hero-panel mx-auto grid w-full max-w-7xl gap-12 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:px-10 lg:py-20">
        <motion.div
          initial={initial}
          animate={animate}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="relative"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#E5EAF2] bg-white px-3 py-1 text-xs font-medium text-[#65738B] shadow-sm">
            <Sparkles className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
            Student hackathon platform
          </div>
          <h1 className="mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-[#172033] sm:text-5xl lg:text-6xl">
            Your Next Hackathon Journey Starts Here.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-[#65738B] sm:text-lg">
            Discover opportunities, connect with talented teammates, and turn your ideas into projects that make an impact.
          </p>

          <p className="mt-6 inline-flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#E5EAF2] bg-white/80 px-4 py-2 text-sm font-semibold tracking-[0.18em] text-[#172033] shadow-sm">
            <span>DISCOVER.</span>
            <span className="text-[#4263EB]">CONNECT.</span>
            <span className="text-[#6C63D9]">BUILD.</span>
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link to="/explore" className={getButtonClassName('primary', 'w-full sm:w-auto')}>
              Explore Hackathons
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/teams" className={getButtonClassName('secondary', 'w-full sm:w-auto')}>
              Find Teammates
            </Link>
          </div>

          <p className="mt-6 text-sm text-[#65738B]">
            Plan your journey from discovery to submission with one focused workspace.
          </p>
        </motion.div>

        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, scale: 0.98 }}
          animate={shouldReduceMotion ? {} : { opacity: 1, scale: 1 }}
          transition={{ duration: 0.55, ease: 'easeOut', delay: shouldReduceMotion ? 0 : 0.08 }}
          className="relative"
        >
          <NetworkIllustration />
        </motion.div>
      </div>
    </section>
  )
}

export default HeroSection