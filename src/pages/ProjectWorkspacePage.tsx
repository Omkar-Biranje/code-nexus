import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { AlertCircle, ArrowLeft, CalendarDays, Check, MessageSquare, Plus, UserRound, Users, Sparkles } from 'lucide-react'
import { analyseSkillGaps, type SkillGap } from '../lib/matching'
import { getSupabaseClient } from '../lib/supabase'
import type { Tables } from '../types/database'
import ProjectJourneyPanel from '../components/workspace/ProjectJourneyPanel'

type Team = Tables<'team_projects'>
type Member = Tables<'team_members'>
type Profile = Tables<'student_profiles'>
type Task = Tables<'project_tasks'>
type Comment = Tables<'task_comments'>
type JoinRequest = Tables<'team_join_requests'>
type Status = 'todo' | 'in_progress' | 'blocked' | 'done'
type Priority = 'low' | 'medium' | 'high' | 'urgent'

const columns: Array<{status:Status;label:string}> = [
  {status:'todo',label:'To do'},
  {status:'in_progress',label:'In progress'},
  {status:'blocked',label:'Blocked'},
  {status:'done',label:'Done'},
]

const blankTask={title:'',description:'',owner_user_id:'',priority:'medium' as Priority,due_at:''}

function ProjectWorkspacePage(){
  const {projectId=''}=useParams()
  const supabase=getSupabaseClient()
  const [team,setTeam]=useState<Team|null>(null)
  const [members,setMembers]=useState<Array<{member:Member;profile:Profile|null}>>([])
  const [tasks,setTasks]=useState<Task[]>([])
  const [comments,setComments]=useState<Comment[]>([])
  const [commentCounts,setCommentCounts]=useState<Record<string,number>>({})
  const [joinRequests,setJoinRequests]=useState<Array<{request:JoinRequest;profile:Profile|null}>>([])
  const [skillGaps,setSkillGaps]=useState<SkillGap[]>([])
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

  const loadComments=useCallback(async(taskId:string)=>{
    if(!supabase||!taskId){setComments([]);return}
    const {data,error:commentError}=await supabase.from('task_comments').select('*').eq('task_id',taskId).order('created_at',{ascending:true})
    if(commentError){setError(commentError.message);return}
    setComments(data??[])
  },[supabase])

  const load=useCallback(async()=>{
    if(!supabase){setError('Your team workspace is temporarily unavailable. Please try again later.');setLoading(false);return}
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
    const taskIds=(taskRes.data??[]).map(task=>task.id)
    const [skillsRes,requestProfilesRes,commentCountRes]=await Promise.all([
      memberIds.length ? supabase.from('student_skills').select('*').in('user_id',memberIds) : Promise.resolve({data:[],error:null}),
      (requestsRes.data??[]).length ? supabase.from('student_profiles').select('*').in('user_id',(requestsRes.data??[]).map(request=>request.applicant_id)) : Promise.resolve({data:[],error:null}),
      taskIds.length ? supabase.from('task_comments').select('task_id').in('task_id',taskIds) : Promise.resolve({data:[],error:null}),
    ])
    if(skillsRes.error||requestProfilesRes.error||commentCountRes.error){setError(skillsRes.error?.message??requestProfilesRes.error?.message??commentCountRes.error?.message??'Unable to load team collaboration details.');setLoading(false);return}
    const visibleSkills=skillsRes.data??[]
    const discoverableMembers=(profileRes.data??[]).filter(profile=>profile.discoverable).map(profile=>profile.user_id)
    const membersWithPrivateSkills=memberIds.filter(id=>!discoverableMembers.includes(id)&&id!==auth.user.id)
    const calculatedGaps=analyseSkillGaps((requirementsRes.data??[]).map(row=>({skill_name:row.skill_name,min_proficiency:row.min_proficiency,importance:row.importance==='preferred'?'preferred' as const:'required' as const,role_name:row.role_name})),memberIds.map(id=>visibleSkills.filter(skill=>skill.user_id===id).map(skill=>({skill_name:skill.skill_name,proficiency:skill.proficiency}))))
    setSkillGaps(calculatedGaps)
    setHiddenSkillMembers(membersWithPrivateSkills.length)
    setJoinRequests((requestsRes.data??[]).map(request=>({request,profile:(requestProfilesRes.data??[]).find(profile=>profile.user_id===request.applicant_id)??null})))
    setTeam(teamRow)
    setMembers(memberRows.map(member=>({member,profile:(profileRes.data??[]).find(profile=>profile.user_id===member.user_id)??null})))
    setTasks(taskRes.data??[])
    const nextCommentCounts:Record<string,number>={}
    for(const row of commentCountRes.data??[]) nextCommentCounts[row.task_id]=(nextCommentCounts[row.task_id]??0)+1
    setCommentCounts(nextCommentCounts)
    if(selectedTask && !(taskRes.data??[]).some(task=>task.id===selectedTask)) {
      setSelectedTask('')
      setComments([])
    }
    setLoading(false)
  },[supabase,projectId,selectedTask])



  // The effect starts asynchronous Supabase reads after route and selected-task changes.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{void load()},[load])

  useEffect(()=>{
    if (!loading && (window.location.hash === '#task-board' || window.location.hash === '#join-requests')) {
      const target = window.location.hash === '#join-requests' ? 'join-requests' : 'task-board'
      window.setTimeout(() => document.getElementById(target)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
    }
  },[loading,projectId])

  useEffect(()=>{
    if(!supabase||!projectId)return
    const channel=supabase.channel(`team-workspace-${projectId}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'project_tasks',filter:`team_id=eq.${projectId}`},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'team_members',filter:`team_id=eq.${projectId}`},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'team_join_requests',filter:`team_id=eq.${projectId}`},()=>{void load()})
      .on('postgres_changes',{event:'INSERT',schema:'public',table:'task_comments'},payload=>{
        const changed=payload.new as {task_id?:string}
        if(!changed.task_id || !tasks.some(task=>task.id===changed.task_id))return
        void load()
        if(changed.task_id===selectedTask) void loadComments(changed.task_id)
      })
      .subscribe(status=>setConnection(status==='SUBSCRIBED'?'live':status==='CHANNEL_ERROR'||status==='TIMED_OUT'?'fallback':'connecting'))
    return()=>{void supabase.removeChannel(channel)}
  },[supabase,projectId,load,selectedTask,loadComments,tasks])





  useEffect(()=>{const timer=window.setInterval(()=>setNow(new Date()),60000);return()=>window.clearInterval(timer)},[])

  const progress=useMemo(()=>{
    if(!tasks.length)return 0
    return Math.round(tasks.filter(task=>task.status==='done').length/tasks.length*100)
  },[tasks])
  const overdue=useMemo(()=>tasks.filter(task=>task.status!=='done'&&task.due_at&&new Date(task.due_at).getTime()<now.getTime()).length,[tasks,now])

  const isLeader=members.some(item=>item.member.user_id===userId&&item.member.member_role==='leader')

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
    const {data:reviewed,error:reviewError}=await supabase.rpc('respond_to_team_join_request',{p_request_id:requestId,p_accept:accept})
    if(reviewError)setError(reviewError.message)
    else if(reviewed!==true)setError('The join request response was not confirmed. Refresh the workspace and try again.')
    else{setNotice(accept?'Student added to the team.':'Join request declined.');await load()}
    setBusy(false)
  }

  async function createTask(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!taskDraft.title.trim())return
    setBusy(true);setError('');setNotice('')
    const wasEditing=Boolean(editingTaskId)
    const payload={
      title:taskDraft.title.trim(),
      description:taskDraft.description.trim(),
      owner_user_id:taskDraft.owner_user_id||null,
      priority:taskDraft.priority,
      due_at:taskDraft.due_at?new Date(taskDraft.due_at).toISOString():null,
    }
    const writeResult=wasEditing
      ? await supabase.from('project_tasks').update(payload).eq('id',editingTaskId).eq('team_id',projectId).select('id').maybeSingle()
      : await supabase.from('project_tasks').insert({
          ...payload,team_id:projectId,created_by:userId,position:tasks.length,
        }).select('id').single()
    if(writeResult.error)setError(writeResult.error.message)
    else if(!writeResult.data)setError('Task was not saved. Refresh the workspace and check your team access before trying again.')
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
    const {data:updatedTask,error:updateError}=await supabase.from('project_tasks').update(patch)
      .eq('id',taskId).eq('team_id',projectId).select('id').maybeSingle()
    if(updateError)setError(updateError.message)
    else if(!updatedTask)setError('Task was not updated. It may have been removed or your team access may have changed.')
    else await load()
    setBusy(false)
  }

  async function addComment(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(!supabase||!selectedTask||!commentDraft.trim())return
    setBusy(true);setError('')
    const {error:commentError}=await supabase.from('task_comments').insert({task_id:selectedTask,author_id:userId,body:commentDraft.trim()})
    if(commentError)setError(commentError.message)
    else{
      setCommentDraft('')
      setCommentCounts(current=>({...current,[selectedTask]:(current[selectedTask]??0)+1}))
      await loadComments(selectedTask)
      setNotice('Comment added.')
    }
    setBusy(false)
  }

  const selected=tasks.find(task=>task.id===selectedTask)??null

  if(loading)return <section className="cnx-page-shell cnx-feature-page cnx-project-workspace mx-auto max-w-7xl px-4 py-12"><div className="grid gap-4 md:grid-cols-4">{columns.map(item=><div key={item.status} className="h-72 animate-pulse rounded-3xl bg-[#E9EEF6]"/>)}</div></section>

  if(error&&!team)return <section className="mx-auto max-w-3xl px-4 py-16"><div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800"><AlertCircle className="mb-3 h-5 w-5"/>{error}<Link to="/teams" className="mt-4 block text-sm font-semibold underline">Back to team finder</Link></div></section>

  if(!team)return null

  return <section className="cnx-page-shell mx-auto max-w-7xl px-4 py-9 sm:px-6 lg:px-8">
    <Link to="/teams" className="inline-flex items-center gap-2 text-sm font-semibold text-[#65738B] hover:text-[#4263EB]"><ArrowLeft className="h-4 w-4"/> Back to teams</Link>
    <div className="cnx-hero-panel cnx-feature-hero mt-6 p-6 sm:p-8 flex flex-wrap items-start justify-between gap-5">
      <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Collaborative workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">{team.name}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-[#65738B]">{team.description||team.goal||'Plan tasks, assign owners and build together.'}</p></div>
      <div className="flex items-center gap-3"><span className={connection==='live'?'rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700':'rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800'}>{connection==='live'?'Live updates connected':connection==='fallback'?'Realtime reconnecting':'Connecting…'}</span><div className="flex flex-wrap gap-2">{isLeader?<button onClick={()=>setTeamSettingsOpen(true)} className="rounded-xl border border-[#DCE3EF] bg-white px-4 py-3 text-sm font-semibold text-[#344158]">Team settings</button>:<button disabled={busy} onClick={()=>void leaveTeam()} className="rounded-xl border border-[#DCE3EF] bg-white px-4 py-3 text-sm font-semibold text-[#344158]">Leave team</button>}<button onClick={()=>{setEditingTaskId('');setTaskDraft(blankTask);setCreateOpen(true)}} className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-4 py-3 text-sm font-semibold text-white"><Plus className="h-4 w-4"/> Add task</button></div></div>
    </div>
    {error?<div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>:null}
    {notice?<div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><Check className="mr-2 inline h-4 w-4"/>{notice}</div>:null}
    <div className="mt-7 grid gap-5 xl:grid-cols-2">
      <section className="cnx-workspace-insight cnx-card-3d rounded-2xl border border-[#E5EAF2] bg-white p-5">
        <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-[#4263EB]"/><h2 className="font-semibold text-[#172033]">Team skill-gap analysis</h2></div>
        <p className="mt-1 text-xs leading-5 text-[#65738B]">Coverage uses member skills visible to this team. Private profiles are not treated as missing skills.</p>
        {skillGaps.length ? <div className="mt-4 space-y-3">{skillGaps.map(gap=><div key={gap.skillName} className="flex items-center justify-between gap-3 rounded-xl bg-[#F7F9FC] p-3"><div><p className="text-sm font-semibold text-[#172033]">{gap.skillName}</p><p className="mt-0.5 text-xs text-[#65738B]">Needs level {gap.minimumProficiency}/5 · {gap.importance}{gap.suggestedRoles.length ? ' · '+gap.suggestedRoles.join(', ') : ''}</p></div><span className={gap.covered?'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700':'rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800'}>{gap.bestTeamProficiency===null?'Unknown':gap.covered?'Covered '+gap.bestTeamProficiency+'/5':'Gap '+gap.bestTeamProficiency+'/5'}</span></div>)}</div> : <p className="mt-4 text-sm text-[#8995A9]">No required skills have been added to this team.</p>}
        {hiddenSkillMembers>0 ? <p className="mt-3 text-xs text-[#8995A9]">{hiddenSkillMembers} member profiles have not shared their skills; those skills are excluded from coverage.</p> : null}
      </section>
      <section id="join-requests" className="cnx-workspace-insight rounded-2xl border border-[#E5EAF2] bg-white p-5">
        <div className="flex items-center gap-2"><Users className="h-5 w-5 text-[#4263EB]"/><h2 className="font-semibold text-[#172033]">Join requests</h2><span className="rounded-full bg-[#EEF2FF] px-2 py-0.5 text-xs font-semibold text-[#4263EB]">{joinRequests.length}</span></div>
        {joinRequests.length ? <div className="mt-4 space-y-3">{joinRequests.map(({request,profile})=><div key={request.id} className="rounded-xl border border-[#E5EAF2] p-3"><p className="text-sm font-semibold text-[#172033]">{profile?.display_name??'Student profile private'}</p><p className="mt-1 text-xs text-[#65738B]">{profile?.branch??'Branch not shared'} · Requested {new Date(request.created_at).toLocaleDateString()}</p>{request.message ? <p className="mt-3 whitespace-pre-wrap rounded-xl bg-[#F7F9FC] p-3 text-sm leading-6 text-[#47556B]">{request.message}</p> : <p className="mt-2 text-xs text-[#8995A9]">No introduction message was included.</p>}<div className="mt-3 flex gap-2"><button disabled={busy||team.status!=='recruiting'||team.visibility!=='discoverable'} onClick={()=>void reviewJoinRequest(request.id,true)} title={team.status!=='recruiting'||team.visibility!=='discoverable'?'This team is no longer accepting public join requests':undefined} className="rounded-lg bg-[#4263EB] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">{team.status==='recruiting'&&team.visibility==='discoverable'?'Accept':'Not accepting'}</button><button disabled={busy} onClick={()=>void reviewJoinRequest(request.id,false)} className="rounded-lg border border-[#DCE3EF] px-3 py-2 text-xs font-semibold text-[#65738B] disabled:opacity-50">Decline</button></div></div>)}</div> : <p className="mt-4 text-sm text-[#8995A9]">No pending join requests.</p>}
      </section>
    </div>
    <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE3EF] bg-white p-5" aria-labelledby="team-communication-title">
      <div className="flex min-w-0 items-start gap-3">
        <span className="mt-0.5 flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]"><MessageSquare className="h-5 w-5" aria-hidden="true"/></span>
        <div className="min-w-0">
          <h2 id="team-communication-title" className="font-semibold text-[#172033]">Team communication</h2>
          <p className="mt-1 text-sm leading-6 text-[#65738B]">Discuss work directly on each task. Comments stay attached to the deliverable and update live; a separate team-wide chat is not available yet.</p>
          <p className="mt-1 text-xs text-[#8995A9]">{selectedTask ? `Selected: ${tasks.find(task=>task.id===selectedTask)?.title ?? 'Task'} · ${commentCounts[selectedTask] ?? 0} comments` : 'Choose Discuss on a task card to open its conversation.'}</p>
        </div>
      </div>
      <a href="#task-board" className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[#DCE3EF] px-4 py-2 text-xs font-semibold text-[#47556B] hover:border-[#C9D4FF] hover:text-[#3654C7]">Browse task discussions</a>
    </section>
    <ProjectJourneyPanel
      projectDefined={Boolean(team.goal?.trim() || team.description?.trim())}
      memberCount={members.length}
      memberCapacity={team.max_members}
      requiredSkillCount={skillGaps.length}
      uncoveredSkillCount={skillGaps.filter(gap=>!gap.covered).length}
      taskCount={tasks.length}
      completedTaskCount={tasks.filter(task=>task.status==='done').length}
      onOpenSettings={isLeader?()=>setTeamSettingsOpen(true):undefined}
      canInviteTeammates={isLeader}
      onCreateTask={()=>{setEditingTaskId('');setTaskDraft(blankTask);setCreateOpen(true)}}
    />
    <div className="mt-7 grid gap-4 sm:grid-cols-3">
      <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#E5EAF2] bg-white p-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#8995A9]">Task completion</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-[#172033]">{progress}%</p>
          <p className="mt-1 text-xs text-[#65738B]">{tasks.filter(t=>t.status==='done').length} of {tasks.length} complete</p>
        </div>
        <div
          role="img"
          aria-label={`Task completion: ${progress} percent`}
          className="grid h-20 w-20 flex-none place-items-center rounded-full"
          style={{ background: `conic-gradient(#4263EB ${progress}%, #E9EEF6 0)` }}
        >
          <div className="grid h-[4.25rem] w-[4.25rem] place-items-center rounded-full bg-white">
            <span className="text-sm font-bold tabular-nums text-[#365DE8]">{progress}%</span>
          </div>
        </div>
      </div>
      <Stat label="Team members" value={String(members.length)} detail={`${team.max_members} maximum seats`}/>
      <Stat label="Overdue tasks" value={String(overdue)} detail="Open tasks past their due date"/>
    </div>
    <div id="task-board" className="cnx-kanban-board mt-7 grid gap-7 xl:grid-cols-[1fr_300px]">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {columns.map(column=><section key={column.status} className="cnx-kanban-lane min-w-0 rounded-2xl bg-[#F0F3F8] p-3">
          <div className="flex items-center justify-between px-1 py-2"><h2 className="text-sm font-semibold text-[#344158]">{column.label}</h2><span className="rounded-full bg-white px-2 py-0.5 text-xs text-[#65738B]">{tasks.filter(t=>t.status===column.status).length}</span></div>
          <div className="mt-2 space-y-3">{tasks.filter(task=>task.status===column.status).map(task=><article key={task.id} className={selectedTask===task.id?'cnx-kanban-task is-selected rounded-xl border border-[#4263EB] bg-white p-4 shadow-sm':'cnx-kanban-task rounded-xl border border-[#E0E6EF] bg-white p-4 shadow-sm'}>
            <button className="block w-full text-left" onClick={()=>{setSelectedTask(task.id);void loadComments(task.id)}}><span className={`rounded-md px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${priorityClass(task.priority)}`}>{task.priority}</span><h3 className="mt-3 text-sm font-semibold text-[#172033]">{task.title}</h3>{task.description?<p className="mt-1 line-clamp-2 text-xs leading-5 text-[#65738B]">{task.description}</p>:null}</button>
            <div className="mt-3 space-y-2 text-xs text-[#65738B]"><div><UserRound className="mr-1 inline h-3.5 w-3.5"/>{members.find(m=>m.member.user_id===task.owner_user_id)?.profile?.display_name??(task.owner_user_id?'Member':'Unassigned')}</div>{task.due_at?<div><CalendarDays className="mr-1 inline h-3.5 w-3.5"/>{new Date(task.due_at).toLocaleDateString()}</div>:null}</div>
            <label className="mt-3 block"><span className="sr-only">Task status</span><select disabled={busy} value={task.status} onChange={e=>void updateTask(task.id,{status:e.target.value as Status})} className="w-full rounded-lg border border-[#E5EAF2] bg-[#FAFBFD] px-2 py-2 text-xs"><option value="todo">To do</option><option value="in_progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option></select></label>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={()=>{
                  setSelectedTask(task.id)
                  void loadComments(task.id)
                  window.setTimeout(()=>document.getElementById('task-discussion-panel')?.scrollIntoView({behavior:'smooth',block:'nearest'}),0)
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C9D4FF] bg-[#F3F6FF] px-3 py-2 text-xs font-semibold text-[#3654C7]"
                aria-label={`Discuss ${task.title}, ${commentCounts[task.id] ?? 0} comments`}
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true"/>Discuss ({commentCounts[task.id] ?? 0})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={()=>{
                  setEditingTaskId(task.id)
                  setTaskDraft({
                    title:task.title,
                    description:task.description??'',
                    owner_user_id:task.owner_user_id??'',
                    priority:task.priority as Priority,
                    due_at:toLocalDateTimeInput(task.due_at),
                  })
                  setCreateOpen(true)
                }}
                className="rounded-lg border border-[#DCE3EF] px-3 py-2 text-xs font-semibold text-[#47556B] disabled:opacity-50"
              >Edit</button>
              {isLeader||task.created_by===userId?<button type="button" disabled={busy} onClick={()=>void deleteTask(task.id)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Delete</button>:null}
            </div>
          </article>)}</div>
        </section>)}
      </div>
      <aside className="space-y-5">
        <section className="cnx-workspace-sidebar rounded-2xl border border-[#E5EAF2] bg-white p-5"><h2 className="font-semibold text-[#172033]">Team members</h2><div className="mt-4 space-y-3">{members.map(({member,profile})=><div key={member.user_id} className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{profile?.display_name??'Student'} {member.user_id===userId?'(you)':''}</p><p className="text-xs text-[#8995A9]">{profile?.branch??'Branch not shared'}</p></div><div className="flex items-center gap-2"><span className="rounded-lg bg-[#F2F5FA] px-2 py-1 text-[10px] font-semibold uppercase text-[#65738B]">{member.member_role}</span>{isLeader&&member.user_id!==userId?<><button disabled={busy} onClick={()=>void updateMemberRole(member.user_id,member.member_role==='leader'?'member':'leader')} className="rounded-lg border border-[#DCE3EF] px-2 py-1.5 text-[10px] font-semibold text-[#47556B] disabled:opacity-50">{member.member_role==='leader'?'Demote':'Make leader'}</button>{member.member_role==='member'?<button disabled={busy} onClick={()=>void removeMember(member.user_id)} className="rounded-lg border border-rose-200 px-2 py-1.5 text-[10px] font-semibold text-rose-700 disabled:opacity-50">Remove</button>:null}</>:null}</div></div>)}</div></section>
        <section id="task-discussion-panel" className="cnx-workspace-sidebar rounded-2xl border border-[#E5EAF2] bg-white p-5" aria-labelledby="task-discussion-title"><div className="flex items-center justify-between gap-3"><h2 id="task-discussion-title" className="font-semibold text-[#172033]">Task discussion</h2>{selected ? <span className="rounded-full bg-[#EEF2FF] px-2.5 py-1 text-xs font-semibold text-[#3654C7]">{commentCounts[selectedTask] ?? comments.length} comments</span> : null}</div>{selected?<><p className="mt-1 text-xs text-[#65738B]">{selected.title}</p><div className="mt-4 max-h-64 space-y-3 overflow-y-auto" aria-live="polite" aria-relevant="additions text">{comments.length?comments.map(comment=><div key={comment.id} className="rounded-xl bg-[#F7F9FC] p-3"><p className="text-xs text-[#65738B]">{members.find(m=>m.member.user_id===comment.author_id)?.profile?.display_name??(comment.author_id===userId?'You':'Team member')} · {new Date(comment.created_at).toLocaleString()}</p><p className="mt-1 whitespace-pre-wrap text-sm text-[#344158]">{comment.body}</p></div>):<p className="text-xs text-[#8995A9]">No comments on this task yet.</p>}</div><form onSubmit={addComment} className="mt-4"><textarea rows={2} value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} placeholder="Add a task comment…" className={inputClass}/><button disabled={busy||!commentDraft.trim()} className="mt-2 w-full rounded-xl bg-[#172033] px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50">Add comment</button></form></>:<p className="mt-3 text-sm leading-6 text-[#8995A9]">Select a task to view its comments and discuss progress with your team.</p>}</section>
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
