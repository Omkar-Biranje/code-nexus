import { CheckCircle2, Columns3, Eye } from 'lucide-react'

const columns = [
  {
    name: 'Backlog',
    tasks: ['Collect challenge requirements', 'Capture inspiration and references'],
  },
  {
    name: 'To Do',
    tasks: ['Define MVP scope', 'Assign teammate roles'],
  },
  {
    name: 'In Progress',
    tasks: ['Design onboarding flow', 'Set up project repository'],
  },
  {
    name: 'Review',
    tasks: ['Validate demo narrative', 'Check submission checklist'],
  },
  {
    name: 'Done',
    tasks: ['Finalize team kickoff notes'],
  },
]

function WorkspacePreviewSection() {
  return (
    <section className="border-b border-[#E5EAF2] bg-white" aria-labelledby="workspace-preview-heading">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Workspace preview</p>
            <h2 id="workspace-preview-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
              From Idea to Submission.
            </h2>
            <p className="mt-3 text-base leading-7 text-[#65738B]">
              Visualize how a team can organize planning, development, and review work in one place as a project moves toward submission.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-full border border-[#E5EAF2] bg-[#F7F9FC] px-3 py-1.5 text-xs font-medium text-[#65738B]">
            <Eye className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
            Workspace preview · Illustrative tasks only
          </div>
        </div>

        <div className="mt-10 overflow-x-auto pb-2">
          <div className="grid min-w-[960px] grid-cols-5 gap-4" role="list" aria-label="Sample Kanban board columns">
            {columns.map((column) => (
              <section
                key={column.name}
                className="flex min-h-[22rem] flex-col rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC]/70 p-4 shadow-sm shadow-[#172033]/5"
                aria-label={`${column.name} column`}
              >
                <header className="mb-4 flex items-center justify-between gap-2 border-b border-[#E5EAF2] pb-3">
                  <div className="flex items-center gap-2">
                    <Columns3 className="h-4 w-4 text-[#4263EB]" aria-hidden="true" />
                    <h3 className="text-sm font-semibold text-[#172033]">{column.name}</h3>
                  </div>
                  <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium text-[#65738B] ring-1 ring-inset ring-[#E5EAF2]">
                    {column.tasks.length}
                  </span>
                </header>
                <ul className="space-y-3">
                  {column.tasks.map((task) => (
                    <li key={task} className="rounded-xl border border-[#E5EAF2] bg-white p-3 shadow-sm">
                      <p className="text-sm leading-6 text-[#172033]">{task}</p>
                      <div className="mt-2 flex items-center gap-1.5 text-xs text-[#65738B]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#6C63D9]" aria-hidden="true" />
                        <span>Sample task</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>

        <p className="mt-4 text-sm text-[#65738B]">
          This Kanban board is a visual workspace preview with illustrative tasks to show how progress can be tracked from idea to submission.
        </p>
      </div>
    </section>
  )
}

export default WorkspacePreviewSection