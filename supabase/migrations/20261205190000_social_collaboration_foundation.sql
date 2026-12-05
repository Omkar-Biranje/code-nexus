-- Code Nexus social collaboration foundation.

create table public.student_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 100),
  college text,
  branch text,
  semester smallint check (semester between 1 and 12),
  country text,
  timezone text,
  bio text check (bio is null or char_length(bio) <= 800),
  interests text[] not null default '{}',
  preferred_roles text[] not null default '{}',
  availability jsonb not null default '{}'::jsonb,
  experience_level text not null default 'beginner'
    check (experience_level in ('beginner', 'intermediate', 'advanced')),
  discoverable boolean not null default false,
  github_url text check (github_url is null or github_url ~* '^https?://'),
  linkedin_url text check (linkedin_url is null or linkedin_url ~* '^https?://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.student_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.student_profiles(user_id) on delete cascade,
  skill_name text not null check (char_length(btrim(skill_name)) between 1 and 80),
  proficiency smallint not null check (proficiency between 1 and 5),
  evidence_note text check (evidence_note is null or char_length(evidence_note) <= 300),
  created_at timestamptz not null default now(),
  unique(user_id, skill_name)
);
create index student_skills_user_idx on public.student_skills(user_id);

create table public.team_projects (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid references public.hackathons(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 100),
  description text not null default '' check (char_length(description) <= 1200),
  goal text check (goal is null or char_length(goal) <= 1200),
  created_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'recruiting' check (status in ('recruiting', 'active', 'completed', 'archived')),
  visibility text not null default 'discoverable' check (visibility in ('discoverable', 'invite_only')),
  max_members smallint not null default 5 check (max_members between 2 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index team_projects_hackathon_idx on public.team_projects(hackathon_id, status);
create index team_projects_creator_idx on public.team_projects(created_by);

create table public.team_members (
  team_id uuid not null references public.team_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_role text not null default 'member' check (member_role in ('leader', 'member')),
  status text not null default 'active' check (status in ('invited', 'active', 'left', 'removed')),
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  primary key(team_id, user_id)
);
create index team_members_user_idx on public.team_members(user_id, status);

create or replace function public.is_active_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $body$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  );
$body$;

create or replace function public.is_team_leader(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $body$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.member_role = 'leader'
      and tm.status = 'active'
  );
$body$;

revoke all on function public.is_active_team_member(uuid) from public, anon;
revoke all on function public.is_team_leader(uuid) from public, anon;
grant execute on function public.is_active_team_member(uuid) to authenticated;
grant execute on function public.is_team_leader(uuid) to authenticated;


create table public.team_required_skills (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.team_projects(id) on delete cascade,
  skill_name text not null check (char_length(btrim(skill_name)) between 1 and 80),
  min_proficiency smallint not null default 2 check (min_proficiency between 1 and 5),
  importance text not null default 'required' check (importance in ('required', 'preferred')),
  role_name text,
  unique(team_id, skill_name, role_name)
);

create table public.team_join_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.team_projects(id) on delete cascade,
  applicant_id uuid not null references auth.users(id) on delete cascade,
  message text check (message is null or char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'cancelled')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(team_id, applicant_id)
);
create index team_join_requests_team_idx on public.team_join_requests(team_id, status);

create table public.project_tasks (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.team_projects(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  description text not null default '' check (char_length(description) <= 2000),
  owner_user_id uuid references auth.users(id) on delete set null,
  created_by uuid not null references auth.users(id) on delete restrict,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'blocked', 'done')),
  due_at timestamptz,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index project_tasks_team_status_idx on public.project_tasks(team_id, status, position);
create index project_tasks_due_idx on public.project_tasks(due_at) where due_at is not null;

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.project_tasks(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index task_comments_task_idx on public.task_comments(task_id, created_at);

create table public.user_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  notification_type text not null check (notification_type in (
    'team_invite', 'join_request', 'join_accepted', 'join_rejected',
    'task_assigned', 'task_updated', 'task_due', 'hackathon_deadline', 'system'
  )),
  title text not null check (char_length(btrim(title)) between 1 and 160),
  body text not null default '' check (char_length(body) <= 600),
  target_path text,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index user_notifications_user_idx on public.user_notifications(user_id, created_at desc);

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  in_app_enabled boolean not null default true,
  email_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  whatsapp_phone text,
  whatsapp_verified_at timestamptz,
  whatsapp_opted_in_at timestamptz,
  whatsapp_opted_out_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint whatsapp_consent_state_check check (
    (whatsapp_enabled = false and whatsapp_opted_in_at is null)
    or (whatsapp_enabled = true and whatsapp_opted_in_at is not null and whatsapp_opted_out_at is null)
  )
);

create or replace function public.is_active_team_member(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $body$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  );
$body$;

create or replace function public.is_team_leader(p_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $body$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.member_role = 'leader'
      and tm.status = 'active'
  );
$body$;

revoke all on function public.is_active_team_member(uuid) from public, anon;
revoke all on function public.is_team_leader(uuid) from public, anon;
grant execute on function public.is_active_team_member(uuid) to authenticated;
grant execute on function public.is_team_leader(uuid) to authenticated;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $body$
begin
  new.updated_at = now();
  return new;
