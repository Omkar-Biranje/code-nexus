-- Code Nexus pre-beta team workflow fixtures
-- TARGET: a SEPARATE, disposable staging Supabase project only.
--
-- The default email values are examples. Replace the four variables below with
-- four real, distinct, email-confirmed accounts you can access before running.
-- Different text before '+' means different mailbox names; plus-addressing only
-- shares one inbox when all four addresses use the same base mailbox.
--
-- Do not use the production-connected project (currently named code-nexus-staging).
-- Do not store test passwords in this file or commit them to Git.
--
-- The event row below is explicitly synthetic. It is marked verified/published
-- only to exercise the public Explore read path on isolated staging. It is NOT
-- a real hackathon, and must never be copied to production.
--
-- No pending join request or notification is seeded: create the request through
-- the applicant's browser so the real notification trigger is tested.
--
-- Run from the staging SQL editor as a trusted project operator.

begin;

-- The DB guard allows trusted service-role seed operations. This is a
-- transaction-local claim for the staging SQL editor only; it is not an API key.
select set_config('request.jwt.claim.role', 'service_role', true);

do $seed$
declare
  v_leader uuid;
  v_applicant uuid;
  v_teammate uuid;
  v_outsider uuid;
  -- Edit these four values once if you use your own disposable test inbox.
  v_leader_email text := 'leader.test+cnx@gmail.com';
  v_applicant_email text := 'applicant.test+cnx@gmail.com';
  v_teammate_email text := 'teammate.test+cnx@gmail.com';
  v_outsider_email text := 'outsider.test+cnx@gmail.com';
  v_team uuid := '11111111-1111-1111-1111-111111111111';
  v_hackathon uuid := '99999999-9999-9999-9999-999999999999';
