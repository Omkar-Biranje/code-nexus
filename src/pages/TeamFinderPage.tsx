import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { AlertCircle, ArrowRight, Check, Clock3, ListChecks, Plus, Search, Sparkles, Users } from 'lucide-react'
import { getTeamTaskProgress, type TeamTaskProgress } from '../lib/teamTaskProgress'
import { getSupabaseClient } from '../lib/supabase'
import { analyseSkillGaps, matchCandidates } from '../lib/matching'
import type { MatchCandidate, TeamSkillRequirement } from '../lib/matchingTypes'
import type { Tables } from '../types/database'
import {
  canWithdrawTeamJoinRequest,
  getTeamJoinRequestStatusClassName,
  getTeamJoinRequestStatusLabel,
  TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH,
} from '../lib/teamJoinRequests'

type Team = Tables<'team_projects'>
type Requirement = Tables<'team_required_skills'>
type Profile = Tables<'student_profiles'>
type Skill = Tables<'student_skills'>
type JoinRequest = Tables<'team_join_requests'>
type JoinRequestCardData = { request: JoinRequest; teamName: string | null }

type TeamCardData = {
  team: Team
  requirements: Requirement[]
  activeMembers: number
  memberUserIds: string[]
  invitedUserIds: string[]
  pendingApplicantIds: string[]
  pendingRequest: boolean
}

type InvitationCardData = {
  membership: Tables<'team_members'>
  team: Team | null
}

type StudentCardData = {
  profile: Profile
  skills: Skill[]
}

type MyTeamCardData = {
  team: Team
  memberRole: 'leader' | 'member'
  activeMembers: number
  pendingRequestCount: number
  taskProgress: TeamTaskProgress
}

const emptyTeam = {
  name: '',
  description: '',
  goal: '',
  interests: [] as string[],
  availabilitySlots: [] as string[],
  maxMembers: 5,
  hackathonId: '',
  skills: [{ skill_name: '', min_proficiency: 2, importance: 'required' as 'required' | 'preferred', role_name: '' }],
}