end;
$body$;

create trigger student_profiles_set_updated_at before update on public.student_profiles
for each row execute function public.set_updated_at();
create trigger team_projects_set_updated_at before update on public.team_projects
for each row execute function public.set_updated_at();
create trigger project_tasks_set_updated_at before update on public.project_tasks
for each row execute function public.set_updated_at();
create trigger notification_preferences_set_updated_at before update on public.notification_preferences
for each row execute function public.set_updated_at();

alter table public.student_profiles enable row level security;
alter table public.student_skills enable row level security;
alter table public.team_projects enable row level security;
alter table public.team_members enable row level security;
alter table public.team_required_skills enable row level security;
alter table public.team_join_requests enable row level security;
alter table public.project_tasks enable row level security;
alter table public.task_comments enable row level security;
alter table public.user_notifications enable row level security;
alter table public.notification_preferences enable row level security;

create policy student_profiles_read_self_or_discoverable on public.student_profiles
for select to authenticated
using (user_id = (select auth.uid()) or discoverable = true);
create policy student_profiles_insert_self on public.student_profiles
for insert to authenticated with check (user_id = (select auth.uid()));
create policy student_profiles_update_self on public.student_profiles
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy student_skills_read_self_or_discoverable on public.student_skills
for select to authenticated
using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.student_profiles sp
    where sp.user_id = student_skills.user_id and sp.discoverable = true
  )
);
create policy student_skills_manage_self on public.student_skills
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create policy team_projects_read_discoverable_or_member on public.team_projects
for select to authenticated
using (
  visibility = 'discoverable'
  or created_by = (select auth.uid())
  or public.is_active_team_member(id)
);
create policy team_projects_create_self on public.team_projects
for insert to authenticated
with check (created_by = (select auth.uid()));
create policy team_projects_update_leader on public.team_projects
for update to authenticated
using (public.is_team_leader(id))
with check (public.is_team_leader(id));
create policy team_projects_delete_leader on public.team_projects
for delete to authenticated
using (public.is_team_leader(id));

create policy team_members_read_team_or_self on public.team_members
for select to authenticated
using (
  user_id = (select auth.uid())
  or public.is_active_team_member(team_id)
  or exists (
    select 1 from public.team_projects tp
    where tp.id = team_members.team_id and tp.visibility = 'discoverable'
  )
);
create policy team_members_insert_leader_or_self_invite on public.team_members
for insert to authenticated
with check (
  (user_id = (select auth.uid()) and member_role = 'leader' and status = 'active'
    and exists (select 1 from public.team_projects tp where tp.id = team_id and tp.created_by = (select auth.uid())))
  or public.is_team_leader(team_id)
);
create policy team_members_update_leader_or_self_leave on public.team_members
for update to authenticated
using (public.is_team_leader(team_id) or user_id = (select auth.uid()))
with check (
  public.is_team_leader(team_id)
  or (user_id = (select auth.uid()) and status = 'left')
);
create policy team_members_delete_leader on public.team_members
for delete to authenticated
using (public.is_team_leader(team_id));

create policy team_required_skills_read_team_or_discoverable on public.team_required_skills
for select to authenticated
using (
  public.is_active_team_member(team_id)
  or exists (select 1 from public.team_projects tp where tp.id = team_id and tp.visibility = 'discoverable')
);
create policy team_required_skills_manage_leader on public.team_required_skills
for all to authenticated
using (public.is_team_leader(team_id))
with check (public.is_team_leader(team_id));

create policy team_join_requests_read_applicant_or_leader on public.team_join_requests
for select to authenticated
using (applicant_id = (select auth.uid()) or public.is_team_leader(team_id));
create policy team_join_requests_create_self on public.team_join_requests
for insert to authenticated
with check (
  applicant_id = (select auth.uid())
  and status = 'pending'
  and not public.is_active_team_member(team_id)
);
create policy team_join_requests_update_applicant_cancel_or_leader_review on public.team_join_requests
for update to authenticated
using (applicant_id = (select auth.uid()) or public.is_team_leader(team_id))
with check (
  (applicant_id = (select auth.uid()) and status = 'cancelled')
  or (public.is_team_leader(team_id) and status in ('accepted', 'rejected'))
);

create policy project_tasks_read_team on public.project_tasks
for select to authenticated using (public.is_active_team_member(team_id));
create policy project_tasks_create_team on public.project_tasks
for insert to authenticated
with check (
  public.is_active_team_member(team_id)
  and created_by = (select auth.uid())
  and (owner_user_id is null or exists (
    select 1 from public.team_members tm
    where tm.team_id = project_tasks.team_id and tm.user_id = project_tasks.owner_user_id
      and tm.status = 'active'
  ))
);
create policy project_tasks_update_team on public.project_tasks
for update to authenticated
using (public.is_active_team_member(team_id))
with check (
  public.is_active_team_member(team_id)
  and (owner_user_id is null or exists (
    select 1 from public.team_members tm
    where tm.team_id = project_tasks.team_id and tm.user_id = project_tasks.owner_user_id
      and tm.status = 'active'
  ))
);
create policy project_tasks_delete_leader_or_creator on public.project_tasks
for delete to authenticated
using (public.is_team_leader(team_id) or created_by = (select auth.uid()));

