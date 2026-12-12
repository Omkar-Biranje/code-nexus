-- Tighten hosted registration eligibility, waitlist promotion, and withdrawal notifications.
create or replace function public.promote_event_waitlist(p_hackathon_id uuid)
returns integer language plpgsql security definer set search_path = ''
as $function$
declare v_event record; v_active integer; v_next_id uuid; v_promoted integer:=0;
begin
  select h.registration_capacity,h.is_cancelled,h.event_end_at,h.registration_deadline
  into v_event from public.hackathons h
  where h.id=p_hackathon_id and h.event_origin='hosted' for update;
  if not found or v_event.registration_capacity is null or v_event.is_cancelled is true
    or (v_event.event_end_at is not null and v_event.event_end_at<now())
    or (v_event.registration_deadline is not null and v_event.registration_deadline<now()) then
    return 0;
  end if;
  loop
    select count(*)::integer into v_active from public.event_registrations r
    where r.hackathon_id=p_hackathon_id and r.status in ('registered','accepted');
    exit when v_active>=v_event.registration_capacity;
    select r.id into v_next_id from public.event_registrations r
    where r.hackathon_id=p_hackathon_id and r.status='waitlisted'
    order by r.registered_at,r.id for update skip locked limit 1;
    exit when v_next_id is null;
    update public.event_registrations set status='registered',updated_at=now() where id=v_next_id;
    v_promoted:=v_promoted+1; v_next_id:=null;
  end loop;
  return v_promoted;
end;
$function$;

create or replace function public.register_for_hosted_event(
  p_hackathon_id uuid,p_team_name text default null,
  p_participant_note text default null,p_share_profile_consent boolean default false
)
returns jsonb language plpgsql security definer set search_path = ''
as $function$
declare
  v_user_id uuid:=auth.uid(); v_event record; v_active_count integer;
  v_status text:='registered'; v_registration_id uuid;
  v_team_name text:=nullif(btrim(coalesce(p_team_name,'')),'');
  v_note text:=nullif(btrim(coalesce(p_participant_note,'')),'');
begin
  if v_user_id is null then raise exception 'Sign in to register for this hackathon'; end if;
  if p_share_profile_consent is not true then
    raise exception 'Please confirm that the organiser may view your name, college and branch for this registration';
  end if;
  if v_team_name is not null and char_length(v_team_name) not between 2 and 80 then
    raise exception 'Team name must be between 2 and 80 characters';
  end if;
  if v_note is not null and char_length(v_note)>500 then raise exception 'Registration note is too long'; end if;

  select h.event_origin,h.publication_status,h.registration_start_at,h.registration_deadline,
    h.registration_capacity,h.registration_waitlist_enabled,h.is_cancelled,h.event_end_at,
    op.verification_status as organizer_verification_status
  into v_event from public.hackathons h
  join public.organizer_profiles op on op.id=h.organizer_profile_id
  where h.id=p_hackathon_id for update of h;
  if not found or v_event.event_origin<>'hosted' then
    raise exception 'This hackathon does not support Code Nexus registration';
  end if;
  if v_event.organizer_verification_status<>'verified'
    or v_event.publication_status<>'published' or v_event.is_cancelled is true then
    raise exception 'Registration is not available for this event';
  end if;
  if v_event.registration_start_at is not null and v_event.registration_start_at>now() then
    raise exception 'Registration has not opened yet';
  end if;
  if v_event.registration_deadline is null or v_event.registration_deadline<now()
    or (v_event.event_end_at is not null and v_event.event_end_at<now()) then
    raise exception 'The registration deadline has passed or registration is closed';
  end if;
  perform 1 from public.student_profiles sp where sp.user_id=v_user_id;
  if not found then raise exception 'Complete your student profile before registering'; end if;

  select count(*)::integer into v_active_count from public.event_registrations r
  where r.hackathon_id=p_hackathon_id and r.status in ('registered','accepted');
  if v_event.registration_capacity is not null and v_active_count>=v_event.registration_capacity then
    if v_event.registration_waitlist_enabled is true then v_status:='waitlisted';
    else raise exception 'Registrations are full'; end if;
  end if;
  insert into public.event_registrations(
    hackathon_id,participant_user_id,status,team_name,participant_note,share_profile_consent
  ) values(p_hackathon_id,v_user_id,v_status,v_team_name,v_note,true)
  returning id into v_registration_id;
  return jsonb_build_object('registration_id',v_registration_id,'status',v_status);
exception when unique_violation then
  raise exception 'You already have an active registration for this hackathon';
end;
$function$;

create or replace function public.notify_event_registration_change()
returns trigger language plpgsql security definer set search_path = ''
as $function$
declare v_type text; v_title text; v_body text;
begin
  if tg_op='UPDATE' and new.status='withdrawn' then return new; end if;
  if tg_op='INSERT' then
    if new.status='waitlisted' then
      v_type:='event_registration_waitlisted'; v_title:='You are on the waitlist';
      v_body:='Your registration was added to the event waitlist. We will notify you if a place becomes available.';
    else
      v_type:='event_registration_confirmed'; v_title:='Registration confirmed';
      v_body:='Your registration for this Code Nexus hackathon is confirmed.';
    end if;
  elsif new.status is distinct from old.status then
    v_type:='event_registration_status';
    v_title:=case new.status
      when 'accepted' then 'Your registration was accepted'
      when 'rejected' then 'Registration update'
      when 'cancelled' then 'Your registration was cancelled'
      when 'registered' then 'A place is available — you are registered'
      when 'waitlisted' then 'You are on the waitlist'
      else 'Registration status updated' end;
    v_body:=case new.status
      when 'accepted' then 'The organiser has accepted your registration.'
      when 'rejected' then 'The organiser has declined your registration. Open Code Nexus for details.'
      when 'cancelled' then 'The organiser has cancelled your registration.'
      when 'registered' then 'A place opened and you have been moved from the waitlist to registered.'
      when 'waitlisted' then 'Your registration is now on the event waitlist.'
      else 'Your event registration status has changed.' end;
  else return new;
  end if;
  insert into public.user_notifications(user_id,notification_type,title,body,target_path,payload)
  values(new.participant_user_id,v_type,v_title,v_body,'/my-registrations',
    jsonb_build_object('hackathon_id',new.hackathon_id,'registration_id',new.id,'status',new.status));
  return new;
end;
$function$;
