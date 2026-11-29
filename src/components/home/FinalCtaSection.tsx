import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'

function FinalCtaSection() {
  return (
    <section className="bg-white" aria-labelledby="final-cta-heading">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="relative overflow-hidden rounded-[2rem] border border-[#E5EAF2] bg-gradient-to-br from-[#F7F9FC] via-white to-[#EEF2FF] p-8 shadow-sm shadow-[#172033]/5 sm:p-10 lg:p-14">
          <div
            className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#4263EB]/10 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-20 -left-10 h-56 w-56 rounded-full bg-[#6C63D9]/10 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative mx-auto max-w-3xl text-center">
            <h2 id="final-cta-heading" className="text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
              Your Next Big Idea Needs a Team.
            </h2>
            <p className="mt-4 text-base leading-7 text-[#65738B] sm:text-lg">
              Start discovering opportunities and building something meaningful.
            </p>
            <div className="mt-8 flex justify-center">
              <Link to="/signup" className={getButtonClassName('primary', 'w-full sm:w-auto')}>
                Get Started
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

export default FinalCtaSection