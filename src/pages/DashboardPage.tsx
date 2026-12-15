import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Bookmark, Bell, ListTodo, RefreshCw, UserRound, Users } from 'lucide-react'
import HackathonListCard from '../components/hackathons/HackathonListCard'
import Button from '../components/ui/Button'
import { getSupabaseClient } from '../lib/supabase'
import { fetchSavedHackathons, type SavedHackathonItem } from '../lib/hackathons'
import DashboardSidebar from '../components/dashboard/DashboardSidebar'

type DashboardState = 'loading' | 'ready' | 'empty' | 'error' | 'not_configured'

function DashboardPage() {
  const [state, setState] = useState<DashboardState>('loading')
  const [items, setItems] = useState<SavedHackathonItem[]>([])
  const [error, setError] = useState<string | undefined>()
  const [reloadKey, setReloadKey] = useState(0)

  const load = useCallback(async () => {
    const client = getSupabaseClient()
    if (!client) {
      setState('not_configured')
      return
    }
    setState('loading')
    setError(undefined)
    const { data: { session } } = await client.auth.getSession()
    if (!session?.user.id) {
      setItems([])
      setState('error')
      setError('Your session could not be found. Sign in again to view saved hackathons.')
      return
    }
    const result = await fetchSavedHackathons(session.user.id)
    if (result.status === 'not_configured') {
      setState('not_configured')
      setItems([])
    } else if (result.status === 'error') {
      setState('error')
      setError(result.error)
      setItems([])
    } else {
      const nextItems = result.data ?? []
      setItems(nextItems)
      setState(nextItems.length > 0 ? 'ready' : 'empty')
    }
  }, [])

  useEffect(() => {
    let active = true
    const run = async () => {
      await load()
      if (!active) return
    }
    void run()
    const client = getSupabaseClient()
    const { data: { subscription } } = client?.auth.onAuthStateChange(() => {
      void load()
    }) ?? { data: { subscription: null } }

    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [load, reloadKey])

  return (
    <section className="cnx-page-shell mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start lg:gap-8">
        <DashboardSidebar />
        <div className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Your workspace</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Saved hackathons</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-[#65738B]">
            Keep track of real opportunities you want to revisit. Saved events are private to your account.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" onClick={() => setReloadKey((value) => value + 1)}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
          </Button>
          <Link to="/explore" className="inline-flex items-center rounded-xl bg-[#4263EB] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#3556d8]">
            Explore hackathons
          </Link>
        </div>
      </div>

      <section className="mt-8" aria-label="Workspace shortcuts">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#34445E]">Workspace shortcuts</h2>
          <span className="text-xs text-[#8995A9]">Your main tools, one click away</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { to: '/teams', label: 'Teams', icon: <Users className="h-4 w-4" /> },
            { to: '/tasks', label: 'Tasks', icon: <ListTodo className="h-4 w-4" /> },
            { to: '/profile', label: 'Profile', icon: <UserRound className="h-4 w-4" /> },
            { to: '/notifications', label: 'Notifications', icon: <Bell className="h-4 w-4" /> },
          ].map(item => <Link key={item.to} to={item.to} className="flex min-h-12 items-center gap-2 rounded-2xl border border-[#E5EAF2] bg-white px-4 py-3 text-sm font-semibold text-[#46556E] shadow-sm transition hover:border-[#C9D4FF] hover:bg-[#F8FAFF] hover:text-[#3654C7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#4263EB]">{item.icon}{item.label}</Link>)}
        </div>
      </section>

      {state === 'loading' ? (
        <p role="status" className="mt-8 rounded-2xl border border-[#E5EAF2] bg-white p-6 text-sm text-[#65738B]">Loading your saved hackathons…</p>
      ) : null}
      {state === 'not_configured' ? (
        <p role="alert" className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">Your dashboard is temporarily unavailable. Please try again later.</p>
      ) : null}
      {state === 'error' ? (
        <div role="alert" className="mt-8 rounded-2xl border border-rose-200 bg-rose-50 p-6">
          <p className="text-sm text-rose-900">{error ?? 'Your saved hackathons could not be loaded.'}</p>
          <Button className="mt-4" variant="secondary" onClick={() => setReloadKey((value) => value + 1)}>Try again</Button>
        </div>
      ) : null}
      {state === 'empty' ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#D7DEEA] bg-white px-6 py-12 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EEF2FF] text-[#4263EB]">
            <Bookmark className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-lg font-semibold text-[#172033]">Nothing saved yet</h2>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#65738B]">
            Save hackathons from Explore or an event details page. They will appear here while they remain published and active.
          </p>
          <Link to="/explore" className="mt-5 inline-flex items-center rounded-xl bg-[#4263EB] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#3556d8]">Find opportunities</Link>
        </div>
      ) : null}
      {state === 'ready' ? (
        <>
          <p className="mt-8 text-sm text-[#65738B]">{items.length} saved {items.length === 1 ? 'opportunity' : 'opportunities'}</p>
          <div className="mt-4 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {items.map(({ hackathon, savedAt }) => (
              <div key={hackathon.id} className="flex flex-col gap-2">
                <HackathonListCard hackathon={hackathon} />
                <p className="px-1 text-xs text-[#65738B]">Saved {new Date(savedAt).toLocaleDateString()}</p>
              </div>
            ))}
          </div>
        </>
      ) : null}
        </div>
      </div>
    </section>
  )
}

export default DashboardPage
