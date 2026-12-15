import { ArrowUpRight, BadgeCheck, CalendarDays, Check, ClipboardList, Compass, Send, ShieldCheck, Sparkles, Users, Workflow } from 'lucide-react'

const stages = [
  { name: 'Discover', detail: 'Find an opportunity', icon: Compass },
  { name: 'Match', detail: 'Build the right team', icon: Users },
  { name: 'Plan', detail: 'Shape the project', icon: ClipboardList },
  { name: 'Build', detail: 'Work together', icon: Workflow },
  { name: 'Submit', detail: 'Share the outcome', icon: Send },
]

function NetworkIllustration() {
  return (
    <div className="cnx-hero-visual" role="group" aria-label="Illustrative Code Nexus workflow from hackathon discovery to team matching, project planning, building and submission">
      <div className="cnx-visual-halo cnx-visual-halo-one" aria-hidden="true" />
      <div className="cnx-visual-halo cnx-visual-halo-two" aria-hidden="true" />
      <div className="cnx-visual-window">
        <div className="cnx-visual-topbar">
          <div className="cnx-window-dots" aria-hidden="true"><span /><span /><span /></div>
          <span className="cnx-visual-topbar-label">CODE NEXUS <span>/ WORKSPACE</span></span>
          <span className="cnx-visual-topbar-status"><span /> Connected journey</span>
        </div>
        <div className="cnx-visual-content">
          <div className="cnx-visual-heading">
            <div><p className="cnx-visual-overline">YOUR NEXT BUILD</p><h2>One connected journey</h2><p>Everything your team needs, in context.</p></div>
            <span className="cnx-visual-heading-icon"><Sparkles className="h-5 w-5" aria-hidden="true" /></span>
          </div>
          <div className="cnx-visual-pipeline" aria-hidden="true">
            {stages.map(({ name, detail, icon: Icon }, index) => (
              <div className={index === 0 ? 'cnx-visual-stage is-active' : 'cnx-visual-stage'} key={name}>
                <span className="cnx-visual-stage-icon"><Icon className="h-4 w-4" /></span>
                <span className="cnx-visual-stage-number">0{index + 1}</span>
                <strong>{name}</strong><small>{detail}</small>
              </div>
            ))}
          </div>
          <div className="cnx-visual-lower">
            <div className="cnx-visual-info-card"><span className="cnx-visual-info-icon"><BadgeCheck className="h-4 w-4" aria-hidden="true" /></span><div><strong>Know why a match fits</strong><small>Skills · Interests · Availability · Roles</small></div><ArrowUpRight className="cnx-visual-info-arrow h-4 w-4" aria-hidden="true" /></div>
            <div className="cnx-visual-info-card"><span className="cnx-visual-info-icon cnx-visual-info-icon--teal"><CalendarDays className="h-4 w-4" aria-hidden="true" /></span><div><strong>Keep work moving</strong><small>Shared tasks · Owners · Milestones</small></div><ArrowUpRight className="cnx-visual-info-arrow h-4 w-4" aria-hidden="true" /></div>
          </div>
          <div className="cnx-visual-footnote"><ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> One workspace for your journey from discovery to submission</div>
        </div>
      </div>
      <div className="cnx-visual-float cnx-visual-float--top"><span className="cnx-visual-float-icon"><BadgeCheck className="h-4 w-4" aria-hidden="true" /></span><span><strong>Official event details</strong><small>Clear source and registration links</small></span><Check className="h-4 w-4 text-emerald-600" aria-hidden="true" /></div>
      <div className="cnx-visual-float cnx-visual-float--bottom"><span className="cnx-visual-float-icon cnx-visual-float-icon--teal"><Users className="h-4 w-4" aria-hidden="true" /></span><span><strong>Better team fit</strong><small>Complementary skills, explained</small></span></div>
    </div>
  )
}

export default NetworkIllustration
