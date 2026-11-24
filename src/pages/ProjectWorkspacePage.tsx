import { useParams } from 'react-router'
import PagePlaceholder from '../components/ui/PagePlaceholder'

function ProjectWorkspacePage() {
  const { projectId } = useParams()

  return (
    <PagePlaceholder
      title="Project Workspace"
      description="Serve as the collaborative workspace for a project team, organizing planning, coordination, and delivery activities throughout a hackathon."
    >
      <p className="text-sm text-slate-400">
        Requested project identifier: <span className="font-medium text-slate-200">{projectId ?? 'Unknown'}</span>
      </p>
    </PagePlaceholder>
  )
}

export default ProjectWorkspacePage
