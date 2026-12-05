import { useParams } from 'react-router'
import PagePlaceholder from '../components/ui/PagePlaceholder'

function ProjectWorkspacePage() {
  const { projectId } = useParams()

  return (
    <PagePlaceholder
      title="Project Workspace — coming next"
      description="Collaborative project boards and submission tracking are planned for a later release. For this MVP, use Explore, saved opportunities and Compare to plan your participation."
    >
      <p className="text-sm text-slate-400">
        Requested project identifier: <span className="font-medium text-slate-200">{projectId ?? 'Unknown'}</span>
      </p>
    </PagePlaceholder>
  )
}

export default ProjectWorkspacePage
