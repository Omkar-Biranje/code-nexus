import { Link } from 'react-router'
import { ArrowRight, Compass, Sparkles, Users, Workflow } from 'lucide-react'
import { getButtonClassName } from '../ui/buttonStyles'

const nextSteps = [
  { icon: Compass, label: 'Discover', detail: 'Find an opportunity' },
  { icon: Users, label: 'Connect', detail: 'Meet your teammates' },
  { icon: Workflow, label: 'Build', detail: 'Move work forward' },
]

function FinalCtaSection() {
  return (
    <section className="cnx-final-cta-section bg-white" aria-labelledby="final-cta-heading">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="cnx-final-cta-panel">
          <div className="cnx-final-cta-orb cnx-final-cta-orb-one" aria-hidden="true" />
          <div className="cnx-final-cta-orb cnx-final-cta-orb-two" aria-hidden="true" />
          <div className="relative mx-auto max-w-3xl text-center">
            <span className="cnx-final-cta-eyebrow"><Sparkles className="h-3.5 w-3.5" /> Your next build starts here</span>
            <h2 id="final-cta-heading" className="mt-5 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl lg:text-5xl">
              A good idea deserves <span className="cnx-gradient-text">the right team.</span>
            </h2>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#65738B] sm:text-lg">
              Find a challenge that fits, connect with people who bring different strengths, and turn your plan into something real.
            </p>
            <div className="cnx-final-cta-steps">
              {nextSteps.map(({icon:Icon,label,detail},index)=>(
                <div className="cnx-final-cta-step" key={label}>
                  <span className="cnx-final-cta-step-icon"><Icon className="h-4 w-4" /></span>
                  <div><strong>{label}</strong><small>{detail}</small></div>
                  {index<nextSteps.length-1?<span className="cnx-final-cta-step-connector" aria-hidden="true" />:null}
                </div>
              ))}
            </div>
            <div className="cnx-final-cta-actions">
              <Link to="/signup" className={getButtonClassName('primary', 'cnx-final-cta-primary')}>
                Create your free account <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link to="/explore" className={getButtonClassName('secondary', 'cnx-final-cta-secondary')}>
                Explore hackathons
              </Link>
            </div>
            <Link to="/project-guides" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB] hover:text-[#3556d8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]">New to hackathons? Start with the beginner guide <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
        </div>
      </div>
    </section>
  )
}

export default FinalCtaSection
