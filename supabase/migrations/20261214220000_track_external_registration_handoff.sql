-- Track when a student starts a Code Nexus-to-organiser registration handoff.
-- A handoff is not represented as a completed/verified organiser registration.

begin;

alter table public.external_event_registrations
  drop constraint if exists external_event_registrations_status_check,
  drop constraint if exists external_event_registrations_registration_method_check;

alter table public.external_event_registrations
  add constraint external_event_registrations_status_check
    check (status in ('pending_external', 'registered', 'withdrawn')),
  add constraint external_event_registrations_registration_method_check
    check (registration_method in ('self_reported', 'code_nexus_handoff')),
  add constraint external_event_registrations_status_method_check
    check (
      (status = 'pending_external' and registration_method = 'code_nexus_handoff')
      or (status = 'registered' and registration_method = 'self_reported')
      or (status = 'withdrawn' and registration_method in ('self_reported', 'code_nexus_handoff'))
    );

comment on column public.external_event_registrations.status is
  'pending_external means the student started the organiser-site handoff; registered is self-reported unless a future authorised integration is added.';
comment on column public.external_event_registrations.registration_method is
  'code_nexus_handoff records the outbound registration step; self_reported records a user-confirmed completion. Neither is provider-verified.';

commit;
