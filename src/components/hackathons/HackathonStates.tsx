import type { ReactNode } from 'react'
import { AlertCircle, Database, Inbox, RefreshCw, Settings2 } from 'lucide-react'
import Button from '../ui/Button'

interface StatePanelProps {
  title: string
  message: string
  icon?: ReactNode
  action?: ReactNode
  role?: 'status' | 'alert'
  ariaLive?: 'polite' | 'assertive'
}

function StatePanel({ title, message, icon, action, role, ariaLive }: StatePanelProps) {
  return (
    <div role={role} aria-live={ariaLive} aria-atomic={ariaLive ? true : undefined} className="rounded-3xl border border-[#E5EAF2] bg-white p-6 text-center shadow-sm shadow-[#172033]/5 sm:p-8">
      {icon ? <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F7F9FC] text-[#4263EB] ring-1 ring-inset ring-[#E5EAF2]">{icon}</div> : null}
      <h2 className="text-lg font-semibold text-[#172033] sm:text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-2xl text-sm leading-6 text-[#65738B] sm:text-base">{message}</p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  )
}

export function HackathonLoadingState({ label = 'Loading hackathons…' }: { label?: string }) {
  return (
    <div role="status" className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm shadow-[#172033]/5 sm:p-8" aria-busy="true" aria-live="polite" aria-atomic="true">
      <div className="flex items-center gap-3 text-[#65738B]">
        <RefreshCw className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <p className="text-sm font-medium sm:text-base">{label}</p>
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="rounded-2xl border border-[#E5EAF2] bg-[#F7F9FC] p-5">
            <div className="h-4 w-24 rounded bg-[#E5EAF2]" />
            <div className="mt-4 h-6 w-3/4 rounded bg-[#E5EAF2]" />
            <div className="mt-4 space-y-2">
              <div className="h-4 w-full rounded bg-[#E5EAF2]" />
              <div className="h-4 w-5/6 rounded bg-[#E5EAF2]" />
              <div className="h-4 w-2/3 rounded bg-[#E5EAF2]" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function HackathonEmptyState({
  title = 'No hackathons discovered yet',
  message = 'There are no published hackathon records in the database right now. Check back after events are discovered, reviewed, and published.',
  action,
}: {
  title?: string
  message?: string
  action?: ReactNode
}) {
  return (
    <StatePanel
      title={title}
      message={message}
      icon={<Inbox className="h-6 w-6" aria-hidden="true" />}
      action={action}
      role="status"
      ariaLive="polite"
    />
  )
}

export function HackathonErrorState({
  message = 'We could not load hackathon records right now.',
  onRetry,
}: {
  message?: string
  onRetry?: () => void
}) {
  return (
    <StatePanel
      title="Unable to load hackathons"
      message={message}
      icon={<AlertCircle className="h-6 w-6" aria-hidden="true" />}
      role="alert"
      ariaLive="assertive"
      action={
        onRetry ? (
          <Button variant="secondary" onClick={onRetry}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
        ) : null
      }
    />
  )
}

export function HackathonConfigState() {
  return (
    <StatePanel
      title="Supabase setup required"
      message="Supabase is not configured for this environment. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to a local .env file using .env.example as a template, restart the dev server, and apply the database migrations to your Supabase project. No sample hackathon data is shown."
      icon={<Settings2 className="h-6 w-6" aria-hidden="true" />}
      role="alert"
      ariaLive="assertive"
    />
  )
}

export function HackathonNotFoundState({ action }: { action?: ReactNode }) {
  return (
    <StatePanel
      title="Hackathon not found"
      message="We couldn’t find a published hackathon matching this link. It may be unavailable, unpublished, expired, or the URL may be incorrect."
      icon={<Database className="h-6 w-6" aria-hidden="true" />}
      action={action}
    />
  )
}