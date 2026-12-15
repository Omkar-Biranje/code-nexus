import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Bell, CheckCheck, Circle, Inbox, RefreshCw } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import type { Tables } from '../types/database'

type Notification=Tables<'user_notifications'>

function NotificationsPage(){
  const supabase=getSupabaseClient()
  const [userId,setUserId]=useState('')
  const [items,setItems]=useState<Notification[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [filter,setFilter]=useState<'all'|'unread'>('all')
  const [busyId,setBusyId]=useState('')

  const load=useCallback(async()=>{
    if(!supabase){setError('Notifications are temporarily unavailable. Please try again later.');setLoading(false);return}
    const {data:auth,error:authError}=await supabase.auth.getUser()
    if(authError||!auth.user){setError(authError?.message??'Sign in to view notifications.');setLoading(false);return}
    setUserId(auth.user.id)
    const query=supabase.from('user_notifications').select('*').eq('user_id',auth.user.id).order('created_at',{ascending:false}).limit(100)
    const {data,error:loadError}=await query
    if(loadError)setError(loadError.message)
    else{setError('');setItems(data??[])}
    setLoading(false)
  },[supabase])

  // The effect starts an asynchronous Supabase request; state updates occur after network responses.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(()=>{void load()},[load])

  useEffect(()=>{
    if(!supabase||!userId)return
    const channel=supabase.channel(`notifications-page-${userId}`)
      .on('postgres_changes',{event:'*',schema:'public',table:'user_notifications',filter:`user_id=eq.${userId}`},()=>{void load()})
      .subscribe()
    return()=>{void supabase.removeChannel(channel)}
  },[supabase,userId,load])

  const visible=filter==='unread'?items.filter(item=>!item.read_at):items
  const unreadCount=items.filter(item=>!item.read_at).length

  async function markRead(item:Notification){
    if(!supabase||item.read_at||busyId)return
    setBusyId(item.id)
    setError('')
    const readAt=new Date().toISOString()
    try{
      const {data,error:updateError}=await supabase.from('user_notifications').update({read_at:readAt}).eq('id',item.id).eq('user_id',userId).is('read_at',null).select('id')
      if(updateError)setError(updateError.message)
      else if(!data?.length)await load()
      else setItems(current=>current.map(row=>row.id===item.id?{...row,read_at:readAt}:row))
    }catch(error){
      setError(error instanceof Error?error.message:'Could not mark this notification as read.')
    }finally{
      setBusyId('')
    }
  }

  async function markAllRead(){
    if(!supabase||!unreadCount||busyId)return
    setBusyId('all')
    setError('')
    const readAt=new Date().toISOString()
    try{
      const {data,error:updateError}=await supabase.from('user_notifications').update({read_at:readAt}).eq('user_id',userId).is('read_at',null).select('id')
      if(updateError)setError(updateError.message)
      else if(!data?.length)await load()
      else {
        const changedIds=new Set(data.map(row=>row.id))
        setItems(current=>current.map(row=>changedIds.has(row.id)?{...row,read_at:readAt}:row))
      }
    }catch(error){
      setError(error instanceof Error?error.message:'Could not mark notifications as read.')
    }finally{
      setBusyId('')
    }
  }

  return <section className="cnx-page-shell mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Stay in the loop</p><h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">Notifications</h1><p className="mt-2 text-sm text-[#65738B]">{unreadCount} unread · updates from your teams and tasks</p></div><div className="flex gap-2"><button onClick={()=>void load()} aria-label="Refresh notifications" className="rounded-xl border border-[#DCE3EF] bg-white p-3 text-[#65738B] hover:text-[#4263EB]"><RefreshCw className="h-4 w-4"/></button><button disabled={!unreadCount||Boolean(busyId)} onClick={()=>void markAllRead()} className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-4 py-3 text-xs font-semibold text-white disabled:opacity-50"><CheckCheck className="h-4 w-4"/> Mark all read</button></div></div>
    {error?<div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>:null}
    <div className="mt-7 inline-flex rounded-xl border border-[#E5EAF2] bg-white p-1"><button onClick={()=>setFilter('all')} className={filter==='all'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm text-[#65738B]'}>All</button><button onClick={()=>setFilter('unread')} className={filter==='unread'?'rounded-lg bg-[#EEF2FF] px-4 py-2 text-sm font-semibold text-[#4263EB]':'rounded-lg px-4 py-2 text-sm text-[#65738B]'}>Unread</button></div>
    <div className="mt-5 overflow-hidden rounded-3xl border border-[#E5EAF2] bg-white">
      {loading?<div className="space-y-4 p-6">{[1,2,3].map(n=><div key={n} className="h-16 animate-pulse rounded-xl bg-[#F2F5FA]"/>)}</div>:visible.length?visible.map(item=><article key={item.id} className={item.read_at?'border-b border-[#EEF1F6] p-5 last:border-b-0':'border-b border-[#EEF1F6] bg-[#F8FAFF] p-5 last:border-b-0'}>
        <div className="flex items-start gap-3"><span className={item.read_at?'mt-1 flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2F5FA] text-[#65738B]':'mt-1 flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2FF] text-[#4263EB]'}><Bell className="h-4 w-4"/></span><div className="min-w-0 flex-1"><div className="flex items-start justify-between gap-3"><div><h2 className="text-sm font-semibold text-[#172033]">{item.title}</h2><p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#65738B]">{item.body}</p></div>{!item.read_at?<Circle className="mt-1 h-2.5 w-2.5 shrink-0 fill-[#4263EB] text-[#4263EB]"/>:null}</div><div className="mt-3 flex flex-wrap items-center gap-4"><span className="text-xs text-[#8995A9]">{new Date(item.created_at).toLocaleString()}</span>{item.target_path?<Link to={item.target_path} onClick={()=>void markRead(item)} className="text-xs font-semibold text-[#4263EB]">Open</Link>:null}{!item.read_at?<button disabled={Boolean(busyId)} onClick={()=>void markRead(item)} className="text-xs font-semibold text-[#65738B] hover:text-[#4263EB]">Mark read</button>:null}</div></div></div>
      </article>):<div className="px-6 py-16 text-center"><Inbox className="mx-auto h-9 w-9 text-[#A4AFBF]"/><h2 className="mt-4 text-lg font-semibold text-[#172033]">You're all caught up</h2><p className="mt-2 text-sm text-[#65738B]">Team invitations, task assignments and project updates will appear here when they happen.</p><Link to="/teams" className="mt-5 inline-block text-sm font-semibold text-[#4263EB]">Explore teams</Link></div>}
    </div>
  </section>
}

export default NotificationsPage
