begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select no_plan();

select ok(
  to_regclass('public.organizer_verification_reviews') is not null,
  'moderator decisions have a dedicated audit table'
);
select ok(
  to_regprocedure('public.submit_organizer_application(text,text,text,text,text)') is not null,
  'organizer application RPC requires evidence URL'
);
select ok(
  to_regprocedure('public.review_organizer_profile(uuid,text,text)') is not null,
  'organizer review RPC exists'
);
select ok(
  exists (
    select 1 from information_schema.columns
    where table_schema='public' and table_name='organizer_profiles'
      and column_name='verification_review_note'
  ),
  'organizer profile stores the latest moderator note'
);

select ok(
  position('private.is_organizer_operational_member' in pg_get_functiondef('private.can_manage_hackathon(uuid)'::regprocedure)) > 0,
  'event manager RLS helper requires verified organiser status'
);
select ok(
  position('private.is_organizer_operational_member' in pg_get_functiondef('private.update_hosted_event_registration_status(uuid,text)'::regprocedure)) > 0,
  'direct registration status RPC requires verified organiser status'
);
select ok(
  position('private.is_organizer_operational_member' in pg_get_functiondef('private.publish_event_announcement(uuid,text,text)'::regprocedure)) > 0,
  'direct announcement RPC requires verified organiser status'
);
select ok(
  position('private.is_organizer_draft_member' in pg_get_functiondef('public.auto_publish_verified_organizer_event()'::regprocedure)) > 0,
  'hosted event trigger retains safe draft access for pending organisers'
);
select ok(
  exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'event_link_history'
      and policyname = 'event_link_history_admin_or_organizer_read'
      and coalesce(qual, '') ilike '%is_organizer_draft_member%'
      and coalesce(qual, '') ilike '%is_organizer_operational_member%'
  ),
  'event link history is visible to pending draft owners and verified organisers only'
);

