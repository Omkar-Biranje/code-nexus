import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowRight, CheckCircle2, CircleHelp, ShieldCheck, Sparkles, Users } from 'lucide-react'
import { analyseSkillGaps } from '../lib/matching'
import { getSupabaseClient } from '../lib/supabase'
import type { Tables } from '../types/database'

type Team = Tables<'team_projects'>
type Requirement = Tables<'team_required_skills'>
type Profile = Tables<'student_profiles'>
type Skill = Tables<'student_skills'>

function SkillGapAnalysisPage() {
  const supabase = getSupabaseClient()
  const [userId, setUserId] = useState('')
  const [teams, setTeams] = useState<Team[]>([])
  const [selectedTeamId, setSelectedTeamId] = useState('')
  const [gaps, setGaps] = useState<ReturnType<typeof analyseSkillGaps>>([])
  const [memberCount, setMemberCount] = useState(0)
  const [privateMemberCount, setPrivateMemberCount] = useState(0)
  const [coverageFilter, setCoverageFilter] = useState<'all' | 'gaps' | 'covered' | 'unknown'>('all')
  const [loadingTeams, setLoadingTeams] = useState(true)
  const [loadingAnalysis, setLoadingAnalysis] = useState(false)
  const [error, setError] = useState('')

  const loadTeams = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured. Please try again after configuration is restored.')
      setLoadingTeams(false)
      return
    }
    setLoadingTeams(true)
    setError('')
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError || !auth.user) {
      setError(authError?.message ?? 'Sign in to analyse your team skills.')
      setLoadingTeams(false)
      return
    }
    setUserId(auth.user.id)
    const { data: memberships, error: membershipError } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('user_id', auth.user.id)
      .eq('status', 'active')
    if (membershipError) {
      setError(membershipError.message)
      setLoadingTeams(false)
      return
    }
    const teamIds = [...new Set((memberships ?? []).map(row => row.team_id))]
    if (teamIds.length === 0) {
      setTeams([])
      setSelectedTeamId('')
      setLoadingTeams(false)
      return
    }
    const { data, error: teamsError } = await supabase
      .from('team_projects')
      .select('*')
      .in('id', teamIds)
      .order('created_at', { ascending: false })
    if (teamsError) setError(teamsError.message)
    else {
      const available = data ?? []
      setTeams(available)
      setSelectedTeamId(current => available.some(team => team.id === current) ? current : (available[0]?.id ?? ''))
    }
    setLoadingTeams(false)
  }, [supabase])

  // Start the asynchronous Supabase load; state updates occur after network responses.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadTeams() }, [loadTeams])

  useEffect(() => {
    if (!supabase || !selectedTeamId || !userId) return
    let active = true
    const loadAnalysis = async () => {
      setLoadingAnalysis(true)
      setError('')
      const [requirementsRes, membersRes] = await Promise.all([
        supabase.from('team_required_skills').select('*').eq('team_id', selectedTeamId),
        supabase.from('team_members').select('user_id').eq('team_id', selectedTeamId).eq('status', 'active'),
      ])
      if (!active) return
      const firstError = requirementsRes.error ?? membersRes.error
      if (firstError) {
        setError(firstError.message)
        setLoadingAnalysis(false)
        return
      }
      const memberIds = [...new Set((membersRes.data ?? []).map(row => row.user_id))]
      const [profilesRes, skillsRes] = await Promise.all([
        memberIds.length ? supabase.from('student_profiles').select('user_id,discoverable').in('user_id', memberIds) : Promise.resolve({ data: [], error: null }),
        memberIds.length ? supabase.from('student_skills').select('user_id,skill_name,proficiency').in('user_id', memberIds) : Promise.resolve({ data: [], error: null }),
      ])
      if (!active) return
      const relationError = profilesRes.error ?? skillsRes.error
      if (relationError) {
        setError(relationError.message)
        setLoadingAnalysis(false)
        return
      }
      const profiles = (profilesRes.data ?? []) as Pick<Profile, 'user_id' | 'discoverable'>[]
      const skills = (skillsRes.data ?? []) as Pick<Skill, 'user_id' | 'skill_name' | 'proficiency'>[]
      const privateCount = profiles.filter(profile => profile.user_id !== userId && !profile.discoverable).length
      const requirements: Requirement[] = requirementsRes.data ?? []
      const analysis = analyseSkillGaps(
        requirements.map(row => ({
          skill_name: row.skill_name,
          min_proficiency: row.min_proficiency,
          importance: row.importance === 'preferred' ? 'preferred' as const : 'required' as const,
          role_name: row.role_name,
        })),
        memberIds.map(memberId => skills
          .filter(skill => skill.user_id === memberId)
          .map(skill => ({ skill_name: skill.skill_name, proficiency: skill.proficiency }))),
      )
      setPrivateMemberCount(privateCount)
      setMemberCount(memberIds.length)
      setGaps(analysis)
      setLoadingAnalysis(false)
    }
    void loadAnalysis()
    return () => { active = false }
  }, [supabase, selectedTeamId, userId])

  // Unknown coverage is kept separate from a confirmed skill gap. A private or
  // undisclosed profile is not evidence that the team lacks that capability.
  const requiredGaps = useMemo(() => gaps.filter(gap => gap.importance === 'required' && gap.bestTeamProficiency !== null && !gap.covered), [gaps])
  const coveredCount = useMemo(() => gaps.filter(gap => gap.covered).length, [gaps])
  const knownCoverageCount = useMemo(() => gaps.filter(gap => gap.bestTeamProficiency !== null).length, [gaps])
  const preferredGaps = useMemo(() => gaps.filter(gap => gap.importance === 'preferred' && gap.bestTeamProficiency !== null && !gap.covered), [gaps])
  const unknownGaps = useMemo(() => gaps.filter(gap => gap.bestTeamProficiency === null), [gaps])
  const visibleGaps = useMemo(() => gaps.filter(gap => {
    if (coverageFilter === 'gaps') return gap.bestTeamProficiency !== null && !gap.covered
    if (coverageFilter === 'covered') return gap.covered
    if (coverageFilter === 'unknown') return gap.bestTeamProficiency === null
    return true
  }), [gaps, coverageFilter])
  const selectedTeam = teams.find(team => team.id === selectedTeamId)

  return (
    <section className="cnx-page-shell cnx-feature-page cnx-skill-gap-page mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel cnx-feature-hero p-6 sm:p-8 lg:p-10">
        <p className="cnx-kicker">Team intelligence · Skill coverage</p>
        <div className="mt-3 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <h1 className="text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Skill gap analysis</h1>
            <p className="mt-3 max-w-2xl text-sm leading-7 text-[#65738B] sm:text-base">
              See which required skills your team already covers, which capabilities need another teammate, and where a preferred skill could strengthen the project.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/teams" className="inline-flex items-center gap-2 rounded-xl border border-[#D9DDF4] bg-white/85 px-4 py-2.5 text-sm font-semibold text-[#555ED3] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <Users className="h-4 w-4" /> Find teammates
            </Link>
            <Link to="/profile" className="cnx-shine-button inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#465DE5] to-[#7563E8] px-4 py-2.5 text-sm font-semibold text-white transition hover:-translate-y-0.5">
              Add my skills <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>

      {error ? <div role="alert" className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertCircle className="mr-2 inline h-4 w-4" />{error}</div> : null}

      {loadingTeams ? (
        <div className="mt-8 grid gap-4 md:grid-cols-3"><div className="h-28 animate-pulse rounded-3xl bg-white/70" /><div className="h-28 animate-pulse rounded-3xl bg-white/70" /><div className="h-28 animate-pulse rounded-3xl bg-white/70" /></div>
      ) : teams.length === 0 ? (
        <div className="cnx-glass-card mt-8 rounded-3xl p-8 text-center sm:p-12">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDEBFF] to-[#DFF9FB] text-[#625EE0] shadow-inner"><Sparkles className="h-7 w-7" /></div>
          <h2 className="mt-5 text-xl font-semibold text-[#172033]">Your team analysis starts here</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-[#65738B]">Join a team or create one with required skills and proficiency levels. Once members add skills to their profiles, Code Nexus can show real coverage and potential gaps.</p>
          <Link to="/teams" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#465DE5] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#5968DB]/20 transition hover:-translate-y-0.5">Create or find a team <ArrowRight className="h-4 w-4" /></Link>
        </div>
      ) : (
        <>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <label className="block w-full max-w-lg">
              <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#65738B]">Select a team</span>
              <select value={selectedTeamId} onChange={event => setSelectedTeamId(event.target.value)} className="w-full rounded-xl border border-[#D7DEEA] bg-white/90 px-4 py-3 text-sm font-medium text-[#172033] shadow-sm outline-none focus:border-[#6672E8] focus:ring-4 focus:ring-[#6672E8]/10">
                {teams.map(team => <option value={team.id} key={team.id}>{team.name}</option>)}
              </select>
            </label>
            {selectedTeam ? <Link to={`/workspace/${selectedTeam.id}`} className="inline-flex items-center gap-2 text-sm font-semibold text-[#555ED3] hover:text-[#343EAA]">Open team workspace <ArrowRight className="h-4 w-4" /></Link> : null}
          </div>

          {loadingAnalysis ? <p role="status" className="mt-6 text-sm text-[#65738B]">Analysing member skills and requirements…</p> : (
            <>
              <div className="cnx-skill-metrics mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="cnx-metric-tile cnx-card-3d p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Covered skills</p><p className="mt-2 text-3xl font-semibold text-emerald-700">{coveredCount}<span className="ml-1 text-base font-medium text-[#8995A9]">/ {knownCoverageCount}</span></p></div>
                <div className="cnx-metric-tile cnx-card-3d p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Required gaps</p><p className="mt-2 text-3xl font-semibold text-amber-700">{requiredGaps.length}</p></div>
                <div className="cnx-metric-tile cnx-card-3d p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Active teammates</p><p className="mt-2 text-3xl font-semibold text-[#465DE5]">{memberCount}</p></div>
                <div className="cnx-metric-tile cnx-card-3d p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">Unknown coverage</p><p className="mt-2 text-3xl font-semibold text-sky-700">{unknownGaps.length}</p><p className="mt-1 text-xs text-[#8995A9]">Skills not shared by visible members</p></div>
              </div>

              {privateMemberCount > 0 ? <div className="mt-5 flex gap-3 rounded-2xl border border-[#D8DDF4] bg-white/80 p-4 text-sm text-[#59627C]"><ShieldCheck className="h-5 w-5 flex-none text-[#6670D8]" /><p>{privateMemberCount} teammate profile(s) are not discoverable. Their private skill lists are excluded, so some coverage may be unknown rather than a confirmed gap.</p></div> : null}
              {unknownGaps.length > 0 ? <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50/80 p-4 text-sm leading-6 text-sky-900">{unknownGaps.length} skill requirement(s) have unknown coverage because no visible teammate has shared that skill. These are kept separate from confirmed recruitment gaps.</div> : null}

              {gaps.length === 0 ? (
                <div className="cnx-glass-card mt-6 rounded-3xl p-7"><CircleHelp className="h-7 w-7 text-[#6670D8]" /><h2 className="mt-3 text-lg font-semibold">No requirements added yet</h2><p className="mt-2 text-sm leading-6 text-[#65738B]">Add skill requirements and minimum proficiency levels in your workspace to activate this analysis.</p><Link to={`/workspace/${selectedTeamId}`} className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#555ED3]">Manage team requirements <ArrowRight className="h-4 w-4" /></Link></div>
              ) : (
                <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(18rem,.75fr)]">
                  <div className="cnx-coverage-panel cnx-glass-card cnx-card-3d rounded-3xl p-5 sm:p-7">
                    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="cnx-kicker">Capability map</p><h2 className="mt-2 text-xl font-semibold text-[#172033]">Team skill coverage</h2></div><div className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor="coverage-filter">Filter skill coverage</label>
                      <select id="coverage-filter" value={coverageFilter} onChange={event => setCoverageFilter(event.target.value as 'all' | 'gaps' | 'covered' | 'unknown')} className="rounded-xl border border-[#D9DDF4] bg-white px-3 py-2 text-xs font-semibold text-[#47556B]">
                        <option value="all">All skills</option><option value="gaps">Confirmed gaps</option><option value="covered">Covered</option><option value="unknown">Not shared</option>
                      </select>
                      <span className="rounded-full bg-[#EEF0FF] px-3 py-1 text-xs font-semibold text-[#555ED3]">{visibleGaps.length} shown</span>
                    </div></div>
                    <div className="mt-6 space-y-5">
                      {visibleGaps.map(gap => {
                        const level = gap.bestTeamProficiency ?? 0
                        const progress = Math.min(100, (level / Math.max(gap.minimumProficiency, 1)) * 100)
                        return <div className="cnx-skill-row" key={gap.skillName}>
                          <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-semibold text-[#172033]">{gap.skillName}</p><p className="mt-0.5 text-xs text-[#8995A9]">{gap.importance === 'required' ? 'Required skill' : 'Preferred skill'}{gap.suggestedRoles.length ? ` · ${gap.suggestedRoles.join(', ')}` : ''}</p></div><div className="flex items-center gap-2">{gap.covered ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Covered</span> : <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">{gap.bestTeamProficiency === null ? 'Not yet shared' : 'Needs support'}</span>}<span className="text-xs font-semibold tabular-nums text-[#65738B]">{gap.bestTeamProficiency !== null ? `${level}/5` : '—'} <span className="font-normal">/ {gap.minimumProficiency}</span></span></div></div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#E8ECF7]"><div className={`h-full rounded-full transition-all duration-500 ${gap.covered ? 'bg-gradient-to-r from-[#22B88A] to-[#5BD6C1]' : 'bg-gradient-to-r from-[#6672E8] to-[#36C5D0]'}`} style={{ width: `${progress}%` }} /></div>
                        </div>
                      })}
                      {visibleGaps.length === 0 ? <p className="rounded-xl border border-dashed border-[#D9DDF4] p-4 text-sm text-[#65738B]">No skills match this filter.</p> : null}
                    </div>
                  </div>
                  <aside className="space-y-4">
                    <div className="cnx-recruitment-panel cnx-depth-panel cnx-card-3d rounded-3xl p-5 sm:p-6"><p className="cnx-kicker">Recruitment focus</p><h2 className="mt-2 text-lg font-semibold text-[#172033]">Who should you add?</h2><p className="mt-2 text-sm leading-6 text-[#65738B]">Prioritise people who can fill the highest-importance uncovered requirements.</p>
                      {requiredGaps.length ? <div className="mt-4 space-y-2">{requiredGaps.slice(0,5).map(gap=><div key={gap.skillName} className="flex items-center justify-between gap-2 rounded-xl border border-amber-100 bg-amber-50/75 px-3 py-2"><span className="text-sm font-semibold text-amber-900">{gap.skillName}</span><span className="text-xs text-amber-800">Required</span></div>)}</div> : <div className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm font-medium text-emerald-800">All required skills are currently covered.</div>}
                      {preferredGaps.length ? <p className="mt-4 text-xs leading-5 text-[#65738B]">Optional growth areas: {preferredGaps.map(gap=>gap.skillName).join(', ')}.</p> : null}
                      <Link to="/teams" className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#465DE5] px-4 py-2.5 text-sm font-semibold text-white transition hover:-translate-y-0.5">Find skill matches <ArrowRight className="h-4 w-4" /></Link>
                    </div>
                    <div className="rounded-3xl border border-[#D8DDF4] bg-white/80 p-5"><p className="text-xs font-semibold uppercase tracking-wider text-[#65738B]">How this works</p><p className="mt-2 text-sm leading-6 text-[#65738B]">A requirement is covered when at least one active teammate has a shared proficiency at or above the minimum level. Private or unshared skills are not guessed.</p><Link to="/profile" className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#555ED3]">Update skill profile <ArrowRight className="h-4 w-4" /></Link></div>
                  </aside>
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  )
}

export default SkillGapAnalysisPage
