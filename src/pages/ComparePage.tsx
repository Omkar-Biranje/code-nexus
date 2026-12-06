import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ArrowLeftRight, GitCompareArrows, Trash2 } from 'lucide-react'
import type { HackathonRecord } from '../types/hackathon'
import { fetchPublishedHackathonById } from '../lib/hackathons'
import { clearCompareSelection, getCompareSelection, removeCompareSelection } from '../lib/compareSelection'
import { displayText, formatDateTime, formatEntryFee, formatMode, formatPrize, formatTeamSize } from '../lib/hackathonFormat'

type CompareState = 'loading' | 'ready' | 'empty' | 'error'

const rows: Array<{ label: string; value: (record: HackathonRecord) => string }> = [
  { label: 'Organizer', value: (record) => displayText(record.organizer_name) },
  { label: 'Mode', value: (record) => formatMode(record.mode) },
  { label: 'Location', value: (record) => [record.location, record.country].filter(Boolean).join(', ') || 'Not specified' },
  { label: 'Registration deadline', value: (record) => formatDateTime(record.registration_deadline) },
  { label: 'Event start', value: (record) => formatDateTime(record.event_start_at) },
  { label: 'Team size', value: (record) => formatTeamSize(record.team_size_min, record.team_size_max) },
  { label: 'Eligibility', value: (record) => displayText(record.eligibility) },
  { label: 'Entry fee', value: (record) => formatEntryFee(record.entry_fee, record.currency) },
  { label: 'Prize', value: (record) => formatPrize(record) },
  { label: 'Source', value: (record) => displayText(record.source_name) },
  { label: 'Registration URL status', value: (record) => record.registration_url_verified_at ? 'Verified' : 'Not independently verified' },
]

function ComparePage() {
  const [state, setState] = useState<CompareState>('loading')
  const [records, setRecords] = useState<HackathonRecord[]>([])
  const [reloadKey, setReloadKey] = useState(0)
  const [error, setError] = useState<string | undefined>()

  useEffect(() => {
    let active = true
    const load = async () => {
      setState('loading')
      setError(undefined)
      const ids = getCompareSelection()
      if (ids.length === 0) {
        setRecords([])
        setState('empty')
        return
      }
      const results = await Promise.all(ids.map((id) => fetchPublishedHackathonById(id)))
      if (!active) return
      const failed = results.find((result) => result.status === 'error')
      if (failed?.status === 'error') {
        setError(failed.error)
        setState('error')
        return
      }
      const next = results.flatMap((result) => result.status === 'ready' && result.data ? [result.data] : [])
      setRecords(next)
      setState(next.length > 0 ? 'ready' : 'empty')
    }
    void load()
    return () => { active = false }
  }, [reloadKey])

  function remove(id: string) {
    removeCompareSelection(id)
    setReloadKey((value) => value + 1)
  }

  function clear() {
    clearCompareSelection()
    setRecords([])
    setState('empty')
  }

  return (
    <section className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold tracking-wide text-[#4263EB]">Make an informed choice</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Compare hackathons</h1>
          <p className="mt-3 max-w-2xl text-base leading-7 text-[#65738B]">Compare up to three real published opportunities side by side. Unknown facts remain marked as not specified.</p>
        </div>
        <Link to="/explore" className="inline-flex items-center gap-2 rounded-xl border border-[#D7DEEA] bg-white px-4 py-2.5 text-sm font-semibold text-[#34415A]">
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" /> Explore
        </Link>
      </div>

      {state === 'loading' ? <p role="status" className="mt-8 text-sm text-[#65738B]">Loading comparison…</p> : null}
      {state === 'error' ? <p role="alert" className="mt-8 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p> : null}
      {state === 'empty' ? (
        <div className="mt-8 rounded-3xl border border-dashed border-[#D7DEEA] bg-white px-6 py-12 text-center">
          <GitCompareArrows className="mx-auto h-8 w-8 text-[#4263EB]" aria-hidden="true" />
          <h2 className="mt-4 text-lg font-semibold text-[#172033]">Choose hackathons to compare</h2>
          <p className="mt-2 text-sm text-[#65738B]">Use the Compare action on any event card or details page. You can compare up to three at once.</p>
          <Link to="/explore" className="mt-5 inline-flex rounded-xl bg-[#4263EB] px-4 py-2.5 text-sm font-semibold text-white">Browse hackathons</Link>
        </div>
      ) : null}
      {state === 'ready' ? (
        <div className="mt-8">
          <div className="mb-4 flex justify-end">
            <button type="button" onClick={clear} className="inline-flex items-center gap-2 text-sm font-semibold text-[#65738B] hover:text-rose-700">
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Clear comparison
            </button>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-[#E5EAF2] bg-white shadow-sm">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead className="bg-[#F7F9FC]">
                <tr>
                  <th scope="col" className="w-48 px-4 py-4 font-semibold text-[#65738B]">Compare</th>
                  {records.map((record) => (
                    <th scope="col" key={record.id} className="min-w-56 px-4 py-4 align-top">
                      <div className="flex items-start justify-between gap-2">
                        <Link to={`/hackathons/${encodeURIComponent(record.slug ?? record.id)}`} className="font-semibold text-[#172033] hover:text-[#4263EB]">{record.title}</Link>
                        <button type="button" onClick={() => remove(record.id)} aria-label={`Remove ${record.title} from comparison`} className="text-[#65738B] hover:text-rose-700"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-t border-[#E5EAF2]">
                    <th scope="row" className="bg-[#F7F9FC]/70 px-4 py-3 font-medium text-[#34415A]">{row.label}</th>
                    {records.map((record) => <td key={record.id} className="px-4 py-3 leading-6 text-[#65738B]">{row.value(record)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-[#65738B]">Comparison selection is stored in this browser only. Saved hackathons are stored in your private account.</p>
        </div>
      ) : null}
    </section>
  )
}

export default ComparePage
