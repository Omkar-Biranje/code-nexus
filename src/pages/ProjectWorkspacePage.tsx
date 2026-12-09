import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { AlertCircle, ArrowLeft, CalendarDays, Check, Plus, UserRound, Users, Sparkles, Search, SlidersHorizontal, X, CalendarClock } from 'lucide-react'
import { analyseSkillGaps, filterSkillsVisibleToViewer, type SkillGap } from '../lib/matching'
import { filterProjectTasks } from '../lib/taskManager'
import { getSupabaseClient } from '../lib/supabase'
import type { Tables } from '../types/database'

type Team = Tables<'team_projects'>
type Member = Tables<'team_members'>
type Profile = Tables<'student_profiles'>
type Task = Tables<'project_tasks'>
type Comment = Tables<'task_comments'>
type JoinRequest = Tables<'team_join_requests'>
type Requirement = Tables<'team_required_skills'>
type Status = 'todo' | 'in_progress' | 'blocked' | 'done'
type Priority = 'low' | 'medium' | 'high' | 'urgent'

const columns: Array<{status:Status;label:string}> = [
  {status:'todo',label:'To do'},
  {status:'in_progress',label:'In progress'},
  {status:'blocked',label:'Blocked'},
  {status:'done',label:'Done'},
]

const blankTask={title:'',description:'',owner_user_id:'',priority:'medium' as Priority,due_at:''}
const blankRequirement={skill_name:'',min_proficiency:3,importance:'required' as 'required'|'preferred',role_name:''}

