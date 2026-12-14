-- Hosted-event capacity and waitlist fields on the canonical hackathons table.
-- This migration is idempotent because some earlier staging databases received
-- the fields out of band before this migration was reconciled into Git.

begin;

alter table public.hackathons
  add column if not exists registration_capacity integer,
  add column if not exists registration_waitlist_enabled boolean not null default false,
  add column if not exists is_cancelled boolean;

update public.hackathons
set registration_waitlist_enabled = false
where registration_waitlist_enabled is null;

alter table public.hackathons
  alter column registration_waitlist_enabled set default false,
  alter column registration_waitlist_enabled set not null;

do $capacity_constraint$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.hackathons'::regclass
      and conname = 'hackathons_registration_capacity_positive'
  ) then
    alter table public.hackathons
      add constraint hackathons_registration_capacity_positive
      check (registration_capacity is null or registration_capacity >= 1);
  end if;
end
$capacity_constraint$;

commit;