insert into auth.users (id, aud, role, email)
values
  ('c5e50000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'pgtap-organizer-owner@example.invalid'),
  ('c5e50000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'pgtap-organizer-outsider@example.invalid'),
  ('c5e50000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'pgtap-organizer-admin@example.invalid');

insert into public.admin_users (user_id, note)
values ('c5e50000-0000-4000-8000-000000000003', 'Organizer verification workflow test');

select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000001', true);
set local role authenticated;

select set_config(
  'test.organizer_verification_id',
  public.submit_organizer_application(
    'Verification Workflow Test Club',
    'community',
    'https://example.invalid',
    'A temporary organisation profile for the verification workflow database tests.',
    'https://registry.example.invalid/organisations/test-club'
  )::text,
  true
);

select is(
  (select verification_status from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'pending',
  'new organizer application starts pending'
);
select ok(
  private.is_organizer_draft_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'pending organiser owner can prepare private event drafts'
);
select ok(
  not private.is_organizer_operational_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'pending organiser cannot manage participant registrations or announcements'
);
select is(
  (select verification_evidence_url from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'https://registry.example.invalid/organisations/test-club',
  'public evidence URL is persisted'
);
select ok(
  public.is_organizer_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'applicant receives owner membership for their application'
);

select is(
  public.submit_organizer_application(
    'Verification Workflow Test Club Updated',
    'community',
    'https://example.invalid',
    'Updated organisation description for the same application.',
    'https://registry.example.invalid/organisations/test-club-updated'
  ),
  current_setting('test.organizer_verification_id')::uuid,
  'resubmitting an existing pending application updates the same profile'
);
select is(
  (select count(*) from public.organizer_profiles where created_by=auth.uid()),
  1::bigint,
  'repeat submission does not create duplicate organizer profiles'
);
select is(
  (select verification_evidence_url from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'https://registry.example.invalid/organisations/test-club-updated',
  'pending application evidence can be updated by its owner'
);

select throws_ok(
  $$select public.submit_organizer_application(
    'Missing Evidence Club',
    'community',
    'https://example.invalid',
    'Application submitted without a verification evidence URL.',
    'not-a-valid-url'
  )$$,
  'P0001',
  'Provide a public HTTPS evidence link that helps verify the organiser identity',
  'application RPC rejects invalid evidence links'
);

select throws_ok(
  $$update public.organizer_profiles
    set verification_status='verified', verified_at=now()
    where id=current_setting('test.organizer_verification_id')::uuid$$,
  'P0001',
  'Only platform moderators may change organiser verification decisions',
  'organizer owner cannot self-verify'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000003', true);
set local role authenticated;

-- Simulate a legacy application that has no proof URL. It may be rejected,
-- but must not be verified. The audit row still records the review.
update public.organizer_profiles
set verification_evidence_url = null
where id=current_setting('test.organizer_verification_id')::uuid;

select throws_ok(
  $$select public.review_organizer_profile(
    current_setting('test.organizer_verification_id')::uuid,
    'verified',
    'Reviewed the supplied information'
  )$$,
  'P0001',
  'Cannot verify an organiser without a valid HTTPS evidence link',
  'moderator cannot approve a profile without public evidence'
);

select is(
  public.review_organizer_profile(
    current_setting('test.organizer_verification_id')::uuid,
    'rejected',
    'Please submit a public organisation registry or official institution page.'
  ),
  current_setting('test.organizer_verification_id')::uuid,
  'moderator can reject an application with a recorded reason'
);
select is(
  (select verification_status from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'rejected',
  'rejection status is persisted'
);
select ok(
  not private.is_organizer_draft_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'rejected organiser cannot prepare event drafts'
);
select ok(
  not private.is_organizer_operational_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'rejected organiser cannot manage events'
);
select is(
  (select verification_review_note from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'Please submit a public organisation registry or official institution page.',
  'rejection reason is visible on the organiser profile'
);
select is(
  (select count(*) from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid
     and decision='rejected'
     and evidence_url_snapshot is null),
  1::bigint,
  'rejection of a legacy profile without evidence is still audited'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000001', true);
set local role authenticated;

select is(
  public.submit_organizer_application(
    'Verification Workflow Test Club Resubmitted',
    'community',
    'https://example.invalid',
    'Updated details and supporting evidence after the review.',
    'https://registry.example.invalid/organisations/test-club-resubmitted'
  ),
  current_setting('test.organizer_verification_id')::uuid,
  'rejected applicant can resubmit the same organiser profile'
);
select is(
  (select verification_status from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'pending',
  'resubmitted application returns to pending review'
);
select ok(
  private.is_organizer_draft_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'resubmitted pending organiser can prepare private drafts again'
);
select ok(
  not private.is_organizer_operational_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'resubmitted pending organiser still cannot manage participants before verification'
);
select is(
  (select verification_review_note from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  null,
  'latest rejection note clears from the active application when resubmitted'
);
select is(
  (select count(*) from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid
     and decision='rejected'),
  0::bigint,
  'applicant cannot read the admin-only organiser review history'
);

select throws_ok(
  $$select public.review_organizer_profile(
    current_setting('test.organizer_verification_id')::uuid,
    'verified',
    'Outsider must not review applications'
  )$$,
  '42501',
  'Only platform administrators can review organiser applications',
  'non-admin user cannot review organizer applications'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000003', true);
set local role authenticated;

select is(
  public.review_organizer_profile(
    current_setting('test.organizer_verification_id')::uuid,
    'verified',
    'Verified against the public organisation registry.'
  ),
  current_setting('test.organizer_verification_id')::uuid,
  'platform moderator can approve a resubmitted evidence-backed application'
);
select is(
  (select verification_status from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'verified',
  'approved status is persisted'
);
reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000001', true);
set local role authenticated;

select ok(
  private.is_organizer_draft_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'verified organiser can prepare and edit event drafts'
);
select ok(
  private.is_organizer_operational_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'verified organiser retains event-management access'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000003', true);
set local role authenticated;

select is(
  (select verified_by from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  auth.uid(),
  'approved profile records the moderator identity'
);
select ok(
  (select verified_at is not null and reviewed_at is not null and reviewed_by=auth.uid()
   from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'approval stores verified and review timestamps'
);
select is(
  (select count(*) from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid),
  2::bigint,
  'both rejection and approval remain in the admin audit history'
);
select is(
  (select count(*) from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid
     and decision='rejected'),
  1::bigint,
  'admin can see the previous rejection after resubmission'
);
select is(
  (select decision from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid
   order by reviewed_at desc, id desc limit 1),
  'verified',
  'latest audit row records the approval decision'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000001', true);
set local role authenticated;

select throws_ok(
  $$select public.submit_organizer_application(
    'Duplicate Verified Club',
    'community',
    'https://example.invalid',
    'A verified owner cannot create a second organiser profile.',
    'https://registry.example.invalid/organisations/duplicate'
  )$$,
  'P0001',
  'This organiser is already verified. Open the organiser portal to manage events.',
  'verified organizer cannot create a duplicate application'
);

reset role;
select set_config('request.jwt.claim.sub', 'c5e50000-0000-4000-8000-000000000003', true);
set local role authenticated;

select is(
  public.review_organizer_profile(
    current_setting('test.organizer_verification_id')::uuid,
    'suspended',
    'Suspended after a new verification concern was raised.'
  ),
  current_setting('test.organizer_verification_id')::uuid,
  'moderator can suspend a verified organizer with a reason'
);
select is(
  (select verification_status from public.organizer_profiles where id=current_setting('test.organizer_verification_id')::uuid),
  'suspended',
  'suspension status is persisted'
);
select ok(
  not private.is_organizer_draft_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'suspended organiser cannot prepare event drafts'
);
select ok(
  not private.is_organizer_operational_member(current_setting('test.organizer_verification_id')::uuid, array['owner']),
  'suspended organiser loses event-management access'
);
select is(
  (select count(*) from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid
     and decision='suspended'),
  1::bigint,
  'suspension is recorded in review history'
);

select ok(
  has_function_privilege('authenticated', 'public.review_organizer_profile(uuid,text,text)', 'execute'),
  'authenticated sessions can call the guarded review RPC'
);
select ok(
  not has_function_privilege('anon', 'public.review_organizer_profile(uuid,text,text)', 'execute'),
  'anonymous users cannot call the review RPC'
);
select is(
  (select count(*) from public.organizer_verification_reviews
   where organizer_profile_id=current_setting('test.organizer_verification_id')::uuid),
  3::bigint,
  'all moderator decisions are preserved as review history'
);

select * from finish();
rollback;