function ProjectWorkspacePage(){
  const {projectId=''}=useParams()
  const supabase=getSupabaseClient()
  const [team,setTeam]=useState<Team|null>(null)
  const [members,setMembers]=useState<Array<{member:Member;profile:Profile|null}>>([])
  const [tasks,setTasks]=useState<Task[]>([])
  const [comments,setComments]=useState<Comment[]>([])
  const [joinRequests,setJoinRequests]=useState<Array<{request:JoinRequest;profile:Profile|null}>>([])
  const [skillGaps,setSkillGaps]=useState<SkillGap[]>([])
  const [requirements,setRequirements]=useState<Requirement[]>([])
  const [requirementDraft,setRequirementDraft]=useState(blankRequirement)
  const [hiddenSkillMembers,setHiddenSkillMembers]=useState(0)
  const [teamSettingsOpen,setTeamSettingsOpen]=useState(false)
  const [userId,setUserId]=useState('')
  const [selectedTask,setSelectedTask]=useState('')
  const [commentDraft,setCommentDraft]=useState('')
  const [taskDraft,setTaskDraft]=useState(blankTask)
  const [editingTaskId,setEditingTaskId]=useState('')
  const [createOpen,setCreateOpen]=useState(false)
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [connection,setConnection]=useState<'connecting'|'live'|'fallback'>('connecting')
  const [now,setNow]=useState(()=>new Date())
  const [taskSearch,setTaskSearch]=useState('')
  const [taskPriority,setTaskPriority]=useState<'all'|Priority>('all')
  const [assigneeFilter,setAssigneeFilter]=useState('all')
  const [taskScope,setTaskScope]=useState<'team'|'mine'>('team')
  const [taskSort,setTaskSort]=useState<'due'|'priority'|'newest'>('due')

  const loadComments=useCallback(async(taskId:string)=>{
    if(!supabase||!taskId){setComments([]);return}
    const {data,error:commentError}=await supabase.from('task_comments').select('*').eq('task_id',taskId).order('created_at',{ascending:true})
    if(commentError){setError(commentError.message);return}
    setComments(data??[])
  },[supabase])

  const load=useCallback(async()=>{
    if(!supabase){setError('Supabase is not configured.');setLoading(false);return}
    setError('')
    const [{data:auth},{data:teamRow,error:teamError}]=await Promise.all([
      supabase.auth.getUser(),
      supabase.from('team_projects').select('*').eq('id',projectId).maybeSingle(),
    ])
    if(!auth.user){setError('Sign in to open this workspace.');setLoading(false);return}
    setUserId(auth.user.id)
    if(teamError){setError(teamError.message);setLoading(false);return}
    if(!teamRow){setError('This team does not exist or you do not have access to it.');setLoading(false);return}

    const [memberRes,taskRes,requirementsRes,requestsRes]=await Promise.all([
      supabase.from('team_members').select('*').eq('team_id',projectId).eq('status','active'),
      supabase.from('project_tasks').select('*').eq('team_id',projectId).order('position',{ascending:true}).order('created_at',{ascending:true}),
      supabase.from('team_required_skills').select('*').eq('team_id',projectId),
      supabase.from('team_join_requests').select('*').eq('team_id',projectId).eq('status','pending').order('created_at',{ascending:true}),
    ])
    const failed=[memberRes,taskRes,requirementsRes,requestsRes].find(item=>item.error)
    if(failed?.error){setError(failed.error.message);setLoading(false);return}
    const memberRows=memberRes.data??[]
    const memberIds=memberRows.map(member=>member.user_id)
    const profileRes=memberIds.length
      ? await supabase.from('student_profiles').select('*').in('user_id',memberIds)
      : {data:[],error:null}
    if(profileRes.error){setError(profileRes.error.message);setLoading(false);return}
    const discoverableMembers=(profileRes.data??[]).filter(profile=>profile.discoverable).map(profile=>profile.user_id)
    const membersWithPrivateSkills=memberIds.filter(id=>!discoverableMembers.includes(id)&&id!==auth.user.id)
    const visibleMemberIds=[...new Set([auth.user.id,...discoverableMembers])]
    const [skillsRes,requestProfilesRes]=await Promise.all([
      visibleMemberIds.length ? supabase.from('student_skills').select('*').in('user_id',visibleMemberIds) : Promise.resolve({data:[],error:null}),
      (requestsRes.data??[]).length ? supabase.from('student_profiles').select('*').in('user_id',(requestsRes.data??[]).map(request=>request.applicant_id)) : Promise.resolve({data:[],error:null}),
    ])
    if(skillsRes.error||requestProfilesRes.error){setError(skillsRes.error?.message??requestProfilesRes.error?.message??'Unable to load team skill information.');setLoading(false);return}
    const visibleSkills=filterSkillsVisibleToViewer(skillsRes.data??[],discoverableMembers,auth.user.id)
    const calculatedGaps=analyseSkillGaps((requirementsRes.data??[]).map(row=>({skill_name:row.skill_name,min_proficiency:row.min_proficiency,importance:row.importance==='preferred'?'preferred' as const:'required' as const,role_name:row.role_name})),memberIds.map(id=>visibleSkills.filter(skill=>skill.user_id===id).map(skill=>({skill_name:skill.skill_name,proficiency:skill.proficiency}))))
    setSkillGaps(calculatedGaps)
    setRequirements(requirementsRes.data??[])
    setHiddenSkillMembers(membersWithPrivateSkills.length)
    setJoinRequests((requestsRes.data??[]).map(request=>({request,profile:(requestProfilesRes.data??[]).find(profile=>profile.user_id===request.applicant_id)??null})))
    setTeam(teamRow)
    setMembers(memberRows.map(member=>({member,profile:(profileRes.data??[]).find(profile=>profile.user_id===member.user_id)??null})))
    setTasks(taskRes.data??[])
    if(selectedTask && !(taskRes.data??[]).some(task=>task.id===selectedTask)) setSelectedTask('')
    setLoading(false)
  },[supabase,projectId,selectedTask])



  // The effect starts an asynchronous Supabase request; state updates occur after network responses.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{void load()},[load])

  // Load the selected task's discussion on selection and clear it when no task is selected.
  useEffect(()=>{
    if(selectedTask) void loadComments(selectedTask)
    else setComments([])
  },[selectedTask,loadComments])

  useEffect(()=>{
    if(!supabase||!projectId)return
    const channel=supabase.channel(`team-workspace-${projectId}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'project_tasks',filter:`team_id=eq.${projectId}`},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'team_members',filter:`team_id=eq.${projectId}`},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'task_comments'},payload=>{
        const changed=(payload.eventType==='DELETE'?payload.old:payload.new) as {task_id?:string}
        if(selectedTask && changed.task_id===selectedTask) void loadComments(selectedTask)
      })
      .subscribe(status=>setConnection(status==='SUBSCRIBED'?'live':status==='CHANNEL_ERROR'||status==='TIMED_OUT'?'fallback':'connecting'))
    return()=>{void supabase.removeChannel(channel)}
  },[supabase,projectId,load,selectedTask,loadComments])





  useEffect(()=>{const timer=window.setInterval(()=>setNow(new Date()),60000);return()=>window.clearInterval(timer)},[])

  const progress=useMemo(()=>{
    if(!tasks.length)return 0
    return Math.round(tasks.filter(task=>task.status==='done').length/tasks.length*100)
  },[tasks])
  const overdue=useMemo(()=>tasks.filter(task=>task.status!=='done'&&task.due_at&&new Date(task.due_at).getTime()<now.getTime()).length,[tasks,now])

  const isLeader=members.some(item=>item.member.user_id===userId&&item.member.member_role==='leader')

  async function addSkillRequirement(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!isLeader)return
    const skillName=requirementDraft.skill_name.trim().replace(/\\s+/g,' ')
    if(!skillName){setError('Enter a skill name.');return}
    if(requirements.some(item=>item.skill_name.trim().toLocaleLowerCase()===skillName.toLocaleLowerCase())){
      setError('That skill is already a requirement for this team.')
      return
    }
    setBusy(true);setError('');setNotice('')
    const {error:insertError}=await supabase.from('team_required_skills').insert({
      team_id:projectId,
      skill_name:skillName,
      min_proficiency:requirementDraft.min_proficiency,
      importance:requirementDraft.importance,
      role_name:requirementDraft.role_name.trim()||null,
    })
    if(insertError)setError(insertError.message)
    else{
      setRequirementDraft(blankRequirement)
      setNotice('Skill requirement added. Team coverage has been recalculated.')
      await load()
    }
    setBusy(false)
  }

  async function removeSkillRequirement(requirementId:string){
    if(!supabase||!isLeader)return
    setBusy(true);setError('');setNotice('')
    const {error:deleteError}=await supabase.from('team_required_skills').delete().eq('id',requirementId).eq('team_id',projectId)
    if(deleteError)setError(deleteError.message)
    else{setNotice('Skill requirement removed.');await load()}
    setBusy(false)
  }
  const filteredTasks=useMemo(()=>filterProjectTasks(tasks,{
    query:taskSearch,
    priority:taskPriority,
    assigneeId:assigneeFilter,
    onlyMine:taskScope==='mine',
    sortBy:taskSort,
  },userId),[tasks,taskSearch,taskPriority,assigneeFilter,taskScope,taskSort,userId])
  const hasActiveTaskFilters=Boolean(taskSearch.trim()||taskPriority!=='all'||assigneeFilter!=='all'||taskScope!=='team'||taskSort!=='due')


  async function updateMemberRole(targetUserId:string,role:'leader'|'member'){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    const {error:roleError}=await supabase.rpc('update_team_member_role',{p_team_id:projectId,p_user_id:targetUserId,p_role:role})
    if(roleError)setError(roleError.message)
    else{setNotice('Team role updated.');await load()}
    setBusy(false)
  }

  async function transferLeadership(targetUserId:string){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    const {error:transferError}=await supabase.rpc('transfer_team_leadership',{p_team_id:projectId,p_new_leader:targetUserId})
    if(transferError)setError(transferError.message)
    else{setNotice('Team leadership transferred.');await load()}
    setBusy(false)
  }

  async function removeMember(targetUserId:string){
    if(!supabase||targetUserId===userId)return
    setBusy(true);setError('');setNotice('')
    const {error:removeError}=await supabase.from('team_members').delete().eq('team_id',projectId).eq('user_id',targetUserId)
    if(removeError)setError(removeError.message)
    else{setNotice('Member removed from the team.');await load()}
    setBusy(false)
  }

  async function leaveTeam(){
    if(!supabase)return
    if(isLeader){setError('Transfer leadership before leaving the team.');return}
    setBusy(true);setError('');setNotice('')
    const {error:leaveError}=await supabase.from('team_members').update({status:'left'}).eq('team_id',projectId).eq('user_id',userId)
    if(leaveError)setError(leaveError.message)
    else{window.location.assign('/teams')}
    setBusy(false)
  }

  async function saveTeamSettings(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!team)return
    setBusy(true);setError('');setNotice('')
    const form=new FormData(event.currentTarget)
    const {error:saveError}=await supabase.from('team_projects').update({
      name:String(form.get('name')??'').trim(),
      description:String(form.get('description')??'').trim(),
      goal:String(form.get('goal')??'').trim()||null,
      interests:parseList(String(form.get('interests')??'')),
      availability:{slots:parseList(String(form.get('availability')??''))},
      status:String(form.get('status')??team.status) as Team['status'],
      visibility:String(form.get('visibility')??team.visibility) as Team['visibility'],
      max_members:Number(form.get('max_members')??team.max_members),
    }).eq('id',projectId)
    if(saveError)setError(saveError.message)
    else{setNotice('Team settings updated.');setTeamSettingsOpen(false);await load()}
    setBusy(false)
  }

  async function reviewJoinRequest(requestId:string,accept:boolean){
    if(!supabase)return
    setBusy(true);setError('');setNotice('')
    const {error:reviewError}=await supabase.rpc('respond_to_team_join_request',{p_request_id:requestId,p_accept:accept})
    if(reviewError)setError(reviewError.message)
    else{setNotice(accept?'Student added to the team.':'Join request declined.');await load()}
    setBusy(false)
  }

  async function createTask(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!taskDraft.title.trim())return
    setBusy(true);setError('');setNotice('')
    const wasEditing=Boolean(editingTaskId)
    const dueDate=taskDraft.due_at?new Date(taskDraft.due_at):null
    if(dueDate&&!Number.isFinite(dueDate.getTime())){
      setError('Choose a valid task due date.')
      setBusy(false)
      return
    }
    if(taskDraft.owner_user_id&&!members.some(member=>member.member.user_id===taskDraft.owner_user_id)){
      setError('Choose an active team member for this task.')
      setBusy(false)
      return
    }
    const payload={
      title:taskDraft.title.trim(),
      description:taskDraft.description.trim(),
      owner_user_id:taskDraft.owner_user_id||null,
      priority:taskDraft.priority,
      due_at:dueDate?dueDate.toISOString():null,
    }
    const writeError=wasEditing
      ? (await supabase.from('project_tasks').update(payload).eq('id',editingTaskId).eq('team_id',projectId)).error
      : (await supabase.from('project_tasks').insert({
          ...payload,team_id:projectId,created_by:userId,position:tasks.length,
        })).error
    if(writeError)setError(writeError.message)
    else{
      setCreateOpen(false)
      setEditingTaskId('')
      setTaskDraft(blankTask)
      setNotice(wasEditing?'Task updated.':'Task created. Assigned teammates will receive an in-app notification.')
      await load()
    }
    setBusy(false)
  }

  async function deleteTask(taskId:string){
    if(!supabase||!window.confirm('Delete this task and its discussion? This cannot be undone.'))return
    setBusy(true);setError('');setNotice('')
    const {error:deleteError}=await supabase.from('project_tasks').delete().eq('id',taskId).eq('team_id',projectId)
    if(deleteError)setError(deleteError.message)
    else{
      if(selectedTask===taskId){setSelectedTask('');setComments([])}
      setNotice('Task deleted.')
      await load()
    }
    setBusy(false)
  }

  async function updateTask(taskId:string,patch:Partial<Task>){
    if(!supabase)return
    setBusy(true);setError('')
    const {error:updateError}=await supabase.from('project_tasks').update(patch).eq('id',taskId).eq('team_id',projectId)
    if(updateError)setError(updateError.message)
    else await load()
    setBusy(false)
  }

  async function addComment(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!selectedTask||!commentDraft.trim())return
    setBusy(true);setError('')
    const {error:commentError}=await supabase.from('task_comments').insert({task_id:selectedTask,author_id:userId,body:commentDraft.trim()})
    if(commentError)setError(commentError.message)
    else{setCommentDraft('');await loadComments(selectedTask);setNotice('Comment added.')}
    setBusy(false)
  }

  const selected=tasks.find(task=>task.id===selectedTask)??null

  if(loading)return <section className="mx-auto max-w-7xl px-4 py-12"><div className="grid gap-4 md:grid-cols-4">{columns.map(item=><div key={item.status} className="h-72 animate-pulse rounded-3xl bg-[#E9EEF6]"/>)}</div></section>

  if(error&&!team)return <section className="mx-auto max-w-3xl px-4 py-16"><div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800"><AlertCircle className="mb-3 h-5 w-5"/>{error}<Link to="/teams" className="mt-4 block text-sm font-semibold underline">Back to team finder</Link></div></section>

  if(!team)return null

  return <section className="mx-auto max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
    <Link to="/teams" className="inline-flex items-center gap-2 text-sm font-semibold text-[#65738B] hover:text-[#4263EB]"><ArrowLeft className="h-4 w-4"/> Back to teams</Link>
    <div className="mt-6 flex flex-wrap items-start justify-between gap-5">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Collaborative workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">{team.name}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#65738B]">{team.description||team.goal||'Plan tasks, assign owners and build together.'}</p></div>
      <div className="flex items-center gap-3"><span className={connection==='live'?'rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700':'rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800'}>{connection==='live'?'Live updates connected':connection==='fallback'?'Realtime reconnecting':'Connecting…'}</span><div className="flex flex-wrap gap-2">{isLeader?<button onClick={()=>setTeamSettingsOpen(true)} className="rounded-xl border border-[#DCE3EF] bg-white px-4 py-3 text-sm font-semibold text-[#344158]">Team settings</button>:<button disabled={busy} onClick={()=>void leaveTeam()} className="rounded-xl border border-[#DCE3EF] bg-white px-4 py-3 text-sm font-semibold text-[#344158]">Leave team</button>}<button onClick={()=>{setEditingTaskId('');setTaskDraft(blankTask);setCreateOpen(true)}} className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-4 py-3 text-sm font-semibold text-white"><Plus className="h-4 w-4"/> Add task</button></div></div>
    </div>
    {error?<div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>:null}
    {notice?<div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check className="mr-2 inline h-4 w-4"/>{notice}</div>:null}
    <div className="mt-7 grid gap-5 xl:grid-cols-2">
      <section className="cnx-glass-card rounded-3xl p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="cnx-kicker">Team intelligence</p><div className="mt-1 flex items-center gap-2"><Sparkles className="h-5 w-5 text-[#4263EB]"/><h2 className="font-semibold text-[#172033]">Skill-gap analysis</h2></div></div>
          <Link to="/skill-gaps" className="text-xs font-semibold text-[#555ED3] hover:underline">Open full analysis</Link>
        </div>
        <p className="mt-2 text-xs leading-5 text-[#65738B]">Coverage uses your own skills and skills from teammates who enabled discovery. Private or missing skills remain unknown.</p>
        {skillGaps.length ? <div className="mt-4 space-y-3">{skillGaps.map(gap=>{
          const requirement=requirements.find(item=>item.skill_name.trim().toLocaleLowerCase()===gap.skillName.trim().toLocaleLowerCase())
          return <div key={gap.skillName} className="flex items-center justify-between gap-3 rounded-xl bg-white/75 p-3">
            <div><p className="text-sm font-semibold text-[#172033]">{gap.skillName}</p><p className="mt-0.5 text-xs text-[#65738B]">Needs level {gap.minimumProficiency}/5 · {gap.importance}{gap.suggestedRoles.length ? ' · '+gap.suggestedRoles.join(', ') : ''}</p></div>
            <div className="flex items-center gap-2">
              <span className={gap.covered?'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700':'rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800'}>{gap.bestTeamProficiency===null?'Unknown':gap.covered?'Covered '+gap.bestTeamProficiency+'/5':'Gap '+gap.bestTeamProficiency+'/5'}</span>
              {isLeader&&requirement?<button type="button" disabled={busy} onClick={()=>void removeSkillRequirement(requirement.id)} aria-label={'Remove '+gap.skillName+' requirement'} className="rounded-lg p-1.5 text-[#8995A9] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50">×</button>:null}
            </div>
          </div>
        })}</div> : <p className="mt-4 rounded-xl border border-dashed border-[#DCE3EF] bg-white/70 p-4 text-sm text-[#65738B]">No skill requirements yet. Add the capabilities your project needs to activate coverage.</p>}
        {hiddenSkillMembers>0 ? <p className="mt-3 text-xs text-[#8995A9]">{hiddenSkillMembers} teammate profiles are private or unavailable; their skills are excluded and remain unknown.</p> : null}
        {isLeader?<form onSubmit={addSkillRequirement} className="mt-5 rounded-2xl border border-[#E4E8F4] bg-white/85 p-4">
          <p className="text-sm font-semibold text-[#172033]">Define a required skill</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Skill"><input required maxLength={80} value={requirementDraft.skill_name} onChange={event=>setRequirementDraft(current=>({...current,skill_name:event.target.value}))} placeholder="React, Python, UI/UX…" className={inputClass}/></Field>
            <Field label="Suggested role"><input maxLength={80} value={requirementDraft.role_name} onChange={event=>setRequirementDraft(current=>({...current,role_name:event.target.value}))} placeholder="Frontend developer" className={inputClass}/></Field>
            <Field label="Minimum proficiency"><select value={requirementDraft.min_proficiency} onChange={event=>setRequirementDraft(current=>({...current,min_proficiency:Number(event.target.value)}))} className={inputClass}>{[1,2,3,4,5].map(level=><option key={level} value={level}>{level} / 5</option>)}</select></Field>
            <Field label="Importance"><select value={requirementDraft.importance} onChange={event=>setRequirementDraft(current=>({...current,importance:event.target.value as 'required'|'preferred'}))} className={inputClass}><option value="required">Required</option><option value="preferred">Preferred</option></select></Field>
          </div>
          <div className="mt-3 flex justify-end"><button disabled={busy||!requirementDraft.skill_name.trim()} className="cnx-shine-button rounded-xl bg-gradient-to-r from-[#465DE5] to-[#7563E8] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50">{busy?'Saving…':'Add requirement'}</button></div>
        </form>:<p className="mt-4 text-xs text-[#8995A9]">Only team leaders can edit skill requirements.</p>}
      </section>
      <section className="rounded-2xl border border-[#E5EAF2] bg-white p-5">
        <div className="flex items-center gap-2"><Users className="h-5 w-5 text-[#4263EB]"/><h2 className="font-semibold text-[#172033]">Join requests</h2><span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-semibold text-[#4263EB]">{joinRequests.length}</span></div>
        {joinRequests.length ? <div className="mt-4 space-y-3">{joinRequests.map(({request,profile})=><div key={request.id} className="rounded-xl border border-[#E5EAF2] p-3"><p className="text-sm font-semibold text-[#172033]">{profile?.display_name??'Student profile private'}</p><p className="mt-1 text-xs text-[#65738B]">{profile?.branch??'Branch not shared'} · Requested {new Date(request.created_at).toLocaleDateString()}</p><div className="mt-3 flex gap-2"><button disabled={busy} onClick={()=>void reviewJoinRequest(request.id,true)} className="rounded-lg bg-[#4263EB] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Accept</button><button disabled={busy} onClick={()=>void reviewJoinRequest(request.id,false)} className="rounded-lg border border-[#DCE3EF] px-3 py-2 text-xs font-semibold text-[#65738B] disabled:opacity-50">Decline</button></div></div>)}</div> : <p className="mt-4 text-sm text-[#8995A9]">No pending join requests.</p>}
      </section>
    </div>
    <div className="mt-7 grid gap-4 sm:grid-cols-3">
      <Stat label="Task completion" value={`${progress}%`} detail={`${tasks.filter(t=>t.status==='done').length} of ${tasks.length} complete`}/>
      <Stat label="Team members" value={String(members.length)} detail={`${team.max_members} maximum seats`}/>
      <Stat label="Overdue tasks" value={String(overdue)} detail="Open tasks past their due date"/>
    </div>
    <div className="mt-7 grid gap-7 xl:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0">
        <section className="cnx-glass-card cnx-card-3d rounded-3xl p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="cnx-kicker">Execution board</p>
              <h2 className="mt-1 text-xl font-semibold text-[#172033]">Task manager</h2>
              <p className="mt-1 text-xs text-[#65738B]">{tasks.length} live tasks · changes sync with your team</p>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {connection==='live'?'Live board':connection==='fallback'?'Sync reconnecting':'Connecting'}
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <label className="block xl:col-span-2">
              <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#65738B]">Search tasks</span>
              <span className="relative block">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8995A9]" />
                <input value={taskSearch} onChange={event=>setTaskSearch(event.target.value)} placeholder="Title or description…" className="w-full rounded-xl border border-[#DCE3EF] bg-white/90 py-2.5 pl-9 pr-3 text-sm outline-none transition focus:border-[#6672E8] focus:ring-4 focus:ring-[#6672E8]/10" />
              </span>
            </label>
            <Field label="View">
              <select value={taskScope} onChange={event=>setTaskScope(event.target.value as 'team'|'mine')} className={inputClass}>
                <option value="team">All team tasks</option>
                <option value="mine">Assigned to me</option>
              </select>
            </Field>
            <Field label="Priority">
              <select value={taskPriority} onChange={event=>setTaskPriority(event.target.value as 'all'|Priority)} className={inputClass}>
                <option value="all">All priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </Field>
            <Field label="Assignee">
              <select value={assigneeFilter} onChange={event=>setAssigneeFilter(event.target.value)} className={inputClass}>
                <option value="all">Anyone</option>
                <option value="unassigned">Unassigned</option>
                {members.map(({member,profile})=><option key={member.user_id} value={member.user_id}>{profile?.display_name??'Team member'}</option>)}
              </select>
            </Field>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5EAF2] pt-3">
            <div className="flex items-center gap-2 text-xs text-[#65738B]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <label className="flex items-center gap-2">Sort
                <select value={taskSort} onChange={event=>setTaskSort(event.target.value as 'due'|'priority'|'newest')} className="rounded-lg border border-[#DCE3EF] bg-white px-2 py-1.5 text-xs font-semibold text-[#344158]">
                  <option value="due">Due date</option>
                  <option value="priority">Priority</option>
                  <option value="newest">Recently created</option>
                </select>
              </label>
              <span className="hidden sm:inline">{filteredTasks.length} of {tasks.length} shown</span>
            </div>
            {hasActiveTaskFilters?<button type="button" onClick={()=>{setTaskSearch('');setTaskPriority('all');setAssigneeFilter('all');setTaskScope('team');setTaskSort('due')}} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-[#5A64C9] hover:bg-[#EEF0FF]">
              <X className="h-3.5 w-3.5" /> Clear filters
            </button>:<span className="text-xs text-[#8995A9]">No filters applied</span>}
          </div>
        </section>

        {tasks.length===0 ? (
          <section className="cnx-depth-panel mt-4 rounded-3xl p-8 text-center sm:p-10">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#EDEBFF] to-[#DFF9FB] text-[#625EE0] shadow-inner"><CalendarClock className="h-7 w-7" /></div>
            <h2 className="mt-4 text-xl font-semibold text-[#172033]">Your workspace is ready for its first task</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#65738B]">Create a real task, assign a teammate, set a due date and track progress here. Nothing is pre-filled with demo tasks.</p>
            <button type="button" onClick={()=>{setEditingTaskId('');setTaskDraft(blankTask);setCreateOpen(true)}} className="cnx-shine-button mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#465DE5] to-[#7563E8] px-5 py-3 text-sm font-semibold text-white">
              <Plus className="h-4 w-4" /> Create your first task
            </button>
          </section>
        ) : filteredTasks.length===0 ? (
          <section className="mt-4 rounded-3xl border border-dashed border-[#CDD6E7] bg-white/80 p-8 text-center">
            <Search className="mx-auto h-7 w-7 text-[#8995A9]" />
            <h2 className="mt-3 text-lg font-semibold text-[#172033]">No tasks match these filters</h2>
            <p className="mt-1 text-sm text-[#65738B]">Try a broader search or clear the active filters.</p>
            <button type="button" onClick={()=>{setTaskSearch('');setTaskPriority('all');setAssigneeFilter('all');setTaskScope('team');setTaskSort('due')}} className="mt-4 rounded-xl border border-[#DCE3EF] bg-white px-4 py-2.5 text-sm font-semibold text-[#47556B]">Reset filters</button>
          </section>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
            {columns.map(column=>{
              const columnTasks=filteredTasks.filter(task=>task.status===column.status)
              return <section key={column.status} className="min-w-0 rounded-2xl border border-[#DFE5F0] bg-white/65 p-3 shadow-[0_18px_40px_-34px_rgba(37,50,110,.42)]">
                <div className="flex items-center justify-between px-1 py-2">
                  <h3 className="text-sm font-semibold text-[#344158]">{column.label}</h3>
                  <span className="rounded-full border border-[#E5EAF2] bg-white px-2 py-0.5 text-xs font-semibold tabular-nums text-[#65738B]">{columnTasks.length}</span>
                </div>
                <div className="mt-2 min-h-24 space-y-3">
                  {columnTasks.length ? columnTasks.map(task=>{
                    const isOverdue=Boolean(task.due_at&&task.status!=='done'&&new Date(task.due_at).getTime()<now.getTime())
                    return <article key={task.id} className={(selectedTask===task.id?'cnx-card-3d rounded-xl border border-[#8995F2] bg-white p-4 shadow-[0_16px_34px_-24px_rgba(66,99,235,.45)]':'cnx-card-3d rounded-xl border border-[#E0E6EF] bg-white p-4 shadow-sm')}>
                      <button className="block w-full text-left" onClick={()=>setSelectedTask(task.id)} aria-pressed={selectedTask===task.id}>
                        <span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${priorityClass(task.priority)}`}>{task.priority}</span>
                        <h4 className="mt-3 text-sm font-semibold leading-5 text-[#172033]">{task.title}</h4>
                        {task.description?<p className="mt-1 line-clamp-2 text-xs leading-5 text-[#65738B]">{task.description}</p>:null}
                      </button>
                      <div className="mt-3 space-y-2 text-xs text-[#65738B]">
                        <div><UserRound className="mr-1 inline h-3.5 w-3.5" />{members.find(member=>member.member.user_id===task.owner_user_id)?.profile?.display_name??(task.owner_user_id?'Team member':'Unassigned')}</div>
                        {task.due_at?<div className={isOverdue?'font-semibold text-rose-700':'text-[#65738B]'}><CalendarDays className="mr-1 inline h-3.5 w-3.5" />{isOverdue?'Overdue · ':'Due '}{new Date(task.due_at).toLocaleDateString()}</div>:<div className="text-[#8995A9]">No due date</div>}
                      </div>
                      <label className="mt-3 block">
                        <span className="sr-only">Task status</span>
                        <select disabled={busy} value={task.status} onChange={event=>void updateTask(task.id,{status:event.target.value as Status})} className="w-full rounded-lg border border-[#E5EAF2] bg-[#FAFBFD] px-2 py-2 text-xs font-medium text-[#344158]">
                          <option value="todo">To do</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option>
                        </select>
                      </label>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <button type="button" disabled={busy} onClick={()=>{
                          setEditingTaskId(task.id)
                          setTaskDraft({title:task.title,description:task.description??'',owner_user_id:task.owner_user_id??'',priority:task.priority as Priority,due_at:toLocalDateTimeInput(task.due_at)})
                          setCreateOpen(true)
                        }} className="rounded-lg border border-[#DCE3EF] px-3 py-2 text-xs font-semibold text-[#47556B] disabled:opacity-50">Edit</button>
                        {isLeader||task.created_by===userId?<button type="button" disabled={busy} onClick={()=>void deleteTask(task.id)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Delete</button>:null}
                      </div>
                    </article>
                  }) : <div className="rounded-xl border border-dashed border-[#DCE3EF] bg-white/55 px-3 py-5 text-center text-xs text-[#8995A9]">Nothing in this stage.</div>}
                </div>
              </section>
            })}
          </div>
        )}
      </div>
      <aside className="space-y-5">
        <section className="rounded-2xl border border-[#E5EAF2] bg-white p-5"><h2 className="font-semibold text-[#172033]">Team members</h2><div className="mt-4 space-y-3">{members.map(({member,profile})=><div key={member.user_id} className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{profile?.display_name??'Student'} {member.user_id===userId?'(you)':''}</p><p className="text-xs text-[#8995A9]">{profile?.branch??'Branch not shared'}</p></div><div className="flex items-center gap-2"><span className="rounded-lg bg-[#F2F5FA] px-2 py-1 text-[10px] font-semibold uppercase text-[#65738B]">{member.member_role}</span>{isLeader&&member.user_id!==userId?<><button disabled={busy} onClick={()=>void updateMemberRole(member.user_id,member.member_role==='leader'?'member':'leader')} className="rounded-lg border border-[#DCE3EF] px-2 py-1.5 text-[10px] font-semibold text-[#47556B] disabled:opacity-50">{member.member_role==='leader'?'Demote':'Make leader'}</button>{member.member_role==='member'?<button disabled={busy} onClick={()=>void removeMember(member.user_id)} className="rounded-lg border border-rose-200 px-2 py-1.5 text-[10px] font-semibold text-rose-700 disabled:opacity-50">Remove</button>:null}</>:null}</div></div>)}</div></section>
        <section className="rounded-2xl border border-[#E5EAF2] bg-white p-5"><h2 className="font-semibold text-[#172033]">Task discussion</h2>{selected?<><p className="mt-1 text-xs text-[#65738B]">{selected.title}</p><div className="mt-4 max-h-64 space-y-3 overflow-y-auto">{comments.length?comments.map(comment=><div key={comment.id} className="rounded-xl bg-[#F7F9FC] p-3"><p className="text-xs text-[#65738B]">{members.find(m=>m.member.user_id===comment.author_id)?.profile?.display_name??(comment.author_id===userId?'You':'Team member')} · {new Date(comment.created_at).toLocaleString()}</p><p className="mt-1 whitespace-pre-wrap text-sm text-[#344158]">{comment.body}</p></div>):<p className="text-xs text-[#8995A9]">No comments on this task yet.</p>}</div><form onSubmit={addComment} className="mt-4"><textarea rows={2} value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} placeholder="Add a task comment…" className={inputClass}/><button disabled={busy||!commentDraft.trim()} className="mt-2 w-full rounded-xl bg-[#172033] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Add comment</button></form></>:<p className="mt-3 text-sm leading-6 text-[#8995A9]">Select a task to view its comments and discuss progress with your team.</p>}</section>
      </aside>
    </div>
    {teamSettingsOpen&&team?<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0E1728]/55 p-4 sm:p-8"><div role="dialog" aria-modal="true" aria-labelledby="team-settings-title" className="my-6 w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8"><div className="flex items-center justify-between"><h2 id="team-settings-title" className="text-xl font-semibold">Team settings</h2><button onClick={()=>setTeamSettingsOpen(false)} aria-label="Close settings">✕</button></div><form onSubmit={saveTeamSettings} className="mt-5 space-y-4"><Field label="Team name"><input name="name" required minLength={2} maxLength={100} defaultValue={team.name} className={inputClass}/></Field><Field label="Description"><textarea name="description" maxLength={1200} defaultValue={team.description} rows={3} className={inputClass}/></Field><Field label="Goal"><input name="goal" maxLength={1200} defaultValue={team.goal??''} className={inputClass}/></Field><Field label="Team interests (comma separated)"><input name="interests" defaultValue={(team.interests??[]).join(', ')} placeholder="AI, healthcare, sustainability" className={inputClass}/></Field><Field label="Collaboration availability (comma separated)"><input name="availability" defaultValue={availabilitySlots(team.availability).join(', ')} placeholder="Weekends, evenings, weekdays" className={inputClass}/></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Status"><select name="status" defaultValue={team.status} className={inputClass}><option value="recruiting">Recruiting</option><option value="active">Active</option><option value="completed">Completed</option><option value="archived">Archived</option></select></Field><Field label="Visibility"><select name="visibility" defaultValue={team.visibility} className={inputClass}><option value="discoverable">Discoverable</option><option value="invite_only">Invite only</option></select></Field><Field label="Maximum members"><select name="max_members" defaultValue={team.max_members} className={inputClass}>{Array.from({length:19},(_,i)=>i+2).map(n=><option key={n} value={n}>{n}</option>)}</select></Field></div><div className="flex justify-between gap-3 pt-3">{members.length>1?<button type="button" disabled={busy} onClick={()=>{const next=members.find(m=>m.member.user_id!==userId);if(next)void transferLeadership(next.member.user_id)}} className="rounded-xl border border-amber-200 px-4 py-2.5 text-xs font-semibold text-amber-800 disabled:opacity-50">Transfer leadership to next member</button>:<span/>}<button disabled={busy} className="rounded-xl bg-[#4263EB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?'Saving…':'Save settings'}</button></div></form></div></div>:null}
    {createOpen?<div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0E1728]/55 p-4 sm:p-8"><div role="dialog" aria-modal="true" aria-labelledby="add-task-title" className="my-6 w-full max-w-xl rounded-3xl bg-white p-6 shadow-2xl sm:p-8"><div className="flex items-center justify-between"><h2 id="add-task-title" className="text-xl font-semibold">{editingTaskId?'Edit task':'Create a task'}</h2><button onClick={()=>{setCreateOpen(false);setEditingTaskId('');setTaskDraft(blankTask)}} aria-label="Close dialog">✕</button></div><form onSubmit={createTask} className="mt-5 space-y-4"><Field label="Task title"><input required maxLength={160} value={taskDraft.title} onChange={e=>setTaskDraft(s=>({...s,title:e.target.value}))} className={inputClass}/></Field><Field label="Description"><textarea rows={3} maxLength={2000} value={taskDraft.description} onChange={e=>setTaskDraft(s=>({...s,description:e.target.value}))} className={inputClass}/></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Assign to"><select value={taskDraft.owner_user_id} onChange={e=>setTaskDraft(s=>({...s,owner_user_id:e.target.value}))} className={inputClass}><option value="">Unassigned</option>{members.map(m=><option key={m.member.user_id} value={m.member.user_id}>{m.profile?.display_name??'Student'}</option>)}</select></Field><Field label="Priority"><select value={taskDraft.priority} onChange={e=>setTaskDraft(s=>({...s,priority:e.target.value as Priority}))} className={inputClass}>{['low','medium','high','urgent'].map(p=><option key={p} value={p}>{p}</option>)}</select></Field><Field label="Due date"><input type="datetime-local" value={taskDraft.due_at} onChange={e=>setTaskDraft(s=>({...s,due_at:e.target.value}))} className={inputClass}/></Field></div><div className="flex justify-end gap-3 pt-3"><button type="button" onClick={()=>setCreateOpen(false)} className="rounded-xl border border-[#DCE3EF] px-4 py-2.5 text-sm font-semibold">Cancel</button><button disabled={busy} className="rounded-xl bg-[#4263EB] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{busy?(editingTaskId?'Saving…':'Creating…'):(editingTaskId?'Save changes':'Create task')}</button></div></form></div></div>:null}
  </section>
}

