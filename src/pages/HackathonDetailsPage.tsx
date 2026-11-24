import { useParams } from 'react-router'
import PagePlaceholder from '../components/ui/PagePlaceholder'

function HackathonDetailsPage() {
  const { hackathonId } = useParams()

  return (
    <PagePlaceholder
      title="Hackathon Details"
      description="Present detailed information for a selected hackathon, including overview, schedule, participation requirements, and collaboration opportunities."
    >
      <p className="text-sm text-slate-400">
        Requested hackathon identifier: <span className="font-medium text-slate-200">{hackathonId ?? 'Unknown'}</span>
      </p>
    </PagePlaceholder>
  )
}

export default HackathonDetailsPage
