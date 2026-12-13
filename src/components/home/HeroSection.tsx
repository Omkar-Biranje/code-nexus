import { Link } from 'react-router'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowRight, CheckCircle2, Compass, Sparkles, Users } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'
import NetworkIllustration from './NetworkIllustration'

function HeroSection() {
  const shouldReduceMotion = useReducedMotion()
  const initial = shouldReduceMotion ? false : { opacity: 0, y: 18 }
  const animate = shouldReduceMotion ? {} : { opacity: 1, y: 0 }

  return (
    <section className="relative overflow-hidden border-b border-[#E5EAF2] bg-[#F7F9FC] cnx-hero-scene">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-96 bg-[radial-gradient(ellipse_at_top,_rgba(66,99,235,0.13),_transparent_62%)]" aria-hidden="true" />
      <div className="cnx-hero-panel mx-auto grid w-full max-w-7xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[0.92fr_1.08fr] lg:items-center lg:gap-10 lg:px-10 lg:py-20">
        <motion.div initial={initial} animate={animate} transition={{ duration: 0.55, ease: 'easeOut' }} className="relative z-10">
          <div className="cnx-hero-eyebrow inline-flex items-center gap-2 rounded-full border border-[#DBE3F7] bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#5266C9] shadow-sm">
            <span className="cnx-eyebrow-pulse" aria-hidden="true" />
            A connected hackathon workspace
          </div>
          <h1 className="cnx-hero-title mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-[#172033] sm:text-5xl lg:text-[3.65rem]">
            Find hackathons. Find teammates. <span className="cnx-gradient-text">Build smarter.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[#65738B] sm:text-lg">
            Discover the right opportunity, bring together people with complementary skills, and move from the first idea to a confident submission in one place.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Link to="/explore" className={getButtonClassName('primary', 'cnx-hero-primary w-full sm:w-auto')}>
              Explore Hackathons <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link to="/teams" className={getButtonClassName('secondary', 'cnx-hero-secondary w-full sm:w-auto')}>
              <Users className="h-4 w-4" aria-hidden="true" /> Find Teammates
            </Link>
          </div>
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 text-sm text-[#65738B]">
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" /> Verified event information</span>
            <span className="inline-flex items-center gap-2"><Compass className="h-4 w-4 text-[#5266C9]" aria-hidden="true" /> Explainable team matching</span>
          </div>
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-[#8290A7]">Discover <span className="text-[#5266C9]">·</span> Connect <span className="text-[#5266C9]">·</span> Build</p>
        </motion.div>
        <motion.div initial={shouldReduceMotion ? false : { opacity: 0, y: 14, scale: 0.985 }} animate={shouldReduceMotion ? {} : { opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.65, ease: 'easeOut', delay: shouldReduceMotion ? 0 : 0.08 }} className="relative min-w-0">
          <NetworkIllustration />
        </motion.div>
      </div>
    </section>
  )
}

export default HeroSection