function Stat({label,value,detail}:{label:string;value:string;detail:string}){return <div className="rounded-2xl border border-[#E5EAF2] bg-white p-5"><p className="text-xs font-semibold uppercase tracking-wide text-[#8995A9]">{label}</p><p className="mt-2 text-3xl font-semibold text-[#172033]">{value}</p><p className="mt-1 text-xs text-[#65738B]">{detail}</p></div>}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="block"><span className="mb-2 block text-sm font-semibold text-[#172033]">{label}</span>{children}</label>}
function priorityClass(priority:string){return priority==='urgent'?'bg-rose-100 text-rose-700':priority==='high'?'bg-amber-100 text-amber-700':priority==='low'?'bg-slate-100 text-slate-600':'bg-blue-50 text-blue-700'}
function parseList(value:string):string[]{return [...new Set(value.split(',').map(item=>item.trim()).filter(Boolean))].slice(0,20)}
function availabilitySlots(value:Team['availability']):string[]{if(typeof value!=='object'||value===null||Array.isArray(value))return [];const slots=(value as Record<string,unknown>).slots;return Array.isArray(slots)?slots.filter((item):item is string=>typeof item==='string'):[]}
function toLocalDateTimeInput(value:string|null){if(!value)return '';const date=new Date(value);if(Number.isNaN(date.getTime()))return '';return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16)}
const inputClass='w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 text-sm text-[#172033] outline-none placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10'

export default ProjectWorkspacePage