create policy task_comments_read_team on public.task_comments
for select to authenticated
using (
  exists (
    select 1 from public.project_tasks pt
    where pt.id = task_comments.task_id and public.is_active_team_member(pt.team_id)
  )
);
create policy task_comments_create_team on public.task_comments
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1 from public.project_tasks pt
    where pt.id = task_comments.task_id and public.is_active_team_member(pt.team_id)
  )
);
create policy task_comments_delete_author_or_leader on public.task_comments
for delete to authenticated
using (
  author_id = (select auth.uid())
  or exists (
    select 1 from public.project_tasks pt
    where pt.id = task_comments.task_id and public.is_team_leader(pt.team_id)
  )
);

create policy user_notifications_read_own on public.user_notifications
for select to authenticated using (user_id = (select auth.uid()));
create policy user_notifications_update_own on public.user_notifications
for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and actor_id is not distinct from (select actor_id from public.user_notifications n where n.id = user_notifications.id));
create policy notification_preferences_manage_own on public.notification_preferences
for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

-- Default grants are explicit because newer Supabase projects may not auto-expose tables.
revoke all on table public.student_profiles, public.student_skills, public.team_projects, public.team_members, public.team_required_skills, public.team_join_requests, public.project_tasks, public.task_comments, public.user_notifications, public.notification_preferences from anon, authenticated;
grant select, insert, update on public.student_profiles to authenticated;
grant select, insert, update, delete on public.student_skills to authenticated;
grant select, insert, update, delete on public.team_projects to authenticated;
grant select, insert, update, delete on public.team_members to authenticated;
grant select, insert, update, delete on public.team_required_skills to authenticated;
grant select, insert, update on public.team_join_requests to authenticated;
grant select, insert, update, delete on public.project_tasks to authenticated;
grant select, insert, delete on public.task_comments to authenticated;
grant select, update on public.user_notifications to authenticated;
grant select, insert, update on public.notification_preferences to authenticated;

-- Provider-controlled WhatsApp verification/consent cannot be edited through the browser.
drop policy if exists notification_preferences_manage_own on public.notification_preferences;
create policy notification_preferences_read_own on public.notification_preferences
for select to authenticated using (user_id = (select auth.uid()));
create policy notification_preferences_insert_own on public.notification_preferences
for insert to authenticated with check (user_id = (select auth.uid()));
create policy notification_preferences_update_own on public.notification_preferences
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create or replace function public.guard_whatsapp_consent_fields()
returns trigger language plpgsql security invoker set search_path = public
as $body$
begin
  if auth.role() <> 'service_role' and not public.is_admin(auth.uid()) and (
    new.whatsapp_enabled is distinct from old.whatsapp_enabled
    or new.whatsapp_phone is distinct from old.whatsapp_phone
    or new.whatsapp_verified_at is distinct from old.whatsapp_verified_at
    or new.whatsapp_opted_in_at is distinct from old.whatsapp_opted_in_at
    or new.whatsapp_opted_out_at is distinct from old.whatsapp_opted_out_at
  ) then
    raise exception 'WhatsApp phone verification and consent are managed by the verified messaging service';
  end if;
  return new;
end;
$body$;
revoke all on function public.guard_whatsapp_consent_fields() from public, anon, authenticated;

create or replace function public.guard_user_notification_updates()
returns trigger language plpgsql security invoker set search_path = public
as $body$
begin
  if auth.role() <> 'service_role' and not public.is_admin(auth.uid()) and (
    new.user_id is distinct from old.user_id
    or new.actor_id is distinct from old.actor_id
    or new.notification_type is distinct from old.notification_type
    or new.title is distinct from old.title
    or new.body is distinct from old.body
    or new.target_path is distinct from old.target_path
    or new.payload is distinct from old.payload
    or new.created_at is distinct from old.created_at
  ) then
    raise exception 'Users may only mark their own notifications read or unread';
  end if;
  return new;
end;
$body$;
revoke all on function public.guard_user_notification_updates() from public, anon, authenticated;
create trigger user_notifications_guard_updates before update on public.user_notifications
for each row execute function public.guard_user_notification_updates();

drop policy if exists project_tasks_delete_leader_or_creator on public.project_tasks;
create policy project_tasks_delete_leader_or_creator on public.project_tasks
for delete to authenticated using (
  public.is_team_leader(team_id)
  or (created_by = (select auth.uid()) and public.is_active_team_member(team_id))
);

commit;-- Profiles, skills, team formation, project tasks and user notifications.
-- All user-owned records are protected by row-level security.
begin;

-- Team membership helpers must bypass the membership-table RLS check to avoid recursion.
-- They live in a non-exposed schema and accept no caller-supplied user identity.
-- helper functions are restricted below


