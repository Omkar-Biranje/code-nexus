import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowRight } from 'lucide-react'
import type { HackathonRecord } from '../../types/hackathon'
import { fetchHomepageHackathons } from '../../lib/hackathons'
import { getButtonClassName } from '../ui/buttonStyles'
import HackathonListCard from '../hackathons/HackathonListCard'
import { RequestTimeoutError, withRequestTimeout } from '../../lib/requestTimeout'
import { HackathonConfigState, HackathonEmptyState, HackathonErrorState, HackathonLoadingState } from '../hackathons/HackathonStates'

type LoadState = 'loading' | 'ready' | 'empty' | 'error' | 'not_configured'

function PublishedHackathonsSection() {
  const [state, setState] = useState<LoadState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [error, setError] = useState<string | undefined>()
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    async function load() {
      setState('loading')
      setError(undefined)
      try {
        const result = await withRequestTimeout(
          signal => fetchHomepageHackathons(3, { signal }),
          8_000,
          'Published opportunities did not load within 8 seconds. Please try again.',
          { signal: controller.signal },
        )
        if (cancelled) return

        if (result.status === 'ready') {
          setRecords(result.data ?? [])
          setState('ready')
          return
        }
        if (result.status === 'empty') {
          setRecords([])
          setState('empty')
          return
        }
        if (result.status === 'not_configured') {
          setRecords([])
          setState('not_configured')
          return
        }
        setRecords([])
        setError('We could not load published opportunities. Please try again.')
        setState('error')
      } catch (caught) {
        if (cancelled) return
        setRecords([])
        setError(caught instanceof RequestTimeoutError
          ? caught.message
          : 'We could not load published opportunities. Check your connection and try again.')
        setState('error')
      }
    }

    void load()
    return () => {
      cancelled = true
      controller.abort()
    }
  }, [reloadKey])

  return (
    <section className="border-b border-[#E5EAF2] bg-white" aria-labelledby="published-hackathons-heading">
      <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold tracking-wide text-[#4263EB]">From the database</p>
            <h2 id="published-hackathons-heading" className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">
              Find Opportunities That Fit.
            </h2>
            <p className="mt-3 text-base leading-7 text-[#65738B]">
              Explore opportunities with checked event pages, verified registration destinations, and the latest available details.
            </p>
          </div>
          <Link to="/explore" className={getButtonClassName('secondary', 'self-start')}>
            Explore Hackathons
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-10">
          {state === 'loading' ? <HackathonLoadingState label="Loading published hackathons…" /> : null}
          {state === 'not_configured' ? <HackathonConfigState /> : null}
          {state === 'error' ? <HackathonErrorState message={error} onRetry={() => setReloadKey((key) => key + 1)} /> : null}
          {state === 'empty' ? (
            <HackathonEmptyState
              title="No published hackathons yet"
              message="No published hackathon records are available in the database right now. When events are discovered, reviewed, and published, they will appear here."
              action={
                <Link to="/explore" className={getButtonClassName('primary')}>
                  Explore Hackathons
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              }
            />
          ) : null}
          {state === 'ready' ? (
            <>
              <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {records.map((hackathon) => (
                  <HackathonListCard key={hackathon.id} hackathon={hackathon} />
                ))}
              </div>
              <p className="mt-6 text-sm text-[#65738B]">
                Showing published, non-expired records from the database. Visit Explore to search and filter all available opportunities.
              </p>
            </>
          ) : null}
        </div>
      </div>
    </section>
  )
}

export default PublishedHackathonsSection