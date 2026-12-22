begin;
select no_plan();

select ok(
  pg_get_functiondef('private.transfer_team_leadership(uuid,uuid)'::regprocedure) like '%for update%'
  and pg_get_functiondef('private.transfer_team_leadership(uuid,uuid)'::regprocedure) like '%p_new_leader = auth.uid()%',
  'leadership transfer serializes on the team row and cannot transfer to self'
);

select ok(
  pg_get_functiondef('public.notify_task_assignment()'::regprocedure) like '%new.owner_user_id is distinct from v_actor%',
  'task assignment notifications identify the authenticated actor and suppress self-notifications'
);

select ok(
  pg_get_functiondef('public.notify_task_status_change()'::regprocedure) like '%v_actor := auth.uid()%'
  and pg_get_functiondef('public.notify_task_status_change()'::regprocedure) like '%v_actor is null or tm.user_id <> v_actor%',
  'task status notifications identify the authenticated actor and handle service-role actions'
);

select ok(
  pg_get_functiondef('public.enqueue_hosted_event_reminders()'::regprocedure) like '%registration_deadline_24h%'
  and pg_get_functiondef('public.enqueue_hosted_event_reminders()'::regprocedure) like '%event_start_24h%',
  'hosted event reminders cover registration deadlines and event start'
);

select ok(
  pg_get_functiondef('private.update_hosted_event_registration_status(uuid,text)'::regprocedure) like '%for update of r, h%'
  and pg_get_functiondef('private.update_hosted_event_registration_status(uuid,text)'::regprocedure) like '%promote_event_waitlist%',
  'hosted registration decisions serialize capacity changes and promote the waitlist'
);

select * from finish();
rollback;