begin
  -- Require the exact four confirmed test accounts. The script deliberately
  -- does not create auth users or set passwords.
  select id into v_leader from auth.users
    where lower(email) = lower(v_leader_email) and email_confirmed_at is not null;
  select id into v_applicant from auth.users
    where lower(email) = lower(v_applicant_email) and email_confirmed_at is not null;
  select id into v_teammate from auth.users
    where lower(email) = lower(v_teammate_email) and email_confirmed_at is not null;
  select id into v_outsider from auth.users
    where lower(email) = lower(v_outsider_email) and email_confirmed_at is not null;

  if v_leader is null or v_applicant is null or v_teammate is null or v_outsider is null then
    raise exception 'Create and confirm all four +cnx test accounts through /signup before running this staging seed.';
  end if;
  if v_leader in (v_applicant, v_teammate, v_outsider)
     or v_applicant in (v_teammate, v_outsider)
     or v_teammate = v_outsider then
    raise exception 'The four test aliases must resolve to four distinct Auth users.';
  end if;

  -- Protect deterministic fixture IDs against accidental collision with other rows.
  if exists (select 1 from public.team_projects where id = v_team and created_by <> v_leader) then
    raise exception 'Fixture team UUID is already owned by a different account; stop and choose new fixture UUIDs.';
  end if;
  if exists (select 1 from public.hackathons where id = v_hackathon and slug <> 'cnx-prebeta-test-event') then
    raise exception 'Fixture event UUID is already used by another event; stop and choose a new fixture UUID.';
  end if;

  -- student_profiles is automatically bootstrapped at signup. Upsert is safe
  -- for these four staging-only test accounts.
  insert into public.student_profiles (
    user_id, display_name, college, branch, semester, country, timezone,
    interests, preferred_roles, availability, experience_level, discoverable
  ) values
    (v_leader, 'Aarav Leader', 'Test Institute of Technology', 'Computer Science', 5, 'India', 'Asia/Kolkata',
      array['AI','campus technology'], array['Team lead','Frontend'], '{"slots":["Evenings","Weekends"]}'::jsonb, 'intermediate', true),
    (v_applicant, 'Diya Applicant', 'Test Institute of Technology', 'Electronics', 3, 'India', 'Asia/Kolkata',
      array['AR','IoT','mobile apps'], array['Frontend','IoT developer'], '{"slots":["Evenings"]}'::jsonb, 'beginner', true),
    (v_teammate, 'Kabir Teammate', 'Test Institute of Technology', 'Information Technology', 7, 'India', 'Asia/Kolkata',
      array['UI design','mobile apps'], array['UI designer','Frontend'], '{"slots":["Weekends"]}'::jsonb, 'intermediate', true),
    (v_outsider, 'Meera Outsider', 'Other College', 'Mechanical', 1, 'India', 'Asia/Kolkata',
      array['Robotics','CAD'], array['Hardware'], '{"slots":["Weekends"]}'::jsonb, 'beginner', true)
  on conflict (user_id) do update set
    display_name = excluded.display_name,
    college = excluded.college,
    branch = excluded.branch,
    semester = excluded.semester,
    country = excluded.country,
    timezone = excluded.timezone,
    interests = excluded.interests,
    preferred_roles = excluded.preferred_roles,
    availability = excluded.availability,
    experience_level = excluded.experience_level,
    discoverable = excluded.discoverable,
    updated_at = now();

  -- Synthetic event: explicitly named as a QA fixture and linked only to
  -- example.org. "verified" is used here solely to exercise staging's public
  -- discovery policy; this record is not an actual competition.
  insert into public.hackathons (
    id, slug, title, description, organizer_name, official_url, official_event_url,
    registration_url, source_name, source_url, discovery_source_url,
    mode, location, country, skills, technologies,
    registration_start_at, registration_deadline, event_start_at, event_end_at,
    submission_deadline, verification_status, publication_status,
    event_origin, registration_host_type, registration_host_name,
    registration_url_verified_at, last_checked_at, first_discovered_at, is_cancelled
  ) values (
    v_hackathon,
    'cnx-prebeta-test-event',
    'SYNTHETIC QA FIXTURE — NOT A REAL EVENT',
    'Test-only record used to verify Explore cards, event details, source links and cold-load behavior in an isolated Code Nexus staging project.',
    'Code Nexus QA fixture',
    'https://example.org/cnx-prebeta-test-event',
    'https://example.org/cnx-prebeta-test-event',
    'https://example.org/cnx-prebeta-test-event/register',
    'Code Nexus QA fixture (synthetic)',
    'https://example.org/cnx-prebeta-test-event',
    'https://example.org/cnx-prebeta-test-event',
    'online',
    'Remote test environment',
    'Test environment',
    array['React','ARCore','UI Design'],
    array['React','ARCore'],
    now(),
    now() + interval '9 days',
    now() + interval '10 days',
    now() + interval '12 days',
    now() + interval '11 days',
    'verified',
    'published',
    'external',
    'third_party_listing',
    'example.org (synthetic fixture)',
    now(),
    now(),
    now(),
    false
  )
  on conflict (slug) do update set
    title = excluded.title,
    description = excluded.description,
    organizer_name = excluded.organizer_name,
    official_url = excluded.official_url,
    official_event_url = excluded.official_event_url,
    registration_url = excluded.registration_url,
    source_name = excluded.source_name,
    source_url = excluded.source_url,
    discovery_source_url = excluded.discovery_source_url,
    mode = excluded.mode,
    location = excluded.location,
    country = excluded.country,
    skills = excluded.skills,
    technologies = excluded.technologies,
    registration_start_at = excluded.registration_start_at,
    registration_deadline = excluded.registration_deadline,
    event_start_at = excluded.event_start_at,
    event_end_at = excluded.event_end_at,
    submission_deadline = excluded.submission_deadline,
    verification_status = excluded.verification_status,
    publication_status = excluded.publication_status,
    registration_host_type = excluded.registration_host_type,
    registration_host_name = excluded.registration_host_name,
    registration_url_verified_at = excluded.registration_url_verified_at,
    last_checked_at = excluded.last_checked_at,
    is_cancelled = false
  where public.hackathons.id = v_hackathon;

  insert into public.team_projects (
    id, name, description, goal, created_by, status, visibility,
    max_members, interests, availability
  ) values (
    v_team,
    'Smart Campus Navigator',
    'Indoor navigation app for large campuses using AR markers and a low-cost beacon grid.',
    'Build a simple, accessible way for visitors to navigate campus buildings and floors.',
    v_leader,
    'recruiting',
    'discoverable',
    4,
    array['campus technology','accessibility','AR'],
    '{"slots":["Evenings","Weekends"]}'::jsonb
  )
  on conflict (id) do update set
    name = excluded.name,
    description = excluded.description,
    goal = excluded.goal,
    status = excluded.status,
    visibility = excluded.visibility,
    max_members = excluded.max_members,
    interests = excluded.interests,
    availability = excluded.availability,
    updated_at = now()
  where public.team_projects.created_by = v_leader;

  -- The membership guard accepts service-role seed operations. The product UI
  -- path remains create_team_with_requirements; this direct insert is only a
  -- deterministic fixture setup on the isolated staging database.
  insert into public.team_members (team_id, user_id, member_role, status, joined_at)
  values (v_team, v_leader, 'leader', 'active', now())
  on conflict (team_id, user_id) do update set
    member_role = 'leader', status = 'active', joined_at = now();

  insert into public.team_required_skills (team_id, skill_name, min_proficiency, importance, role_name)
  select v_team, skill.skill_name, skill.minimum, skill.importance, skill.role_name
  from (values
    ('React', 3, 'required', 'Frontend developer'),
    ('Flutter', 2, 'preferred', 'Mobile developer'),
    ('ARCore', 2, 'required', 'AR developer'),
    ('UI Design', 2, 'preferred', 'Product designer'),
    ('Firebase', 2, 'preferred', 'Backend developer')
  ) as skill(skill_name, minimum, importance, role_name)
  where not exists (
    select 1 from public.team_required_skills existing
    where existing.team_id = v_team and existing.skill_name = skill.skill_name
      and coalesce(existing.role_name, '') = coalesce(skill.role_name, '')
  );

  -- Tasks are initially unassigned because Applicant and Teammate must first
  -- request/join through the real application flow. Assign them in the UI
  -- after their memberships become active.
  if exists (select 1 from public.project_tasks where id in (
    '33333333-3333-3333-3333-333333333331',
    '33333333-3333-3333-3333-333333333332',
    '33333333-3333-3333-3333-333333333333'
  ) and team_id <> v_team) then
    raise exception 'One or more deterministic task UUIDs already belong to another team.';
  end if;

  insert into public.project_tasks (
    id, team_id, title, description, created_by, owner_user_id,
    priority, status, due_at, position
  ) values
    ('33333333-3333-3333-3333-333333333331', v_team, 'Write problem statement',
      'One paragraph for the submission form.', v_leader, null, 'high', 'done', now() + interval '2 days', 0),
    ('33333333-3333-3333-3333-333333333332', v_team, 'Prototype AR marker loader',
      'Load markers from storage and document the expected JSON shape.', v_leader, null, 'high', 'in_progress', now() + interval '5 days', 1),
    ('33333333-3333-3333-3333-333333333333', v_team, 'Pitch deck draft',
      'Prepare a concise slide deck and add the demo link.', v_leader, null, 'medium', 'todo', now() + interval '7 days', 2)
  on conflict (id) do update set
    title = excluded.title,
    description = excluded.description,
    owner_user_id = null,
    priority = excluded.priority,
    status = excluded.status,
    due_at = excluded.due_at,
    position = excluded.position,
    updated_at = now()
  where public.project_tasks.team_id = v_team;

  -- Stable comment IDs make reruns idempotent. These rows exercise the task
  -- discussion UI; submit a third comment from the browser during Session C.
  insert into public.task_comments (id, task_id, author_id, body, created_at)
  values
    ('44444444-4444-4444-4444-444444444441',
     '33333333-3333-3333-3333-333333333332', v_leader,
     'Let us pin the Firebase schema before we write loader code. Please share the JSON sample in the task discussion.',
     now() - interval '2 minutes'),
    ('44444444-4444-4444-4444-444444444442',
     '33333333-3333-3333-3333-333333333332', v_leader,
     'Thanks. I have added the marker contract to the task description so the team can start implementing against it.',
     now() - interval '1 minute')
  on conflict (id) do update set
    body = excluded.body;

  raise notice 'Seeded staging fixtures. Team ID: %, synthetic event slug: cnx-prebeta-test-event.', v_team;
end
$seed$;

commit;
