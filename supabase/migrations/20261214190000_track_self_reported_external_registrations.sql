-- Track external event registration as a user-reported status only.
-- This never claims that Unstop/Devpost or another provider confirmed registration.

begin;

create table if not exists public.external_event_registrations (
  id uuid primary key default gen_random_uuid(),
  hackathon_id uuid not null references public.hackathons(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'registered'
    check (status in ('registered', 'withdrawn')),
  registration_method text not null default 'self_reported'
    check (registration_method = 'self_reported'),
  registration_url_snapshot text not null
    check (registration_url_snapshot ~ '^https://'),
  registered_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint external_event_registrations_hackathon_user_unique
    unique (hackathon_id, user_id)
);

create index if not exists external_event_registrations_user_date_idx
  on public.external_event_registrations(user_id, registered_at desc);

create index if not exists external_event_registrations_event_status_idx
  on public.external_event_registrations(hackathon_id, status);

comment on table public.external_event_registrations is
  'Personal, self-reported tracker for registrations completed on external organiser sites. This is not provider-verified.';

comment on column public.external_event_registrations.registration_method is
  'Always self_reported until an authorised organiser API/webhook integration is implemented and verified.';

alter table public.external_event_registrations enable row level security;
revoke all on table public.external_event_registrations from public, anon, authenticated;
grant select, insert, update on table public.external_event_registrations to authenticated;

drop policy if exists external_event_registrations_select_own
  on public.external_event_registrations;
create policy external_event_registrations_select_own
  on public.external_event_registrations
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists external_event_registrations_insert_own_external_events
  on public.external_event_registrations;
create policy external_event_registrations_insert_own_external_events
  on public.external_event_registrations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.hackathons h
      where h.id = hackathon_id
        and h.event_origin = 'external'
        and h.publication_status = 'published'
    )
  );

drop policy if exists external_event_registrations_update_own_external_events
  on public.external_event_registrations;
create policy external_event_registrations_update_own_external_events
  on public.external_event_registrations
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1
      from public.hackathons h
      where h.id = hackathon_id
        and h.event_origin = 'external'
        and h.publication_status = 'published'
    )
  );

commit;
