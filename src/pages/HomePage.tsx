import { Compass } from 'lucide-react'
import Button from '../components/ui/Button'
import PagePlaceholder from '../components/ui/PagePlaceholder'

function HomePage() {
  return (
    <PagePlaceholder
      title="Home"
      description="Introduce Code Nexus as a platform for discovering hackathons, connecting with collaborators, and building project teams. This page will evolve into the primary landing experience."
    >
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-950/40 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Compass className="mt-0.5 h-5 w-5 text-cyan-300" aria-hidden="true" />
          <p className="text-sm text-slate-300 sm:text-base">
            Use the navigation to explore upcoming platform areas as the application architecture expands.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button variant="primary">Get Started</Button>
          <Button variant="outline">Learn More</Button>
        </div>
      </div>
    </PagePlaceholder>
  )
}

export default HomePage
