-- Never default an external organiser handoff to a completed registration.
-- A row starts in-progress unless the user explicitly confirms completion.
begin;

alter table public.external_event_registrations
  alter column status set default 'pending_external',
  alter column registration_method set default 'code_nexus_handoff';

commit;