function TeamFinderPage() {
  const supabase = getSupabaseClient()
  const [userId, setUserId] = useState('')
  const [teams, setTeams] = useState<TeamCardData[]>([])
  const [myTeams, setMyTeams] = useState<TeamCardData[]>([])
  const [myTeamCards, setMyTeamCards] = useState<MyTeamCardData[]>([])
  const [students, setStudents] = useState<StudentCardData[]>([])
  const [invitations, setInvitations] = useState<InvitationCardData[]>([])
  const [myJoinRequests, setMyJoinRequests] = useState<JoinRequestCardData[]>([])
  const [joinMessageByTeam, setJoinMessageByTeam] = useState<Record<string, string>>({})
  const [searchParams] = useSearchParams()
  const rawRequestedHackathonId = searchParams.get('hackathonId') ?? ''
  const requestedHackathonId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawRequestedHackathonId)
    ? rawRequestedHackathonId
    : ''
  const [tab, setTab] = useState<'teams' | 'my-teams' | 'students' | 'invitations' | 'my-requests'>(() => {
    const requestedTab = searchParams.get('tab')
    return requestedTab === 'my-teams' || requestedTab === 'students' || requestedTab === 'invitations' || requestedTab === 'my-requests' ? requestedTab : 'teams'
  })
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [createOpen, setCreateOpen] = useState(() => Boolean(requestedHackathonId))
  const [teamDraft, setTeamDraft] = useState(() => ({ ...emptyTeam, hackathonId: requestedHackathonId }))
  const [hackathons, setHackathons] = useState<Array<{id:string;title:string}>>([])

  const load = useCallback(async () => {
    if (!supabase) {
      setError('Team Finder is temporarily unavailable. Please try again later.')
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

    const eventQuery = supabase.from('hackathons').select('id,title')
    const eventFilter = requestedHackathonId
      ? eventQuery.or(`publication_status.eq.published,id.eq.${requestedHackathonId}`)
      : eventQuery.eq('publication_status','published')
    const [teamRes, studentsRes, eventsRes] = await Promise.all([
      supabase.from('team_projects').select('*').eq('visibility','discoverable').eq('status','recruiting').order('created_at',{ascending:false}),
      supabase.from('student_profiles').select('*').eq('discoverable',true).neq('user_id',id).order('updated_at',{ascending:false}).limit(60),
      eventFilter.order('registration_deadline',{ascending:true}).limit(requestedHackathonId ? 101 : 100),
    ])
    const failed = [teamRes,studentsRes,eventsRes].find(item => item.error)
    if (failed?.error) {
      setError(failed.error.message)
      setLoading(false)
      return
    }

    setHackathons(eventsRes.data ?? [])

    const teamRows = teamRes.data ?? []
    const [ownMembershipRes, invitationRes] = await Promise.all([
      supabase.from('team_members').select('team_id,member_role').eq('user_id',id).eq('status','active'),
      supabase.from('team_members').select('*').eq('user_id',id).eq('status','invited'),
    ])
    const membershipError = [ownMembershipRes,invitationRes].find(item=>item.error)
    if (membershipError?.error) {
      setError(membershipError.error.message)
      setLoading(false)
      return
    }

    const ownMemberships = ownMembershipRes.data ?? []
    const activeTeamIds = [...new Set(ownMemberships.map(row=>row.team_id))]
    const ownTeamIds = new Set(ownMemberships.map(row=>row.team_id))
    const leaderTeamIds = new Set(ownMemberships.filter(row=>row.member_role==='leader').map(row=>row.team_id))
    const invitedMemberships = invitationRes.data ?? []
    const invitedTeamIds = [...new Set(invitedMemberships.map(row=>row.team_id))]
    for (const teamId of invitedTeamIds) ownTeamIds.add(teamId)
    const [leaderTeamsRes,invitedTeamsRes,myTeamRowsRes,myTaskRowsRes,myMemberRowsRes] = await Promise.all([
      leaderTeamIds.size
        ? supabase.from('team_projects').select('*').in('id',[...leaderTeamIds]).in('status',['recruiting','active'])
        : Promise.resolve({data:[],error:null}),
      invitedTeamIds.length
        ? supabase.from('team_projects').select('*').in('id',invitedTeamIds)
        : Promise.resolve({data:[],error:null}),
      activeTeamIds.length
        ? supabase.from('team_projects').select('*').in('id',activeTeamIds)
        : Promise.resolve({data:[],error:null}),
      activeTeamIds.length
        ? supabase.from('project_tasks').select('team_id,status').in('team_id',activeTeamIds)
        : Promise.resolve({data:[],error:null}),
      activeTeamIds.length
        ? supabase.from('team_members').select('team_id').eq('status','active').in('team_id',activeTeamIds)
        : Promise.resolve({data:[],error:null}),
    ])
    const teamAccessError = [leaderTeamsRes,invitedTeamsRes,myTeamRowsRes,myTaskRowsRes,myMemberRowsRes].find(item=>item.error)
    if (teamAccessError?.error) {
      setError(teamAccessError.error.message)
      setLoading(false)
      return
    }

    const leaderTeamRows = leaderTeamsRes.data ?? []
    const myTeamRows = myTeamRowsRes.data ?? []
    const myTaskRows = myTaskRowsRes.data ?? []
    const myMemberRows = myMemberRowsRes.data ?? []
    const invitedTeamById = new Map((invitedTeamsRes.data ?? []).map(team=>[team.id,team]))
    setInvitations(invitedMemberships.map(membership=>({
      membership,
      team:invitedTeamById.get(membership.team_id) ?? null,
    })))

    const visibleTeamRows = teamRows.filter(team => !ownTeamIds.has(team.id))
    const matchingTeamRows = [...new Map(
      [...visibleTeamRows,...leaderTeamRows].map(team=>[team.id,team])
    ).values()]

    const [reqRes, memberRes, requestRes, leaderRequestRes, publicSkillsRes, requestHistoryRes] = await Promise.all([
      matchingTeamRows.length ? supabase.from('team_required_skills').select('*').in('team_id',matchingTeamRows.map(t=>t.id)) : Promise.resolve({data:[],error:null}),
      matchingTeamRows.length ? supabase.from('team_members').select('team_id,user_id,status').in('team_id',matchingTeamRows.map(t=>t.id)).in('status',['active','invited']) : Promise.resolve({data:[],error:null}),
      visibleTeamRows.length ? supabase.from('team_join_requests').select('team_id').eq('applicant_id',id).eq('status','pending').in('team_id',visibleTeamRows.map(t=>t.id)) : Promise.resolve({data:[],error:null}),
      leaderTeamRows.length ? supabase.from('team_join_requests').select('team_id,applicant_id').eq('status','pending').in('team_id',leaderTeamRows.map(t=>t.id)) : Promise.resolve({data:[],error:null}),
      (studentsRes.data?.length ?? 0) ? supabase.from('student_skills').select('*').in('user_id',(studentsRes.data ?? []).map(p=>p.user_id)) : Promise.resolve({data:[],error:null}),
      supabase.from('team_join_requests').select('*').eq('applicant_id',id).order('created_at',{ascending:false}).limit(100),
    ])
    const relationError = [reqRes,memberRes,requestRes,leaderRequestRes,publicSkillsRes,requestHistoryRes].find(item=>item.error)
    if (relationError?.error) {
      setError(relationError.error.message)
      setLoading(false)
      return
    }

    const requestHistoryRows = requestHistoryRes.data ?? []
    const historyTeamIds = [...new Set(requestHistoryRows.map(request => request.team_id))]
    const historyTeamsRes = historyTeamIds.length
      ? await supabase.from('team_projects').select('id,name').in('id',historyTeamIds)
      : { data: [], error: null }
    // A missing team label should not hide a student's own request history.
    // Team rows can be unavailable after a project is archived or deleted.
    const historyTeamNames = new Map((historyTeamsRes.data ?? []).map(team => [team.id, team.name]))
    setMyJoinRequests(requestHistoryRows.map(request => ({
      request,
      teamName: historyTeamNames.get(request.team_id) ?? null,
    })))

    const reqs = reqRes.data ?? []
    const teamMembers = memberRes.data ?? []
    const memberCounts = new Map<string,number>()
    const activeIdsByTeam = new Map<string,string[]>()
    const invitedIdsByTeam = new Map<string,string[]>()
    for (const row of teamMembers) {
      if (row.status==='active') {
        memberCounts.set(row.team_id,(memberCounts.get(row.team_id) ?? 0)+1)
        activeIdsByTeam.set(row.team_id,[...(activeIdsByTeam.get(row.team_id) ?? []),row.user_id])
      } else if (row.status==='invited') {
        invitedIdsByTeam.set(row.team_id,[...(invitedIdsByTeam.get(row.team_id) ?? []),row.user_id])
      }
    }
    const pending = new Set((requestRes.data ?? []).map(row=>row.team_id))
    const pendingApplicantsByTeam = new Map<string,string[]>()
    for (const row of leaderRequestRes.data ?? []) {
      pendingApplicantsByTeam.set(row.team_id,[...(pendingApplicantsByTeam.get(row.team_id) ?? []),row.applicant_id])
    }
    const toCard = (team:Team):TeamCardData=>({
      team,
      requirements:reqs.filter(row=>row.team_id===team.id),
      activeMembers:memberCounts.get(team.id) ?? 0,
      memberUserIds:activeIdsByTeam.get(team.id) ?? [],
      invitedUserIds:invitedIdsByTeam.get(team.id) ?? [],
      pendingApplicantIds:pendingApplicantsByTeam.get(team.id) ?? [],
      pendingRequest:pending.has(team.id),
    })
    setTeams(visibleTeamRows.map(toCard))
    // Leaders can invite into recruiting or active projects; join requests are
    // only exposed for recruiting teams by the public discovery policy.
    setMyTeams(leaderTeamRows.map(toCard))
    setMyTeamCards(myTeamRows.map(team=>{
      const membership = ownMemberships.find(row=>row.team_id===team.id)
      const teamTasks = myTaskRows.filter(row=>row.team_id===team.id)
      return {
        team,
        memberRole: membership?.member_role==='leader' ? 'leader' : 'member',
        activeMembers: myMemberRows.filter(row=>row.team_id===team.id).length,
        pendingRequestCount: pendingApplicantsByTeam.get(team.id)?.length ?? 0,
        taskProgress: getTeamTaskProgress(teamTasks),
      }
    }))

    const alreadyAttached = new Set(teamMembers
      .filter(row=>leaderTeamIds.has(row.team_id))
      .map(row=>row.user_id))
    const publicSkills = publicSkillsRes.data ?? []
    setStudents((studentsRes.data ?? [])
      .filter(profileRow=>!alreadyAttached.has(profileRow.user_id))
      .map(profileRow=>({
        profile:profileRow,
        skills:publicSkills.filter(skill=>skill.user_id===profileRow.user_id),
      })))
    setLoading(false)
  },[supabase,requestedHackathonId])



  // The effect starts an asynchronous Supabase request; state updates occur after network responses.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  const filteredTeams = useMemo(()=>teams.filter(item=>{
    const haystack = [item.team.name,item.team.description,item.team.goal ?? '',...item.requirements.map(r=>r.skill_name)].join(' ').toLocaleLowerCase()
    return haystack.includes(search.toLocaleLowerCase())
  }),[teams,search])
  const filteredMyTeams=useMemo(()=>myTeamCards.filter(item=>{
    const haystack=[item.team.name,item.team.description,item.team.goal ?? ''].join(' ').toLocaleLowerCase()
    return haystack.includes(search.toLocaleLowerCase())
  }),[myTeamCards,search])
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
    const {data:teamId,error:rpcError}=await supabase.rpc('create_team_with_requirements',{
      p_name:teamDraft.name.trim(),
      p_description:teamDraft.description.trim(),
      p_goal:teamDraft.goal.trim(),
      p_hackathon_id:teamDraft.hackathonId || null,
      p_max_members:teamDraft.maxMembers,
      p_required_skills:selectedSkills.map(item=>({...item,skill_name:item.skill_name.trim(),role_name:item.role_name.trim() || null})),
    })
    if(rpcError) setError(rpcError.message)
    else {
      const {error:contextError}=await supabase.from('team_projects').update({
        interests:teamDraft.interests,
        availability:{slots:teamDraft.availabilitySlots},
      }).eq('id',teamId)
      setCreateOpen(false)
      setTeamDraft(emptyTeam)
      await load()
      if(contextError) setError(`Team created, but matching preferences were not saved: ${contextError.message}`)
      else setNotice('Your team has been created with you as leader.')
    }
    setBusyId('')
  }

  async function requestJoin(teamId:string,message:string){
    if(!supabase) return
    setBusyId(teamId)
    setError('')
    const {data:createdRequest,error:joinError}=await supabase.from('team_join_requests')
      .insert({
        team_id:teamId,
        applicant_id:userId,
        status:'pending',
        message:message.trim().slice(0,TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH) || null,
      })
      .select('id')
      .single()
    if(joinError) setError(joinError.code==='23505'?'A join request is already pending for this team.':joinError.message)
    else if(!createdRequest) setError('Your join request was not saved. Refresh the team list and try again.')
    else {
      setNotice('Join request submitted. The team leader will be notified, and you can track its status in My requests.')
      setJoinMessageByTeam(current => ({ ...current, [teamId]: '' }))
      await load()
    }
    setBusyId('')
  }


  async function cancelJoinRequest(requestId:string){
    if(!supabase)return
    const busyKey = `cancel-request:${requestId}`
    setBusyId(busyKey)
    setError('')
    setNotice('')
    const {data:cancelled,error:cancelError}=await supabase.from('team_join_requests')
      .update({status:'cancelled'})
      .eq('id',requestId)
      .eq('applicant_id',userId)
      .eq('status','pending')
      .select('id')
      .maybeSingle()
    if(cancelError)setError(cancelError.message)
    else if(!cancelled)setError('This request has already been reviewed or withdrawn. Refresh to see its latest status.')
    else{
      setNotice('Your join request has been withdrawn.')
      await load()
    }
    setBusyId('')
  }

  async function inviteStudent(teamId:string,candidateId:string) {
    if(!supabase) return
    const team = myTeams.find(item=>item.team.id===teamId)
    if(!team) return
    if(team.pendingApplicantIds.includes(candidateId)) {
      setError('This student already has a pending join request. Review it in the team workspace instead of sending a separate invitation.')
      return
    }
    const busyKey = `invite:${teamId}:${candidateId}`
    setBusyId(busyKey)
    setError('')
    setNotice('')

    const existing = await supabase.from('team_members')
      .select('status')
      .eq('team_id',teamId)
      .eq('user_id',candidateId)
      .maybeSingle()

    if(existing.error) {
      setError(existing.error.message)
      setBusyId('')
      return
    }
    if(existing.data?.status==='active') {
      setError('This student is already a team member.')
      setBusyId('')
      return
    }
    if(existing.data?.status==='invited') {
      setError('An invitation is already pending for this student.')
      setBusyId('')
      return
    }
    if(team.activeMembers + team.invitedUserIds.length >= team.team.max_members) {
      setError('This team has no remaining seats for another invitation.')
      setBusyId('')
      return
    }

    const write = existing.data
      ? await supabase.from('team_members').update({member_role:'member',status:'invited',joined_at:null})
          .eq('team_id',teamId).eq('user_id',candidateId).select('team_id,user_id').maybeSingle()
      : await supabase.from('team_members').insert({team_id:teamId,user_id:candidateId,member_role:'member',status:'invited'})
          .select('team_id,user_id').single()
    if(write.error) setError(write.error.message)
    else if(!write.data) setError('The invitation was not saved. Your team role or membership may have changed; refresh and try again.')
    else {
      setNotice('Invitation sent. The student will find it in Teams → Invitations and in notifications.')
      await load()
    }
    setBusyId('')
  }

  async function respondToInvitation(teamId:string,accept:boolean) {
    if(!supabase) return
    setBusyId(`respond:${teamId}`)
    setError('')
    setNotice('')
    const {data:responseOk,error:responseError}=await supabase.rpc('respond_to_team_invite',{
      p_team_id:teamId,
      p_accept:accept,
    })
    if(responseError) setError(responseError.message)
    else if(responseOk!==true) setError('The invitation response was not confirmed. Refresh your invitations and try again.')
    else {
      setNotice(accept?'Invitation accepted. You are now on the team.':'Invitation declined.')
      if(accept) window.location.assign(`/workspace/${teamId}`)
      else await load()
    }
    setBusyId('')
  }



  return (
    <section className="cnx-page-shell cnx-feature-page cnx-team-finder mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="cnx-hero-panel cnx-feature-hero flex flex-wrap items-end justify-between gap-5 p-6 sm:p-8 lg:p-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Match • Team • Build</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033] sm:text-4xl">Find your people</h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#65738B]">Discover student teams recruiting for real projects, or find opted-in students based on skills, interests and roles. Matches explain the evidence they use.</p>
          <Link to="/skill-gaps" className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[#D9DDF4] bg-white/85 px-4 py-2.5 text-sm font-semibold text-[#575ED4] shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"><Sparkles className="h-4 w-4"/> Skill gap analysis <ArrowRight className="h-4 w-4"/></Link>
        </div>
        <button onClick={()=>setCreateOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white shadow-sm hover:bg-[#3556d8]"><Plus className="h-4 w-4"/> Create a team</button>
      </div>
      <div className="cnx-summary-grid mt-6 grid gap-3 sm:grid-cols-3">
        <article className="cnx-summary-card cnx-glass-card flex items-center gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><Users className="h-5 w-5"/></span>
          <div><p className="text-2xl font-semibold tabular-nums text-[#172033]">{myTeams.length}</p><p className="text-xs font-semibold text-[#344158]">Teams you lead</p><p className="text-[11px] text-[#8995A9]">Recruiting projects</p></div>
        </article>
        <article className="cnx-glass-card flex items-center gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F1F4FF] text-[#5968D9]"><Sparkles className="h-5 w-5"/></span>
          <div><p className="text-2xl font-semibold tabular-nums text-[#172033]">{students.length}</p><p className="text-xs font-semibold text-[#344158]">Opted-in teammates</p><p className="text-[11px] text-[#8995A9]">Discoverable profiles</p></div>
        </article>
        <article className="cnx-glass-card flex items-center gap-3 rounded-2xl border border-[#E5EAF2] bg-white p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F0FDF4] text-[#16835D]"><Check className="h-5 w-5"/></span>
          <div><p className="text-2xl font-semibold tabular-nums text-[#172033]">{invitations.length}</p><p className="text-xs font-semibold text-[#344158]">Pending invitations</p><p className="text-[11px] text-[#8995A9]">Waiting for your response</p></div>
        </article>
      </div>
      {error?<div role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle className="mr-2 inline h-4 w-4"/>{error}</div>:null}
      {notice?<div role="status" aria-live="polite" className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800"><Check className="mr-2 inline h-4 w-4"/>{notice}</div>:null}

      <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="cnx-segmented-tabs inline-flex flex-wrap rounded-xl border border-[#E5EAF2] bg-white p-1">
          <button onClick={()=>setTab('teams')} className={tab==='teams'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}><Users className="mr-2 inline h-4 w-4"/> Teams</button>
          <button onClick={()=>setTab('my-teams')} className={tab==='my-teams'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}><ListChecks className="mr-2 inline h-4 w-4"/> My teams ({myTeamCards.length})</button>
          <button onClick={()=>setTab('students')} className={tab==='students'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}><Sparkles className="mr-2 inline h-4 w-4"/> Teammates</button>
          <button onClick={()=>setTab('invitations')} className={tab==='invitations'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}>Invitations ({invitations.length})</button>
          <button onClick={()=>setTab('my-requests')} className={tab==='my-requests'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm font-semibold text-[#65738B]'}>My requests ({myJoinRequests.filter(item=>item.request.status==='pending').length})</button>
        </div>
        <label className="cnx-feature-search relative block w-full sm:max-w-sm"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search skills, projects or roles" className="w-full rounded-xl border border-[#DCE3EF] bg-white py-3 pl-9 pr-3 text-sm outline-none focus:border-[#4263EB]"/></label>
      </div>

      {!loading && tab==='teams' ? (
        <div className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredTeams.length ? filteredTeams.map(item=>{
            const gaps=analyseSkillGaps(item.requirements.map(toRequirement),[])
            return <article key={item.team.id} className="cnx-feature-card cnx-team-card cnx-glass-card cnx-card-3d rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
              <div className="flex items-start justify-between gap-4"><span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold capitalize text-[#4263EB]">{item.team.status}</span><span className="text-xs text-[#8995A9]">{item.activeMembers}/{item.team.max_members} members</span></div>
              <h2 className="mt-4 text-xl font-semibold text-[#172033]">{item.team.name}</h2>
              <p className="mt-2 min-h-12 text-sm leading-6 text-[#65738B]">{item.team.description || item.team.goal || 'The team is recruiting for a hackathon project.'}</p>
              <div className="mt-4 flex flex-wrap gap-2">{item.requirements.slice(0,6).map(req=><span key={req.id} className="rounded-lg bg-[#F2F5FA] px-2.5 py-1 text-xs text-[#47556B]">{req.skill_name}</span>)}</div>
              {gaps.length?<p className="mt-4 text-xs text-[#9A6410]">{gaps.length} requested skill area(s) · coverage is shown after members share their skills</p>:null}
              <label className="mt-5 block">
                <span className="mb-1.5 block text-xs font-semibold text-[#47556B]">Note to the team leader (optional)</span>
                <textarea
                  rows={2}
                  maxLength={TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH}
                  value={joinMessageByTeam[item.team.id] ?? ''}
                  onChange={event=>setJoinMessageByTeam(current=>({...current,[item.team.id]:event.target.value}))}
                  placeholder="Introduce yourself or explain how you could contribute."
                  aria-label={`Optional introduction for ${item.team.name}`}
                  className="w-full resize-y rounded-xl border border-[#DCE3EF] bg-white px-3 py-2.5 text-xs text-[#344158] outline-none placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10"
                />
                <span className="mt-1 block text-right text-[10px] text-[#8995A9]">{(joinMessageByTeam[item.team.id] ?? '').length}/{TEAM_JOIN_REQUEST_MESSAGE_MAX_LENGTH}</span>
              </label>
              <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#EEF1F6] pt-4">
                <span className="text-xs text-[#8995A9]"><Clock3 className="mr-1 inline h-3.5 w-3.5"/> {new Date(item.team.created_at).toLocaleDateString()}</span>
                <button disabled={item.pendingRequest||busyId===item.team.id} onClick={()=>void requestJoin(item.team.id,joinMessageByTeam[item.team.id] ?? '')} className="rounded-xl bg-[#172033] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{item.pendingRequest?'Request pending':busyId===item.team.id?'Sending…':'Request to join'}</button>
              </div>
            </article>
          }):<Empty title="No recruiting teams yet" description="There are no public recruiting teams to show. Create one for your project, or check back after students publish their teams."/>}
        </div>
      ):null}

      {!loading && tab==='my-teams' ? (
        <section className="mt-6" aria-labelledby="my-teams-title">
          <div className="mb-5">
            <h2 id="my-teams-title" className="text-xl font-semibold text-[#172033]">Your team task bars</h2>
            <p className="mt-1 text-sm text-[#65738B]">Track shared work across every team you have joined or created.</p>
          </div>
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {filteredMyTeams.length ? filteredMyTeams.map(item=>{
              const {total,completed,percent}=item.taskProgress
              return <article key={item.team.id} className="cnx-feature-card cnx-glass-card rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold capitalize text-[#4263EB]">{item.team.status}</span>
                  <span className="text-xs font-semibold text-[#65738B]">{item.memberRole==='leader'?'Team leader':'Team member'}</span>
                </div>
                <h3 className="mt-4 text-lg font-semibold text-[#172033]">{item.team.name}</h3>
                <p className="mt-2 min-h-10 text-sm leading-6 text-[#65738B]">{item.team.description || item.team.goal || 'Your shared project workspace.'}</p>
                <div className="mt-5 rounded-2xl border border-[#E8EDF5] bg-[#F8FAFD] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold uppercase tracking-wide text-[#65738B]">Task progress</span>
                    <span className="text-sm font-bold tabular-nums text-[#365DE8]">{percent}%</span>
                  </div>
                  <div role="progressbar" aria-label={`${item.team.name} task progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-3 h-2.5 overflow-hidden rounded-full bg-[#E5EAF3]">
                    <div className="h-full rounded-full bg-gradient-to-r from-[#4263EB] to-[#7466E8] transition-[width] duration-500" style={{width:`${percent}%`}} />
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-[#65738B]">
                    <span>{completed} of {total} tasks complete</span>
                    <span>{total-completed} remaining</span>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF1F6] pt-4">
                  <span className="text-xs text-[#8995A9]"><Users className="mr-1 inline h-3.5 w-3.5"/>{item.activeMembers} active members</span>
                  <div className="flex flex-wrap gap-2">
                    {item.memberRole === 'leader' && item.pendingRequestCount > 0 ? (
                      <Link to={'/workspace/' + item.team.id + '#join-requests'} className="inline-flex items-center rounded-xl border border-[#C9D4FF] bg-[#F2F5FF] px-3 py-2.5 text-xs font-semibold text-[#3654C7] hover:bg-[#E9EEFF]">
                        Review requests ({item.pendingRequestCount})
                      </Link>
                    ) : null}
                    <Link to={'/workspace/' + item.team.id + '#task-board'} className="inline-flex items-center gap-1.5 rounded-xl bg-[#172033] px-3.5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#30415F]"><ListChecks className="h-3.5 w-3.5"/> Open tasks</Link>
                  </div>
                </div>
              </article>
            }) : <Empty title="No joined teams yet" description="Accept a team invitation or request to join a recruiting team. Your shared task bars will appear here once you are an active member."/>}
          </div>
        </section>
      ):null}

      {!loading && tab==='students' ? (
        <div className="mt-6 space-y-7">
          {myTeams.length===0 ? <Empty title="Create a recruiting team first" description="The teammate matcher compares opted-in student profiles against teams you lead. Create a team and list the skills and roles you need to discover relevant teammates."/> : null}
          {filteredStudents.length && myTeams.length ? filteredStudents.map(student=>{
            const candidate=toCandidate(student)
            const matches=myTeams.map(item=>{
              const requirements=item.requirements.map(toRequirement)
              const result=matchCandidates([candidate],requirements,{
                interests:item.team.interests ?? [],
                availability:item.team.availability as Record<string,unknown>,
              })[0]
              const gaps=analyseSkillGaps(requirements,[candidate.skills??[]])
              return {item,result,gaps}
            }).sort((a,b)=>b.result.score-a.result.score)
            return <article key={student.profile.user_id} className="cnx-glass-card cnx-card-3d rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div><h2 className="text-lg font-semibold text-[#172033]">{student.profile.display_name}</h2><p className="mt-1 text-xs text-[#65738B]">{student.profile.branch??'Branch not shared'} • {student.profile.college??'College not shared'}</p><p className="mt-2 text-xs text-[#8995A9]">{student.profile.interests.length?student.profile.interests.join(' · '):'Interests not shared'} · {student.profile.preferred_roles.length?student.profile.preferred_roles.join(' · '):'Preferred roles not shared'}</p></div>
                <span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">Opted-in profile</span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">{student.skills.length?student.skills.map(skill=><span key={skill.id} className="rounded-lg bg-[#F2F5FA] px-2.5 py-1 text-xs text-[#47556B]">{skill.skill_name} · {skill.proficiency}/5</span>):<span className="text-xs text-[#8995A9]">No skills shared yet</span>}</div>
              <div className="mt-5 border-t border-[#EEF1F6] pt-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#8995A9]">Team recommendations · based on shared profile data</p>
                {matches.slice(0,3).map(({item,result,gaps})=><div key={item.team.id} className="cnx-match-insight mt-3 rounded-2xl bg-[#F7F9FC] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-[#172033]">{item.team.name}</h3><p className="mt-1 text-xs text-[#65738B]">{item.activeMembers}/{item.team.max_members} active members · {item.team.status}</p></div><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[#EAF0FF] px-3 py-1 text-xs font-bold text-[#3653C9]">{result.score}% overall fit</span><span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#4263EB]">{result.factors.skillFit === null ? 'Skills not yet assessed' : result.factors.skillFit >= 0.75 ? 'Strong skill coverage' : result.factors.skillFit >= 0.4 ? 'Some skill coverage' : 'Skill gaps to develop'}</span></div></div>
                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#E5EAF3]"><div className="h-full rounded-full bg-[#4263EB] transition-all" style={{width: result.score + '%'}} /></div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {result.factors.skillFit !== null ? <span className="rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-[#53617A]">Skills {Math.round(result.factors.skillFit * 100)}%</span> : null}
                    {result.factors.interestFit !== null ? <span className="rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-[#53617A]">Interests {Math.round(result.factors.interestFit * 100)}%</span> : null}
                    {result.factors.availabilityFit !== null ? <span className="rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-[#53617A]">Availability {Math.round(result.factors.availabilityFit * 100)}%</span> : null}
                    {result.factors.roleFit !== null ? <span className="rounded-lg bg-white px-2 py-1 text-[10px] font-semibold text-[#53617A]">Roles {Math.round(result.factors.roleFit * 100)}%</span> : null}
                    <span className="rounded-lg bg-white px-2 py-1 text-[10px] font-medium text-[#8995A9]">{result.contributingFactors}/4 signals available</span>
                  </div>
                  <details className="mt-3 rounded-xl border border-[#E3E9F1] bg-white">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2.5 text-xs font-semibold text-[#344158]">
                      <span>Why this match score?</span>
                      <span className="font-medium text-[#8995A9]">{result.contributingFactors} of 4 signals</span>
                    </summary>
                    <div className="space-y-3 border-t border-[#EEF1F6] px-3 py-3">
                      {([
                        ['Technical skills', result.factors.skillFit],
                        ['Shared interests', result.factors.interestFit],
                        ['Availability', result.factors.availabilityFit],
                        ['Preferred roles', result.factors.roleFit],
                      ] as const).filter(([, value]) => value !== null).map(([label, value]) => (
                        <div key={label}>
                          <div className="mb-1 flex items-center justify-between gap-3 text-[11px]">
                            <span className="font-medium text-[#53617A]">{label}</span>
                            <span className="font-semibold tabular-nums text-[#344158]">{Math.round((value ?? 0) * 100)}%</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-[#E9EEF6]">
                            <div className="h-full rounded-full bg-gradient-to-r from-[#4263EB] to-[#7466E8]" style={{ width: `${Math.max(0, Math.min(100, (value ?? 0) * 100))}%` }} />
                          </div>
                        </div>
                      ))}
                      <p className="text-[11px] leading-5 text-[#8995A9]">Only information shared in the profile contributes to the score. Unknown signals are excluded rather than treated as a mismatch.</p>
                    </div>
                  </details>
                  <div className="mt-3 flex flex-wrap gap-2">{gaps.filter(g=>!g.covered).map(gap=><span key={gap.skillName} className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">Development area: {gap.skillName}</span>)}{gaps.length===0?<span className="text-xs text-[#8995A9]">No skill requirements defined</span>:null}</div>
                  <div className="mt-3 space-y-1">{result.explanations.map(line=><p key={line} className="text-xs leading-5 text-[#65738B]">• {line}</p>)}</div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      disabled={busyId===`invite:${item.team.id}:${student.profile.user_id}` || item.memberUserIds.includes(student.profile.user_id) || item.invitedUserIds.includes(student.profile.user_id) || item.activeMembers+item.invitedUserIds.length>=item.team.max_members || item.pendingApplicantIds.includes(student.profile.user_id)}
                      onClick={()=>void inviteStudent(item.team.id,student.profile.user_id)}
                      className="rounded-xl bg-[#172033] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
                    >{item.memberUserIds.includes(student.profile.user_id)?'Already a member':item.invitedUserIds.includes(student.profile.user_id)?'Invitation pending':item.pendingApplicantIds.includes(student.profile.user_id)?'Join request to review':item.activeMembers+item.invitedUserIds.length>=item.team.max_members?'Team full':busyId===`invite:${item.team.id}:${student.profile.user_id}`?'Sending…':'Invite to team'}</button>
                    <Link to={`/workspace/${item.team.id}`} className="text-xs font-semibold text-[#4263EB]">Open workspace</Link>
                  </div>
                </div>)}
              </div>
            </article>
          }):null}
          {!filteredStudents.length && myTeams.length ? <Empty title="No matching student profiles yet" description="Only students who opt in to discovery appear. Add the skills and role requirements to your team so matching can explain fit."/> : null}
        </div>
      ):null}


      {!loading && tab==='my-requests' ? (
        <section className="mt-6 space-y-4" aria-labelledby="my-join-requests-title">
          <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
            <h2 id="my-join-requests-title" className="text-xl font-semibold text-[#172033]">Your join requests</h2>
            <p className="mt-1 text-sm leading-6 text-[#65738B]">Track applications you have sent to recruiting teams. You can withdraw a request while it is still pending. Leaders' decisions also appear in Notifications.</p>
          </div>
          {myJoinRequests.length ? myJoinRequests.map(({request,teamName})=>(
            <article key={request.id} className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-semibold text-[#172033]">{teamName ?? 'Team details no longer available'}</h3>
                  <p className="mt-1 text-xs text-[#8995A9]">Sent {new Date(request.created_at).toLocaleString()}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${getTeamJoinRequestStatusClassName(request.status)}`}>{getTeamJoinRequestStatusLabel(request.status)}</span>
              </div>
              {request.message ? <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[#F7F9FC] p-3 text-sm leading-6 text-[#47556B]">{request.message}</p> : <p className="mt-3 text-xs text-[#8995A9]">No introduction message was added.</p>}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF1F6] pt-4">
                {request.status==='accepted' ? <Link to={`/workspace/${request.team_id}`} className="text-xs font-semibold text-[#4263EB]">Open team workspace</Link> : <span className="text-xs text-[#8995A9]">{request.status==='pending'?'Waiting for the team leader to review.':request.status==='rejected'?'You can apply again if the team is still recruiting.':'This request is closed.'}</span>}
                {canWithdrawTeamJoinRequest(request.status) ? <button type="button" disabled={busyId===`cancel-request:${request.id}`} onClick={()=>void cancelJoinRequest(request.id)} className="rounded-xl border border-[#DCE3EF] px-4 py-2.5 text-xs font-semibold text-[#47556B] disabled:opacity-50">{busyId===`cancel-request:${request.id}`?'Withdrawing…':'Withdraw request'}</button> : null}
              </div>
            </article>
          )) : <Empty title="No join requests yet" description="Request to join a recruiting team and your applications will appear here. You can include a short introduction for the team leader."/>}
        </section>
      ) : null}

      {!loading && tab==='invitations' ? (
        <div className="mt-6 space-y-4">
          {invitations.length ? invitations.map(({membership,team})=>(
            <article key={membership.team_id} className="cnx-invitation-card rounded-2xl border border-[#E5EAF2] bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div><h2 className="font-semibold text-[#172033]">{team?.name??'Team invitation'}</h2><p className="mt-1 text-sm text-[#65738B]">{team?.description??'You have been invited to join a Code Nexus team.'}</p><p className="mt-2 text-xs text-[#8995A9]">Review the team details before accepting.</p></div>
                <div className="flex gap-2">
                  <button disabled={busyId===`respond:${membership.team_id}`} onClick={()=>void respondToInvitation(membership.team_id,false)} className="rounded-xl border border-[#DCE3EF] px-4 py-2.5 text-xs font-semibold text-[#65738B] disabled:opacity-50">Decline</button>
                  <button disabled={busyId===`respond:${membership.team_id}`} onClick={()=>void respondToInvitation(membership.team_id,true)} className="rounded-xl bg-[#4263EB] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Accept invitation</button>
                </div>
              </div>
            </article>
          )):<Empty title="No pending invitations" description="Invitations from teams you are eligible to join will appear here. You can also send join requests from the Teams tab."/>}
        </div>
      ):null}

      {loading?<div className="mt-7 grid gap-5 md:grid-cols-2 xl:grid-cols-3">{[1,2,3].map(item=><div key={item} className="h-64 animate-pulse rounded-3xl bg-[#E9EEF6]"/>)}</div>:null}

      {createOpen?<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0E1728]/55 p-4 sm:p-8"><div role="dialog" aria-modal="true" aria-labelledby="create-team-title" className="my-6 w-full max-w-2xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="flex items-start justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#4263EB]">Start collaborating</p><h2 id="create-team-title" className="mt-2 text-2xl font-semibold">Create your team</h2></div><button onClick={()=>setCreateOpen(false)} aria-label="Close create team" className="rounded-lg p-2 text-[#65738B] hover:bg-[#F2F5FA]">✕</button></div>
        <form onSubmit={createTeam} className="mt-6 space-y-4">
          <Field label="Team name"><input required minLength={2} maxLength={100} value={teamDraft.name} onChange={e=>setTeamDraft(s=>({...s,name:e.target.value}))} className={inputClass}/></Field>
          <Field label="Project description"><textarea maxLength={1200} rows={3} value={teamDraft.description} onChange={e=>setTeamDraft(s=>({...s,description:e.target.value}))} className={inputClass}/></Field>
          <Field label="Project goal"><input maxLength={1200} value={teamDraft.goal} onChange={e=>setTeamDraft(s=>({...s,goal:e.target.value}))} className={inputClass}/></Field>
          <Field label="Team interests (comma separated)"><input value={teamDraft.interests.join(', ')} onChange={e=>setTeamDraft(s=>({...s,interests:parseList(e.target.value)}))} placeholder="AI, healthcare, sustainability" className={inputClass}/></Field>
          <Field label="Collaboration availability (comma separated)"><input value={teamDraft.availabilitySlots.join(', ')} onChange={e=>setTeamDraft(s=>({...s,availabilitySlots:parseList(e.target.value)}))} placeholder="Weekends, evenings, weekdays" className={inputClass}/></Field>
          <div className="grid gap-4 sm:grid-cols-2"><Field label="Hackathon"><select value={teamDraft.hackathonId} onChange={e=>setTeamDraft(s=>({...s,hackathonId:e.target.value}))} className={inputClass}><option value="">Independent project</option>{hackathons.map(h=><option key={h.id} value={h.id}>{h.title}</option>)}</select></Field><Field label="Maximum members"><select value={teamDraft.maxMembers} onChange={e=>setTeamDraft(s=>({...s,maxMembers:Number(e.target.value)}))} className={inputClass}>{[2,3,4,5,6,7,8,9,10].map(n=><option key={n} value={n}>{n}</option>)}</select></Field></div>
          <div><div className="mb-2 text-sm font-semibold">Required skills and roles</div>{teamDraft.skills.map((skill,index)=><div key={index} className="mb-3 grid gap-2 rounded-xl border border-[#E5EAF2] p-3 sm:grid-cols-[1fr_100px_1fr]"><input aria-label="Skill name" placeholder="React, Python, Figma…" value={skill.skill_name} onChange={e=>setTeamDraft(s=>({...s,skills:s.skills.map((item,i)=>i===index?{...item,skill_name:e.target.value}:item)}))} className={inputClass}/><select aria-label="Importance" value={skill.importance} onChange={e=>setTeamDraft(s=>({...s,skills:s.skills.map((item,i)=>i===index?{...item,importance:e.target.value as 'required'|'preferred'}:item)}))} className={inputClass}><option value="required">Required</option><option value="preferred">Preferred</option></select><input aria-label="Role" placeholder="Role, e.g. frontend" value={skill.role_name} onChange={e=>setTeamDraft(s=>({...s,skills:s.skills.map((item,i)=>i===index?{...item,role_name:e.target.value}:item)}))} className={inputClass}/></div>)}<button type="button" onClick={()=>setTeamDraft(s=>({...s,skills:[...s.skills,{skill_name:'',min_proficiency:2,importance:'required',role_name:''}]}))} className="text-xs font-semibold text-[#4263EB]">+ Add another skill</button></div>
          <div className="flex justify-end gap-3 pt-3"><button type="button" onClick={()=>setCreateOpen(false)} className="rounded-xl border border-[#DCE3EF] px-4 py-2.5 text-sm font-semibold">Cancel</button><button disabled={busyId==='create'} className="rounded-xl bg-[#4263EB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busyId==='create'?'Creating…':'Create team'}</button></div>
        </form>
      </div></div>:null}
    </section>
  )
}

function parseList(value:string):string[]{return [...new Set(value.split(',').map(item=>item.trim()).filter(Boolean))].slice(0,20)}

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
