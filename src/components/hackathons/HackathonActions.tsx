import { useEffect, useState } from 'react'
import { Bookmark, Columns2, LoaderCircle } from 'lucide-react'
import { Link } from 'react-router'
import { getSupabaseClient } from '../../lib/supabase'
import { getHackathonSavedState, setHackathonSaved } from '../../lib/hackathons'
import { toggleCompareSelection, getCompareSelection } from '../../lib/compareSelection'

interface HackathonActionsProps {
  hackathonId: string
  compact?: boolean
}

function HackathonActions({ hackathonId, compact = false }: HackathonActionsProps) {
  const [userId, setUserId] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [compared, setCompared] = useState(() => getCompareSelection().includes(hackathonId))
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    const client = getSupabaseClient()
    if (!client) {
      setLoading(false)
      return
    }

    let active = true
    const syncSession = async (id: string | null) => {
      if (!active) return
      setUserId(id)
      if (!id) {
        setSaved(false)
        setLoading(false)
        return
      }
      const result = await getHackathonSavedState(id, hackathonId)
      if (!active) return
      if (result.status === 'ready') setSaved(result.data ?? false)
      setLoading(false)
    }

    void client.auth.getSession().then(({ data }) => syncSession(data.session?.user.id ?? null))
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      void syncSession(session?.user.id ?? null)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [hackathonId])

  async function handleSave() {
    if (!userId || saving) return
    setSaving(true)
    setMessage(null)
    const result = await setHackathonSaved(userId, hackathonId, !saved)
    if (result.status === 'ready') {
      setSaved(result.data ?? false)
      setMessage(result.data ? 'Saved to your dashboard.' : 'Removed from your saved list.')
    } else {
      setMessage(result.error ?? 'Could not update your saved list.')
    }
    setSaving(false)
  }

  function handleCompare() {
    const result = toggleCompareSelection(hackathonId)
    setCompared(result.ids.includes(hackathonId))
    setMessage(result.limitReached ? 'You can compare up to three hackathons.' : null)
  }

  const buttonClass = compact
    ? 'inline-flex items-center gap-1.5 rounded-lg border border-[#D7DEEA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#34415A] hover:border-[#4263EB]/40 hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]'
    : 'inline-flex items-center gap-2 rounded-xl border border-[#D7DEEA] bg-white px-4 py-2.5 text-sm font-semibold text-[#34415A] shadow-sm hover:border-[#4263EB]/40 hover:text-[#4263EB] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4263EB]'

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-2' : 'flex flex-wrap items-center gap-3'}>
      {userId ? (
        <button type="button" onClick={() => void handleSave()} disabled={loading || saving} aria-pressed={saved} className={buttonClass}>
          {saving ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Bookmark className={`h-4 w-4 ${saved ? 'fill-current' : ''}`} aria-hidden="true" />}
          {saved ? 'Saved' : 'Save'}
        </button>
      ) : (
        <Link to={`/login?next=${encodeURIComponent(typeof window === 'undefined' ? '/dashboard' : window.location.pathname)}`} className={buttonClass}>
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          Sign in to save
        </Link>
      )}
      <button type="button" onClick={handleCompare} aria-pressed={compared} className={buttonClass}>
        <Columns2 className="h-4 w-4" aria-hidden="true" />
        {compared ? 'In compare' : 'Compare'}
      </button>
      {message ? <span role="status" className="w-full text-xs text-[#65738B]">{message}</span> : null}
    </div>
  )
}

export default HackathonActions
