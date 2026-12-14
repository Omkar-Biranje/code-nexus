-- Reconcile hosted-event capacity columns on databases where the historical
-- migration marker was already recorded as a no-op. Safe on fresh installs too.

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

-- Ingestion persists a composite row that may explicitly contain NULL, which
-- bypasses a column DEFAULT. Preserve the previous before-insert normaliser.
create or replace function public.default_hackathon_registration_waitlist_enabled()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if new.registration_waitlist_enabled is null then
    new.registration_waitlist_enabled := false;
  end if;
  return new;
end;
$function$;

revoke all on function public.default_hackathon_registration_waitlist_enabled() from public, anon, authenticated;

drop trigger if exists trg_hackathons_registration_waitlist_default on public.hackathons;
create trigger trg_hackathons_registration_waitlist_default
before insert on public.hackathons
for each row execute function public.default_hackathon_registration_waitlist_enabled();

commit;
