import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowRight, Check, Clock3, Plus, Search, Sparkles, Users } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import { analyseSkillGaps, matchCandidates } from '../lib/matching'
import type { MatchCandidate, TeamSkillRequirement } from '../lib/matchingTypes'
import type { Tables } from '../types/database'

type Team = Tables<'team_projects'>
type Requirement = Tables<'team_required_skills'>
type Profile = Tables<'student_profiles'>
type Skill = Tables<'student_skills'>

type TeamCardData = {
  team: Team
  requirements: Requirement[]
  activeMembers: number
  pendingRequest: boolean
}

type StudentCardData = {
  profile: Profile
  skills: Skill[]
}

const emptyTeam = {
  name: '',
  description: '',
  goal: '',
  maxMembers: 5,
  hackathonId: '',
  skills: [{ skill_name: '', min_proficiency: 2, importance: 'required' as 'required' | 'preferred', role_name: '' }],
}

function TeamFinderPage() {
  const supabase = getSupabaseClient()
  const [userId, setUserId] = useState('')
  const [teams, setTeams] = useState<TeamCardData[]>([])
  const [students, setStudents] = useState<StudentCardData[]>([])
  const [myProfile, setMyProfile] = useState<Profile | null>(null)
  const [tab, setTab] = useState<'teams' | 'students'>('teams')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [teamDraft, setTeamDraft] = useState(emptyTeam)
  const [hackathons, setHackathons] = useState<Array<{id:string;title:string}>>([])

  const load = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured. Add the public URL and publishable key first.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError || !auth.user) {
      setError(authError?.message ?? 'Sign in to find a team.')
      setLoading(false)
      return
    }
    const id = auth.user.id
    setUserId(id)

    const [profileRes, teamRes, studentsRes, eventsRes] = await Promise.all([
      supabase.from('student_profiles').select('*').eq('user_id', id).maybeSingle(),
      supabase.from('team_projects').select('*').eq('visibility','discoverable').in('status',['recruiting','active']).order('created_at',{ascending:false}),
      supabase.from('student_profiles').select('*').eq('discoverable',true).neq('user_id',id).order('updated_at',{ascending:false}).limit(60),
      supabase.from('hackathons').select('id,title').eq('publication_status','published').order('registration_deadline',{ascending:true}).limit(100),
    ])
    const failed = [profileRes,teamRes,studentsRes,eventsRes].find(item => item.error)
    if (failed?.error) {
      setError(failed.error.message)
      setLoading(false)
      return
    }

    const profile = profileRes.data
    setMyProfile(profile)
    setHackathons(eventsRes.data ?? [])

    const teamRows = teamRes.data ?? []
    const ownMembershipRes = await supabase.from('team_members').select('team_id').eq('user_id',id).eq('status','active')
    if (ownMembershipRes.error) {
      setError(ownMembershipRes.error.message)
      setLoading(false)
      return
    }
    const ownTeamIds = new Set((ownMembershipRes.data ?? []).map(row=>row.team_id))

    const visibleTeamRows = teamRows.filter(team => !ownTeamIds.has(team.id))
    const [reqRes, memberRes, requestRes, publicSkillsRes] = await Promise.all([
      visibleTeamRows.length ? supabase.from('team_required_skills').select('*').in('team_id',visibleTeamRows.map(t=>t.id)) : Promise.resolve({data:[],error:null}),
      visibleTeamRows.length ? supabase.from('team_members').select('team_id').in('team_id',visibleTeamRows.map(t=>t.id)).eq('status','active') : Promise.resolve({data:[],error:null}),
      visibleTeamRows.length ? supabase.from('team_join_requests').select('team_id').eq('applicant_id',id).eq('status','pending').in('team_id',visibleTeamRows.map(t=>t.id)) : Promise.resolve({data:[],error:null}),
      (studentsRes.data?.length ?? 0) ? supabase.from('student_skills').select('*').in('user_id',(studentsRes.data ?? []).map(p=>p.user_id)) : Promise.resolve({data:[],error:null}),
    ])
    const relationError = [reqRes,memberRes,requestRes,publicSkillsRes].find(item=>item.error)
    if (relationError?.error) {
      setError(relationError.error.message)
      setLoading(false)
      return
    }

    const reqs = reqRes.data ?? []
    const memberCounts = new Map<string,number>()
    for (const row of memberRes.data ?? []) memberCounts.set(row.team_id,(memberCounts.get(row.team_id) ?? 0)+1)
    const pending = new Set((requestRes.data ?? []).map(row=>row.team_id))
    setTeams(visibleTeamRows.map(team=>({
      team,
      requirements:reqs.filter(row=>row.team_id===team.id),
      activeMembers:memberCounts.get(team.id) ?? 0,
      pendingRequest:pending.has(team.id),
    })))
    const publicSkills = publicSkillsRes.data ?? []
    setStudents((studentsRes.data ?? []).map(profileRow=>({
      profile:profileRow,
      skills:publicSkills.filter(skill=>skill.user_id===profileRow.user_id),
    })))
    setLoading(false)
  },[supabase])



  // The effect starts an asynchronous Supabase request; state updates occur after network responses.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  const filteredTeams = useMemo(()=>teams.filter(item=>{
    const haystack = [item.team.name,item.team.description,item.team.goal ?? '',...item.requirements.map(r=>r.skill_name)].join(' ').toLocaleLowerCase()
    return haystack.includes(search.toLocaleLowerCase())
  }),[teams,search])
  const filteredStudents=useMemo(()=>students.filter(item=>{
    const haystack=[item.profile.display_name,item.profile.college ?? '',item.profile.branch ?? '',...item.profile.interests,...item.profile.preferred_roles,...item.skills.map(s=>s.skill_name)].join(' ').toLocaleLowerCase()
    return haystack.includes(search.toLocaleLowerCase())
  }),[students,search])

  async function createTeam(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase) return
    setBusyId('create')
    setError('')
    const selectedSkills=teamDraft.skills.filter(item=>item.skill_name.trim())
    const {error:rpcError}=await supabase.rpc('create_team_with_requirements',{
      p_name:teamDraft.name.trim(),
      p_description:teamDraft.description.trim(),
      p_goal:teamDraft.goal.trim(),
      p_hackathon_id:teamDraft.hackathonId || null,
      p_max_members:teamDraft.maxMembers,
      p_required_skills:selectedSkills.map(item=>({...item,skill_name:item.skill_name.trim(),role_name:item.role_name.trim() || null})),
    })
    if(rpcError) setError(rpcError.message)
    else {
      setNotice('Your team has been created with you as leader.')
      setCreateOpen(false)
      setTeamDraft(emptyTeam)
      await load()
    }
    setBusyId('')
  }

  async function requestJoin(teamId:string){
    if(!supabase) return
    setBusyId(teamId)
    setError('')
    const {error:joinError}=await supabase.from('team_join_requests').insert({team_id:teamId,applicant_id:userId,status:'pending'})
    if(joinError) setError(joinError.code==='23505'?'You already sent a request to this team.':joinError.message)
    else {
      setNotice('Join request submitted. The team leader will be notified.')
      await load()
    }
    setBusyId('')
  }



  return (
    <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Match • Team • Build</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Find your people</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#65738B]">Discover student teams recruiting for real projects, or find opted-in students based on skills, interests and roles. Matches explain the evidence they use.</p>
        </div>
        <button onClick={()=>setCreateOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#3556d8]"><Plus className="h-4 w-4"/> Create a team</button>
      </div>
      {error?<div role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle className="mr-2 inline h-4 w-4"/>{error}</div>:null}
      {notice?<div role="status" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><Check className="mr-2 inline h-4 w-4"/>{notice}</div>:null}

      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-[#E5EAF2] bg-white p-1">
          <button onClick={()=>setTab('teams')} className={tab==='teams'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}><Users className="mr-2 inline h-4 w-4"/> Teams</button>
          <button onClick={()=>setTab('students')} className={tab==='students'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}><Sparkles className="mr-2 inline h-4 w-4"/> Teammates</button>
        </div>
        <label className="relative block w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search skills, projects or roles" className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-9 pr-3 text-sm outline-none focus:border-[#4263EB]"/></label>
      </div>

      {!loading && tab==='teams' ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredTeams.length ? filteredTeams.map(item=>{
            const gaps=analyseSkillGaps(item.requirements.map(toRequirement),[])
            return <article key={item.team.id} className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
              <div className="flex items-start justify-between gap-4"><span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{item.team.status}</span><span className="text-xs text-[#8995A9]">{item.activeMembers}/{item.team.max_members} members</span></div>
              <h2 className="mt-4 text-xl font-semibold text-[#172033]">{item.team.name}</h2>
              <p className="mt-2 min-h-12 text-sm leading-6 text-[#65738B]">{item.team.description || item.team.goal || 'The team is recruiting for a hackathon project.'}</p>
              <div className="mt-4 flex flex-wrap gap-2">{item.requirements.slice(0,6).map(req=><span key={req.id} className="rounded-lg bg-[#F2F5FA] px-2.5 py-1 text-xs text-[#47556B]">{req.skill_name}</span>)}</div>
              {gaps.length?<p className="mt-4 text-xs text-[#9A6410]">{gaps.filter(g=>!g.covered).length} required/preferred skill areas listed for recruitment</p>:null}
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#EEF1F6] pt-4"><span className="text-xs text-[#8995A9]"><Clock3 className="mr-1 inline h-3.5 w-3.5"/> {new Date(item.team.created_at).toLocaleDateString()}</span><button disabled={item.pendingRequest||busyId===item.team.id} onClick={()=>void requestJoin(item.team.id)} className="rounded-xl bg-[#172033] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{item.pendingRequest?'Request pending':busyId===item.team.id?'Sending…':'Request to join'}</button></div>
            </article>
          }):<Empty title="No recruiting teams yet" description="There are no public recruiting teams to show. Create one for your project, or check back after students publish their teams."/>}
        </div>
      ):null}

      {!loading && tab==='students' ? (
        <div className="mt-6 space-y-7">
          {filteredStudents.length ? filteredStudents.map(student=>{
            const candidate=toCandidate(student)
            const matches=teams.map(item=>{
              const requirements=item.requirements.map(toRequirement)
              const result=matchCandidates([candidate],requirements,{
                interests:item.team.goal?[item.team.goal]:[],
                availability:{},
              })[0]
              const gaps=analyseSkillGaps(requirements,[candidate.skills??[]])
              return {item,result,gaps}
            }).sort((a,b)=>b.result.score-a.result.score)
            return <article key={student.profile.user_id} className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div><h2 className="text-lg font-semibold text-[#172033]">{student.profile.display_name}</h2><p className="mt-1 text-xs text-[#65738B]">{student.profile.branch??'Branch not shared'} • {student.profile.college??'College not shared'}</p><p className="mt-2 text-xs text-[#8995A9]">{student.profile.interests.length?student.profile.interests.join(' · '):'Interests not shared'} · {student.profile.preferred_roles.length?student.profile.preferred_roles.join(' · '):'Preferred roles not shared'}</p></div>
                <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">Opted-in profile</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">{student.skills.length?student.skills.map(skill=><span key={skill.id} className="rounded-lg bg-[#F2F5FA] px-2.5 py-1 text-xs text-[#47556B]">{skill.skill_name} · {skill.proficiency}/5</span>):<span className="text-xs text-[#8995A9]">No skills shared yet</span>}</div>
              <div className="mt-5 border-t border-[#EEF1F6] pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#8995A9]">Best-fit recruiting teams</p>
                {matches.length?matches.slice(0,3).map(({item,result,gaps})=><div key={item.team.id} className="mt-3 rounded-2xl bg-[#F7F9FC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[#172033]">{item.team.name}</h3><p className="mt-1 text-xs text-[#65738B]">{item.activeMembers}/{item.team.max_members} members · {item.team.status}</p></div><span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-[#4263EB]">{result.score}% skill/role fit</span></div>
                  <div className="mt-3 flex flex-wrap gap-2">{gaps.filter(g=>!g.covered).map(gap=><span key={gap.skillName} className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">Needs {gap.skillName}</span>)}{gaps.length===0?<span className="text-xs text-[#8995A9]">Team has not defined required skills</span>:null}</div>
                  <div className="mt-3 space-y-1">{result.explanations.map(line=><p key={line} className="text-xs leading-5 text-[#65738B]">• {line}</p>)}</div>
                  <button disabled={item.pendingRequest||busyId===item.team.id} onClick={()=>void requestJoin(item.team.id)} className="mt-3 rounded-xl bg-[#172033] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{item.pendingRequest?'Request pending':busyId===item.team.id?'Sending…':'Request to join'}</button>
                </div>):<p className="mt-3 text-xs text-[#8995A9]">No recruiting teams currently list skill requirements. The profile remains visible to opted-in students.</p>}
              </div>
            </article>
          }):<Empty title="No discoverable students yet" description="Students appear here only after they create a profile and turn on discoverability. We do not seed fake student accounts."/>}
        </div>
      ):null}

      {loading?<div className="mt-7 grid gap-5 md:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(item=><div key={item} className="h-64 animate-pulse rounded-3xl bg-[#E9EEF6]"/>)}</div>:null}

      {createOpen?<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0E1728]/55 p-4 sm:p-8"><div role="dialog" aria-modal="true" aria-labelledby="create-team-title" className="my-6 w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Start collaborating</p><h2 id="create-team-title" className="mt-2 text-2xl font-semibold">Create your team</h2></div><button onClick={()=>setCreateOpen(false)} aria-label="Close create team" className="rounded-lg p-2 text-[#65738B] hover:bg-[#F2F5FA]">✕</button></div>
        <form onSubmit={createTeam} className="mt-6 space-y-4">
          <Field label="Team name"><input required minLength={2} maxLength={100} value={teamDraft.name} onChange={e=>setTeamDraft(s=>({...s,name:e.target.value}))} className={inputClass}/></Field>
          <Field label="Project description"><textarea maxLength={1200} rows={3} value={teamDraft.description} onChange={e=>setTeamDraft(s=>({...s,description:e.target.value}))} className={inputClass}/></Field>
          <Field label="Project goal"><input maxLength={1200} value={teamDraft.goal} onChange={e=>setTeamDraft(s=>({...s,goal:e.target.value}))} className={inputClass}/></Field>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Hackathon"><select value={teamDraft.hackathonId} onChange={e=>setTeamDraft(s=>({...s,hackathonId:e.target.value}))} className={inputClass}><option value="">Independent project</option>{hackathons.map(h=><option key={h.id} value={h.id}>{h.title}</option>)}</select></Field><Field label="Maximum members"><select value={teamDraft.maxMembers} onChange={e=>setTeamDraft(s=>({...s,maxMembers:Number(e.target.value)}))} className={inputClass}>{[2,3,4,5,6,7,8,9,10].map(n=><option key={n} value={n}>{n}</option>)}</select></Field></div>
          <div><div className="mb-2 text-sm font-semibold">Required skills and roles</div>{teamDraft.skills.map((skill,index)=><div key={index} className="mb-3 grid gap-2 rounded-xl border border-[#E5EAF2] p-3 sm:grid-cols-[1fr_100px_1fr]"><input aria-label="Skill name" placeholder="React, Python, Figma…" value={skill.skill_name} onChange={e=>setTeamDraft(s=>({...s,skills:s.skills.map((item,i)=>i===index?{...item,skill_name:e.target.value}:item)}))} className={inputClass}/><select aria-label="Importance" value={skill.importance} onChange={e=>setTeamDraft(s=>({...s,skills:s.skills.map((item,i)=>i===index?{...item,importance:e.target.value as 'required'|'preferred'}:item)}))} className={inputClass}><option value="required">Required</option><option value="preferred">Preferred</option></select><input aria-label="Role" placeholder="Role, e.g. frontend" value={skill.role_name} onChange={e=>setTeamDraft(s=>({...s,skills:s.skills.map((item,i)=>i===index?{...item,role_name:e.target.value}:item)}))} className={inputClass}/></div>)}<button type="button" onClick={()=>setTeamDraft(s=>({...s,skills:[...s.skills,{skill_name:'',min_proficiency:2,importance:'required',role_name:''}]}))} className="text-xs font-semibold text-[#4263EB]">+ Add another skill</button></div>
          <div className="flex justify-end gap-3 pt-3"><button type="button" onClick={()=>setCreateOpen(false)} className="rounded-xl border border-[#DCE3EF] px-4 py-2.5 text-sm font-semibold">Cancel</button><button disabled={busyId==='create'} className="rounded-xl bg-[#4263EB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busyId==='create'?'Creating…':'Create team'}</button></div>
        </form>
      </div></div>:null}
    </section>
  )
}

function toRequirement(row:Requirement):TeamSkillRequirement {
  return {skill_name:row.skill_name,min_proficiency:row.min_proficiency,importance:row.importance==='preferred'?'preferred':'required',role_name:row.role_name ?? null}
}

function toCandidate(item:StudentCardData):MatchCandidate {
  return {
    user_id:item.profile.user_id,
    display_name:item.profile.display_name,
    interests:item.profile.interests,
    preferred_roles:item.profile.preferred_roles,
    availability:item.profile.availability as Record<string,unknown>,
    skills:item.skills.map(skill=>({skill_name:skill.skill_name,proficiency:skill.proficiency})),
  }
}

function Empty({title,description}:{title:string;description:string}) {
  return <div className="col-span-full rounded-3xl border border-dashed border-[#DCE3EF] bg-white p-10 text-center"><Users className="mx-auto h-8 w-8 text-[#8995A9]"/><h2 className="mt-4 text-lg font-semibold text-[#172033]">{title}</h2><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#65738B]">{description}</p><Link to="/profile" className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB]">Complete your profile <ArrowRight className="h-4 w-4"/></Link></div>
}

const inputClass='w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10'
function Field({label,children}:{label:string;children:React.ReactNode}) { return <label className="block"><span className="mb-2 block text-sm font-semibold text-[#172033]">{label}</span>{children}</label> }

export default TeamFinderPage
