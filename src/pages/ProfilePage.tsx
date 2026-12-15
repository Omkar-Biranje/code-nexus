import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AlertCircle, ArrowRight, CheckCircle2, ChevronDown, CircleHelp, GraduationCap, MessageCircle, Plus, Save, ShieldCheck, Sparkles, Trash2, UserRound } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import type { Tables, TablesInsert } from '../types/database'
import { getProfileCompletionItems, getProfileCompletionPercentage } from '../lib/profileCompleteness'

type StudentProfile = Tables<'student_profiles'>
type StudentSkill = Tables<'student_skills'>
type NotificationPreference = Tables<'notification_preferences'>

type SkillDraft = { skill_name: string; proficiency: number; evidence_note: string }

const emptySkill: SkillDraft = { skill_name: '', proficiency: 2, evidence_note: '' }

function ProfilePage() {
  const supabase = getSupabaseClient()
  const [userId, setUserId] = useState('')
  const [email, setEmail] = useState('')
  const [profile, setProfile] = useState<StudentProfile | null>(null)
  const [skills, setSkills] = useState<StudentSkill[]>([])
  const [notificationPreference, setNotificationPreference] = useState<NotificationPreference | null>(null)
  const [whatsappPhone, setWhatsappPhone] = useState('')
  const [interestsInput, setInterestsInput] = useState('')
  const [preferredRolesInput, setPreferredRolesInput] = useState('')
  const [availabilityInput, setAvailabilityInput] = useState('')
  const [whatsappConsent, setWhatsappConsent] = useState(false)
  const [whatsappCode, setWhatsappCode] = useState('')
  const [whatsappBusinessNumber, setWhatsappBusinessNumber] = useState('')
  const [whatsappBusy, setWhatsappBusy] = useState(false)
  const [whatsappMessage, setWhatsappMessage] = useState('')
  const [whatsappError, setWhatsappError] = useState('')
  const [draft, setDraft] = useState<SkillDraft>(emptySkill)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [showCompletionChecklist, setShowCompletionChecklist] = useState(false)

  const loadProfile = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured. Add the public Vite Supabase URL and publishable key.')
      setLoading(false)
      return
    }

    setLoading(true)
    setError('')
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError || !authData.user) {
      setError(authError?.message ?? 'Sign in to manage your student profile.')
      setLoading(false)
      return
    }

    const user = authData.user
    setUserId(user.id)
    setEmail(user.email ?? '')
    const metadata = (user.user_metadata ?? {}) as Record<string, unknown>
    const metadataName = typeof metadata.full_name === 'string' ? metadata.full_name.trim() : ''
    const emailName = user.email?.split('@')[0]?.trim() ?? ''
    const fallbackName = (metadataName.length >= 2 ? metadataName : emailName.length >= 2 ? emailName : 'Student').slice(0, 100)

    const { data: existingProfile, error: profileError } = await supabase
      .from('student_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()

    if (profileError) {
      setError(profileError.message)
      setLoading(false)
      return
    }

    let currentProfile = existingProfile
    if (!currentProfile) {
      const initialProfile: TablesInsert<'student_profiles'> = {
        user_id: user.id,
        display_name: fallbackName,
        college: typeof metadata.college === 'string' ? metadata.college : null,
        branch: typeof metadata.branch === 'string' ? metadata.branch : null,
      }
      const { data: createdProfile, error: createError } = await supabase
        .from('student_profiles')
        .upsert(initialProfile, { onConflict: 'user_id', ignoreDuplicates: true })
        .select('*')
        .maybeSingle()
      if (createError) {
        setError(createError.message)
        setLoading(false)
        return
      }

      // A database trigger or another tab may have created this profile first.
      if (createdProfile) {
        currentProfile = createdProfile
      } else {
        const { data: concurrentProfile, error: reloadError } = await supabase
          .from('student_profiles')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle()
        if (reloadError || !concurrentProfile) {
          setError(reloadError?.message ?? 'Your student profile could not be loaded. Please refresh and try again.')
          setLoading(false)
          return
        }
        currentProfile = concurrentProfile
      }
    }

    const [skillResult, preferenceResult] = await Promise.all([
      supabase.from('student_skills')
        .select('*')
        .eq('user_id', user.id)
        .order('skill_name', { ascending: true }),
      supabase.from('notification_preferences')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle(),
    ])

    if (skillResult.error) {
      setError(skillResult.error.message)
    } else {
      setSkills(skillResult.data ?? [])
    }

    if (preferenceResult.error) {
      setError(preferenceResult.error.message)
    } else if (preferenceResult.data) {
      setNotificationPreference(preferenceResult.data)
      setWhatsappPhone(preferenceResult.data.whatsapp_phone ?? '')
    } else {
      const { data: createdPreference, error: createPreferenceError } = await supabase
        .from('notification_preferences')
        .upsert({ user_id: user.id }, { onConflict: 'user_id', ignoreDuplicates: true })
        .select('*')
        .maybeSingle()
      if (createPreferenceError) {
        setError(createPreferenceError.message)
      } else if (createdPreference) {
        setNotificationPreference(createdPreference)
        setWhatsappPhone(createdPreference.whatsapp_phone ?? '')
      } else {
        // The auth trigger or another browser tab may have inserted the row first.
        const { data: concurrentPreference, error: reloadPreferenceError } = await supabase
          .from('notification_preferences')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle()
        if (reloadPreferenceError || !concurrentPreference) setError(reloadPreferenceError?.message ?? 'Notification settings could not be loaded. Refresh and try again.')
        else {
          setNotificationPreference(concurrentPreference)
          setWhatsappPhone(concurrentPreference.whatsapp_phone ?? '')
        }
      }
    }

    setProfile(currentProfile)
    setInterestsInput((currentProfile.interests ?? []).filter(Boolean).join(', '))
    setPreferredRolesInput((currentProfile.preferred_roles ?? []).filter(Boolean).join(', '))
    setAvailabilityInput(availabilitySlots(currentProfile.availability).join(', '))
    setLoading(false)
  }, [supabase])



  // The effect starts an asynchronous Supabase request; state updates occur after network responses.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void loadProfile() }, [loadProfile])

  const profileCompletionItems = useMemo(() => getProfileCompletionItems({
    displayName: profile?.display_name,
    college: profile?.college,
    branch: profile?.branch,
    semester: profile?.semester,
    bio: profile?.bio,
    skillCount: skills.length,
    interestCount: splitList(interestsInput).length,
    preferredRoleCount: splitList(preferredRolesInput).length,
    availabilityCount: splitList(availabilityInput).length,
    githubUrl: profile?.github_url,
    linkedInUrl: profile?.linkedin_url,
  }), [profile, skills.length, interestsInput, preferredRolesInput, availabilityInput])
  const completeness = useMemo(
    () => getProfileCompletionPercentage(profileCompletionItems),
    [profileCompletionItems],
  )

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !profile || !userId) return
    setSaving(true)
    setError('')
    setNotice('')
    const displayName = profile.display_name.trim()
    if (displayName.length < 2) {
      setError('Display name must contain at least two non-space characters.')
      setSaving(false)
      return
    }
    const interests = splitList(interestsInput)
    const preferredRoles = splitList(preferredRolesInput)
    const availability = { slots: splitList(availabilityInput) }
    const { data: savedProfile, error: saveError } = await supabase
      .from('student_profiles')
      .update({
        display_name: displayName,
        college: profile.college?.trim() || null,
        branch: profile.branch?.trim() || null,
        semester: profile.semester,
        country: profile.country?.trim() || null,
        timezone: profile.timezone?.trim() || null,
        bio: profile.bio?.trim() || null,
        interests,
        preferred_roles: preferredRoles,
        availability,
        experience_level: profile.experience_level,
        discoverable: profile.discoverable,
        github_url: profile.github_url?.trim() || null,
        linkedin_url: profile.linkedin_url?.trim() || null,
      })
      .eq('user_id', userId)
      .select('*')
      .maybeSingle()

    if (saveError) setError(saveError.message)
    else if (!savedProfile) setError('No profile row was updated. Refresh the page and check your profile access before saving again.')
    else {
      setProfile(savedProfile)
      setInterestsInput((savedProfile.interests ?? []).filter(Boolean).join(', '))
      setPreferredRolesInput((savedProfile.preferred_roles ?? []).filter(Boolean).join(', '))
      setAvailabilityInput(availabilitySlots(savedProfile.availability).join(', '))
      setNotice('Profile saved. Your latest details are now loaded from your account.')
    }
    setSaving(false)
  }

  function updateProfile<K extends keyof StudentProfile>(key: K, value: StudentProfile[K]) {
    setProfile(current => current ? { ...current, [key]: value } : current)
  }

  async function addSkill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !userId) return
    const name = draft.skill_name.trim()
    if (!name) return
    setSaving(true)
    setError('')
    const { data, error: addError } = await supabase
      .from('student_skills')
      .insert({
        user_id: userId,
        skill_name: name,
        proficiency: draft.proficiency,
        evidence_note: draft.evidence_note.trim() || null,
      })
      .select('*')
      .single()

    if (addError) setError(addError.code === '23505' ? 'That skill is already in your profile.' : addError.message)
    else {
      setSkills(current => [...current, data].sort((a, b) => a.skill_name.localeCompare(b.skill_name)))
      setDraft(emptySkill)
      setNotice('Skill added.')
    }
    setSaving(false)
  }

  async function removeSkill(skillId: string) {
    if (!supabase) return
    setSaving(true)
    setError('')
    const { data: removedSkill, error: removeError } = await supabase
      .from('student_skills')
      .delete()
      .eq('id', skillId)
      .eq('user_id', userId)
      .select('id')
      .maybeSingle()
    if (removeError) setError(removeError.message)
    else if (!removedSkill) setError('That skill was not removed. Refresh the profile and try again.')
    else setSkills(current => current.filter(skill => skill.id !== skillId))
    setSaving(false)
  }

  async function requestWhatsAppLink() {
    if (!supabase || !userId) return
    if (!whatsappConsent) {
      setWhatsappError('Please confirm that you agree to receive WhatsApp notifications.')
      return
    }
    setWhatsappBusy(true)
    setWhatsappError('')
    setWhatsappMessage('')
    setWhatsappCode('')
    const { data, error: invokeError } = await supabase.functions.invoke<{
      ok?: boolean
      connected?: boolean
      alreadyLinked?: boolean
      pendingVerification?: boolean
      code?: string
      expiresAt?: string
      businessNumber?: string | null
      error?: string
      configurationMissing?: string[]
    }>('whatsapp-link-code', {
      body: { action: 'link', phone: whatsappPhone, consent: true },
    })

    if (invokeError || !data?.ok) {
      let message = data?.error ?? invokeError?.message ?? 'Could not start WhatsApp phone verification.'
      if (invokeError && 'context' in invokeError && invokeError.context instanceof Response) {
        try {
          const failure = await invokeError.context.clone().json() as {
            error?: string
            configurationMissing?: string[]
          }
          if (failure.error) {
            const missing = failure.configurationMissing?.length
              ? ` Missing settings: ${failure.configurationMissing.join(', ')}.`
              : ''
            message = `${failure.error}${missing}`
          }
        } catch {
          // Keep the SDK error when the Edge Function response is not JSON.
        }
      }
      setWhatsappError(message)
    } else {
      setWhatsappBusinessNumber(data.businessNumber ?? '')
      if (data.alreadyLinked) {
        setWhatsappMessage('This number is already verified and connected.')
        setWhatsappCode('')
      } else if (data.code) {
        setWhatsappCode(data.code)
        setWhatsappMessage('Send the linking command from this number before the code expires.')
      } else {
        setWhatsappError('The linking service did not return a verification code.')
      }
      const { data: refreshedPreference } = await supabase.from('notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle()
      if (refreshedPreference) setNotificationPreference(refreshedPreference)
    }
    setWhatsappBusy(false)
  }

  async function disconnectWhatsApp() {
    if (!supabase) return
    setWhatsappBusy(true)
    setWhatsappError('')
    setWhatsappMessage('')
    const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>(
      'whatsapp-link-code',
      { body: { action: 'disconnect' } },
    )
    if (invokeError || !data?.ok) {
      setWhatsappError(data?.error ?? invokeError?.message ?? 'Could not disconnect WhatsApp.')
    } else {
      setWhatsappCode('')
      setWhatsappConsent(false)
      setWhatsappMessage('WhatsApp notifications have been disconnected. In-app notifications remain enabled.')
      const { data: refreshedPreference } = await supabase.from('notification_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle()
      if (refreshedPreference) setNotificationPreference(refreshedPreference)
    }
    setWhatsappBusy(false)
  }

  if (loading) {
    return <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8"><div className="animate-pulse rounded-3xl border border-[#E5EAF2] bg-white p-8"><div className="h-6 w-48 rounded bg-[#E9EEF6]" /><div className="mt-5 h-28 rounded-2xl bg-[#F2F5FA]" /><div className="mt-5 h-28 rounded-2xl bg-[#F2F5FA]" /></div></section>
  }

  if (error && !profile) {
    return <section className="mx-auto max-w-3xl px-4 py-16 sm:px-6"><div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-rose-800"><AlertCircle className="mb-3 h-5 w-5" />{error}<button onClick={() => void loadProfile()} className="mt-4 block text-sm font-semibold underline">Try again</button></div></section>
  }

  if (!profile) return null

  return (
    <section className="cnx-page-shell mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
      <div className="grid gap-8 lg:grid-cols-[0.7fr_1.3fr]">
        <aside className="space-y-5">
          <div className="cnx-card-3d rounded-3xl bg-gradient-to-br from-[#172033] via-[#202C49] to-[#343A78] p-7 text-white shadow-xl shadow-[#172033]/10">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10"><UserRound className="h-6 w-6" /></div>
            <p className="mt-7 text-xs font-semibold uppercase tracking-[0.18em] text-[#AFC0FF]">Your student profile</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">{profile.display_name}</h1>
            <p className="mt-2 break-all text-sm text-white/65">{email}</p>
            <div className="mt-7 flex items-end justify-between"><span className="text-sm text-white/70">Profile completeness</span><strong className="text-2xl">{completeness}%</strong></div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-[#AFC0FF] transition-all" style={{ width: `${completeness}%` }} /></div>
            <p className="mt-5 text-xs leading-5 text-white/60">A more complete profile gives the matching engine better evidence. Completeness is not a match score.</p>
            <button
              type="button"
              onClick={() => setShowCompletionChecklist((visible) => !visible)}
              aria-expanded={showCompletionChecklist}
              aria-controls="profile-completion-checklist"
              className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {showCompletionChecklist ? 'Hide completion checklist' : 'What counts toward completion?'}
              <ChevronDown className={`h-4 w-4 transition-transform ${showCompletionChecklist ? 'rotate-180' : ''}`} />
            </button>
            {showCompletionChecklist ? (
              <ul id="profile-completion-checklist" className="mt-3 space-y-2 rounded-2xl border border-white/15 bg-white/5 p-3">
                {profileCompletionItems.map((item) => (
                  <li key={item.key} className="flex items-center gap-2 text-xs leading-5">
                    <CheckCircle2 className={`h-4 w-4 shrink-0 ${item.complete ? 'text-emerald-300' : 'text-white/35'}`} />
                    <span className={item.complete ? 'text-white/85' : 'text-white/65'}>{item.label}</span>
                    <span className="ml-auto text-[10px] text-white/45">{item.complete ? 'Done' : 'To do'}</span>
                  </li>
                ))}
                <li className="border-t border-white/10 pt-2 text-[11px] leading-5 text-white/60">
                  GitHub and LinkedIn links are optional and never affect this percentage.
                </li>
              </ul>
            ) : null}
          </div>
          <div className="cnx-card-3d rounded-3xl border border-[#E5EAF2] bg-white p-6">
            <div className="flex items-center gap-2 font-semibold text-[#172033]"><Sparkles className="h-4 w-4 text-[#4263EB]" /> Why complete this?</div>
            <p className="mt-3 text-sm leading-6 text-[#65738B]">Your skills, interests, role preferences and availability help explain teammate fit and highlight a team's missing skills. You control whether other students can discover your profile.</p>
            <Link to="/teams" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB]">Explore teams <ArrowRight className="h-4 w-4" /></Link>
          </div>
          <div className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-semibold text-[#172033]">Profile snapshot</h2>
              <span className={profile.discoverable ? 'rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700' : 'rounded-full bg-[#F2F4F7] px-2.5 py-1 text-xs font-semibold text-[#65738B]'}>{profile.discoverable ? 'Discoverable' : 'Private'}</span>
            </div>
            <dl className="mt-4 space-y-3 text-sm">
              <div><dt className="text-xs text-[#8995A9]">College and branch</dt><dd className="mt-0.5 font-medium text-[#34445E]">{[profile.college, profile.branch, profile.semester ? 'Semester ' + profile.semester : null].filter(Boolean).join(' · ') || 'Not added yet'}</dd></div>
              <div><dt className="text-xs text-[#8995A9]">Interests</dt><dd className="mt-0.5 text-[#52627A]">{interestsInput || 'Not added yet'}</dd></div>
              <div><dt className="text-xs text-[#8995A9]">Preferred roles</dt><dd className="mt-0.5 text-[#52627A]">{preferredRolesInput || 'Not added yet'}</dd></div>
              <div><dt className="text-xs text-[#8995A9]">Skills</dt><dd className="mt-0.5 text-[#52627A]">{skills.map(skill => skill.skill_name).filter(Boolean).join(', ') || 'No skills added yet'}</dd></div>
              <div><dt className="text-xs text-[#8995A9]">Availability</dt><dd className="mt-0.5 text-[#52627A]">{availabilityInput || 'Not added yet'}</dd></div>
            </dl>
            <p className="mt-4 border-t border-[#EEF1F6] pt-3 text-xs leading-5 text-[#8995A9]">This snapshot reflects the details saved in your account. Teammates only see fields allowed by your profile visibility and sharing settings.</p>
          </div>
        </aside>

        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4263EB]">Discover • Match • Build</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#172033]">Build your profile</h2>
            <p className="mt-2 text-sm leading-6 text-[#65738B]">Add accurate details and skills. Your proficiency is self-reported; add evidence such as coursework or projects where useful.</p>
          </div>

          {error ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div> : null}
          {notice ? <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="mr-2 inline h-4 w-4" />{notice}</div> : null}

          <form onSubmit={saveProfile} className="cnx-card-3d rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-2 text-lg font-semibold"><GraduationCap className="h-5 w-5 text-[#4263EB]" /> Academic and personal details</div>
            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <Field label="Display name"><input required maxLength={100} value={profile.display_name} onChange={e => updateProfile('display_name', e.target.value)} className={inputClass} /></Field>
              <Field label="College"><input maxLength={150} value={profile.college ?? ''} onChange={e => updateProfile('college', e.target.value)} className={inputClass} /></Field>
              <Field label="Branch"><input maxLength={80} value={profile.branch ?? ''} onChange={e => updateProfile('branch', e.target.value)} placeholder="CSE, ECE, ..." className={inputClass} /></Field>
              <Field label="Semester"><select value={profile.semester ?? ''} onChange={e => updateProfile('semester', e.target.value ? Number(e.target.value) : null)} className={inputClass}><option value="">Not set</option>{Array.from({length:12}, (_,i) => <option key={i+1} value={i+1}>{i+1}</option>)}</select></Field>
              <Field label="Experience level"><select value={profile.experience_level} onChange={e => updateProfile('experience_level', e.target.value)} className={inputClass}><option value="beginner">Beginner</option><option value="intermediate">Intermediate</option><option value="advanced">Advanced</option></select></Field>
              <Field label="Country"><input maxLength={80} value={profile.country ?? ''} onChange={e => updateProfile('country', e.target.value)} placeholder="India" className={inputClass} /></Field>
              <Field label="Timezone"><input maxLength={80} value={profile.timezone ?? ''} onChange={e => updateProfile('timezone', e.target.value)} placeholder="Asia/Kolkata" className={inputClass} /></Field>
              <div>
                <Field label="GitHub URL (optional)"><div className="relative"><span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#8995A9]">GH</span><input type="url" value={profile.github_url ?? ''} onChange={e => updateProfile('github_url', e.target.value)} placeholder="https://github.com/..." className={`${inputClass} pl-9`} /></div></Field>
                <p className="mt-1.5 text-xs leading-5 text-[#8995A9]">Optional. Adding a GitHub link is your choice and does not affect profile completion.</p>
              </div>
              <div>
                <Field label="LinkedIn URL (optional)"><input type="url" value={profile.linkedin_url ?? ''} onChange={e => updateProfile('linkedin_url', e.target.value)} placeholder="Skip this if you don't have LinkedIn yet" className={inputClass} /></Field>
                <p className="mt-1.5 text-xs leading-5 text-[#8995A9]">Completely optional. You do not need a LinkedIn account to use Code Nexus or find teammates.</p>
              </div>
              <div className="sm:col-span-2"><Field label="Short bio"><textarea maxLength={800} rows={3} value={profile.bio ?? ''} onChange={e => updateProfile('bio', e.target.value)} placeholder="What are you learning or hoping to build?" className={inputClass} /></Field></div>
              <div className="sm:col-span-2">
                <TagPicker label="What are you interested in?" value={splitList(interestsInput)} onChange={values => setInterestsInput(values.join(', '))} suggestions={['AI / Machine Learning','Web Development','App Development','Cybersecurity','Robotics','FinTech','Healthcare','Sustainability','Education','Gaming','IoT','Open Source']} placeholder="Add another interest" help="Pick a few topics you enjoy. You can choose more than one or add your own." />
              </div>
              <div className="sm:col-span-2">
                <TagPicker label="What would you like to do in a team?" value={splitList(preferredRolesInput)} onChange={values => setPreferredRolesInput(values.join(', '))} suggestions={['Frontend Developer','Backend Developer','Full-stack Developer','UI / UX Design','AI / ML','Research','Hardware / IoT','Testing','Product Ideas','Pitch / Presentation']} placeholder="Add a role you like" help="Choose roles you want to try—not only roles you already know." />
              </div>
              <div className="sm:col-span-2">
                <TagPicker label="When are you usually available?" value={splitList(availabilityInput)} onChange={values => setAvailabilityInput(values.join(', '))} suggestions={['Weekday evenings','Weekends','Mornings','After college','College breaks','Flexible schedule']} placeholder="Add your own time window" help="Only the availability tags you choose are used in matching. Leave this empty when you are unsure." />
              </div>
            </div>
            <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#DCE3EF] bg-[#F8FAFD] p-4"><input type="checkbox" checked={profile.discoverable} onChange={e => updateProfile('discoverable', e.target.checked)} className="mt-1 h-4 w-4 accent-[#4263EB]" /><span><span className="block text-sm font-semibold text-[#172033]">Allow other students to discover my profile</span><span className="mt-1 block text-xs leading-5 text-[#65738B]">Off by default. When enabled, your profile and skill details can appear in teammate matching. You can turn this off at any time.</span></span></label>
            <div className="mt-6 flex justify-end"><button disabled={saving} type="submit" className="inline-flex items-center gap-2 rounded-xl bg-[#4263EB] px-5 py-3 text-sm font-semibold text-white hover:bg-[#3556d8] disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Saving…' : 'Save profile'}</button></div>
          </form>

          <section className="cnx-card-3d rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center justify-between gap-4"><div><div className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-[#4263EB]" /> Skills and experience</div><p className="mt-1 text-sm text-[#65738B]">Rate yourself from 1 (learning) to 5 (confident). Include evidence when possible.</p></div><span className="rounded-full bg-[#EEF2FF] px-3 py-1 text-xs font-semibold text-[#4263EB]">{skills.length} skills</span></div>
            <div className="mt-5 space-y-3">
              {skills.length ? skills.map(skill => <div key={skill.id} className="cnx-card-3d flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5EAF2] p-4"><div><p className="font-semibold text-[#172033]">{skill.skill_name}</p><p className="mt-1 text-xs text-[#65738B]">Proficiency {skill.proficiency}/5{skill.evidence_note ? ` • ${skill.evidence_note}` : ' • Self-reported'}</p></div><button disabled={saving} aria-label={`Remove ${skill.skill_name}`} onClick={() => void removeSkill(skill.id)} className="rounded-lg p-2 text-[#8995A9] hover:bg-rose-50 hover:text-rose-700"><Trash2 className="h-4 w-4" /></button></div>) : <div className="rounded-2xl border border-dashed border-[#DCE3EF] p-5 text-sm text-[#65738B]">No skills added yet. Add your current skills—even beginner-level ones count.</div>}
            </div>
            <div className="mt-5 rounded-2xl border border-[#E8EDF6] bg-[#F8FAFD] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#718096]">Quick add examples</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {['C programming','HTML / CSS','Python','Java','JavaScript','Figma','Git / GitHub','Arduino'].map(name => <button key={name} type="button" onClick={() => setDraft(current => ({ ...current, skill_name: name }))} className="cnx-skill-suggestion">{name}</button>)}
              </div>
            </div>
            <form onSubmit={addSkill} className="mt-3 grid gap-3 rounded-2xl bg-[#F7F9FC] p-4">
              <Field label="Skill name"><input required maxLength={80} value={draft.skill_name} onChange={e => setDraft(current => ({ ...current, skill_name: e.target.value }))} placeholder="e.g. C programming" className={inputClass} /></Field>
              <div className="rounded-xl border border-[#E4EAF3] bg-white p-3">
                <div className="flex items-center justify-between gap-3"><span className="text-sm font-semibold text-[#172033]">How confident are you?</span><strong className="text-sm tabular-nums text-[#4059C8]">{draft.proficiency}/5</strong></div>
                <input aria-label="Skill proficiency from learning to confident" type="range" min="1" max="5" step="1" value={draft.proficiency} onChange={e => setDraft(current => ({ ...current, proficiency: Number(e.target.value) }))} className="cnx-proficiency-slider mt-3 w-full" />
                <div className="flex justify-between text-[11px] text-[#8995A9]"><span>Just learning</span><span>Confident</span></div>
              </div>
              <div><Field label="Evidence (optional)"><input maxLength={300} value={draft.evidence_note} onChange={e => setDraft(current => ({ ...current, evidence_note: e.target.value }))} placeholder="Coursework, a small project, a class assignment…" className={inputClass} /></Field></div>
              <div className="sm:col-span-2 flex justify-end"><button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl border border-[#CAD4E4] bg-white px-4 py-2.5 text-sm font-semibold text-[#172033] hover:border-[#4263EB] disabled:opacity-50"><Plus className="h-4 w-4" /> Add skill</button></div>
            </form>
            <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[#8995A9]"><CircleHelp className="mt-0.5 h-4 w-4 shrink-0" /> Skill levels are self-reported, not independently assessed. Add evidence to help teammates understand your experience.</p>
          </section>
          <section className="rounded-3xl border border-[#E5EAF2] bg-white p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EAF7F3] text-[#16866B]"><MessageCircle className="h-5 w-5" /></span>
              <div><h2 className="text-lg font-semibold text-[#172033]">WhatsApp bot and notifications</h2><p className="mt-1 text-sm text-[#65738B]">Connect a phone number to receive opted-in team and hackathon updates.</p></div>
            </div>
            <div className="mt-5 rounded-2xl bg-[#F7F9FC] p-4">
              {notificationPreference?.whatsapp_enabled && notificationPreference.whatsapp_verified_at && !notificationPreference.whatsapp_opted_out_at
                ? <p className="flex items-center gap-2 text-sm font-semibold text-[#16866B]"><ShieldCheck className="h-4 w-4"/> Verified and connected · {notificationPreference.whatsapp_phone}</p>
                : notificationPreference?.whatsapp_enabled && notificationPreference.whatsapp_opted_in_at
                  ? <p className="text-sm font-semibold text-amber-700">Consent saved · phone verification is still pending</p>
                  : <p className="text-sm font-medium text-[#65738B]">Not connected. Your in-app notifications continue to work.</p>}
              <p className="mt-2 text-xs leading-5 text-[#65738B]">The bot supports HELP, TASKS, TEAMS and DEADLINES. Send STOP at any time to opt out. START does not re-enable messages; you must opt in again here.</p>
            </div>
            {whatsappError ? <div role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{whatsappError}</div> : null}
            {whatsappMessage ? <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{whatsappMessage}</div> : null}
            {whatsappCode ? <div className="mt-4 rounded-2xl border border-[#C9D5FF] bg-[#F5F7FF] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#4263EB]">One-time verification code</p>
              <p className="mt-2 text-2xl font-bold tracking-[0.2em] text-[#172033]">{whatsappCode}</p>
              <p className="mt-2 text-sm leading-6 text-[#65738B]">From the phone number you entered, send <strong>LINK {whatsappCode}</strong> to <strong>{whatsappBusinessNumber || 'the Code Nexus WhatsApp Business number'}</strong>. This code expires in 10 minutes and can be used once.</p>
              {!whatsappBusinessNumber ? <p className="mt-2 text-xs text-amber-700">The business display number is not configured on this staging deployment yet.</p> : null}
            </div> : null}
            <div className="mt-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <Field label="WhatsApp number (international format)">
                <input type="tel" inputMode="tel" autoComplete="tel" value={whatsappPhone} onChange={e=>setWhatsappPhone(e.target.value)} placeholder="+919876543210" className={inputClass}/>
              </Field>
              <button type="button" disabled={whatsappBusy || !whatsappPhone.trim() || (notificationPreference?.whatsapp_enabled === true && notificationPreference.whatsapp_verified_at !== null && notificationPreference.whatsapp_phone === whatsappPhone)}
                onClick={()=>void requestWhatsAppLink()}
                className="rounded-xl bg-[#16866B] px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >{whatsappBusy?'Working…':notificationPreference?.whatsapp_enabled && !notificationPreference.whatsapp_verified_at?'Send verification code':'Connect WhatsApp'}</button>
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#DCE3EF] bg-white p-4">
              <input type="checkbox" checked={whatsappConsent} onChange={e=>setWhatsappConsent(e.target.checked)} className="mt-1 h-4 w-4 accent-[#16866B]"/>
              <span className="text-sm leading-6 text-[#47556B]">I explicitly agree to receive Code Nexus team, task and hackathon deadline notifications on this WhatsApp number. I understand I can send STOP or disconnect here at any time.</span>
            </label>
            {notificationPreference?.whatsapp_enabled || notificationPreference?.whatsapp_phone
              ? <button type="button" disabled={whatsappBusy} onClick={()=>void disconnectWhatsApp()} className="mt-4 rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 disabled:opacity-50">Disconnect WhatsApp</button>
              : null}
          </section>
          <div className="flex justify-between"><Link to="/dashboard" className="text-sm font-semibold text-[#4263EB]">Back to dashboard</Link><Link to="/teams" className="inline-flex items-center gap-2 text-sm font-semibold text-[#4263EB]">Find teammates <ArrowRight className="h-4 w-4" /></Link></div>
        </div>
      </div>
    </section>
  )
}

const inputClass = 'w-full rounded-xl border border-[#DCE3EF] bg-white px-3 py-3 text-sm text-[#172033] outline-none transition placeholder:text-[#9AA5B5] focus:border-[#4263EB] focus:ring-4 focus:ring-[#4263EB]/10'

function TagPicker({ label, value, onChange, suggestions, placeholder, help }: {
  label: string
  value: string[]
  onChange: (next: string[]) => void
  suggestions: string[]
  placeholder: string
  help: string
}) {
  const [customValue, setCustomValue] = useState('')
  function addTag(raw: string) {
    const candidates = raw.split(',').map(item => item.trim().replace(/\s+/g, ' ')).filter(Boolean)
    if (!candidates.length) return
    const next = [...value]
    for (const candidate of candidates) {
      if (next.length >= 20) break
      if (!next.some(item => item.toLocaleLowerCase() === candidate.toLocaleLowerCase())) next.push(candidate)
    }
    onChange(next)
    setCustomValue('')
  }
  function toggleSuggestion(tag: string) {
    const exists = value.some(item => item.toLocaleLowerCase() === tag.toLocaleLowerCase())
    onChange(exists ? value.filter(item => item.toLocaleLowerCase() !== tag.toLocaleLowerCase()) : [...value, tag].slice(0, 20))
  }
  return (
    <div className="cnx-tag-picker">
      <div className="mb-2 flex items-center justify-between gap-3"><span className="text-sm font-semibold text-[#172033]">{label}</span><span className="text-[11px] text-[#8A96A9]">{value.length}/20 selected</span></div>
      {value.length ? <div className="mb-3 flex flex-wrap gap-2">{value.map(tag => <button key={tag} type="button" onClick={() => onChange(value.filter(item => item !== tag))} className="cnx-selected-tag" aria-label={'Remove ' + tag}>{tag}<span aria-hidden="true">×</span></button>)}</div> : <p className="mb-3 text-xs text-[#8995A9]">Nothing selected yet. Choose suggestions below or add your own.</p>}
      <div className="flex flex-wrap gap-2">
        {suggestions.map(tag => {
          const selected = value.some(item => item.toLocaleLowerCase() === tag.toLocaleLowerCase())
          return <button key={tag} type="button" aria-pressed={selected} onClick={() => toggleSuggestion(tag)} className={selected ? 'cnx-tag-option is-selected' : 'cnx-tag-option'}>{selected ? '✓ ' : '+ '}{tag}</button>
        })}
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input value={customValue} onChange={event => setCustomValue(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addTag(customValue) } }} placeholder={placeholder} className={inputClass} />
        <button type="button" disabled={!customValue.trim() || value.length >= 20} onClick={() => addTag(customValue)} className="cnx-add-tag-button">Add</button>
      </div>
      <p className="mt-2 text-xs leading-5 text-[#8995A9]">{help}</p>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0"><span className="mb-2 block text-sm font-semibold text-[#172033]">{label}</span>{children}</label>
}

function splitList(value: string): string[] {
  return [...new Set(value.split(',').map(item => item.trim()).filter(Boolean))].slice(0, 20)
}

function availabilitySlots(value: StudentProfile['availability']): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return []
  const slots = value.slots
  return Array.isArray(slots) ? slots.filter((item): item is string => typeof item === 'string') : []
}

export default ProfilePage
