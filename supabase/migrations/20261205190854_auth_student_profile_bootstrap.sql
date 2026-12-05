begin;

-- Provision a student profile and notification preferences when Supabase Auth
-- creates an account. This also runs for accounts that confirm email later,
-- so the collaboration product is ready immediately after first sign-in.
create or replace function public.handle_new_auth_user_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_display_name text;
begin
  v_display_name := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 100), '');
  if v_display_name is null or char_length(v_display_name) < 2 then
    v_display_name := nullif(left(btrim(split_part(coalesce(new.email, ''), '@', 1)), 100), '');
  end if;
  if v_display_name is null or char_length(v_display_name) < 2 then
    v_display_name := 'Student';
  end if;

  insert into public.student_profiles (
    user_id,
    display_name,
    college,
    branch
  )
  values (
    new.id,
    v_display_name,
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'college', '')), 120), ''),
    nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'branch', '')), 80), '')
  )
  on conflict (user_id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  return new;
end;
$function$;

revoke all on function public.handle_new_auth_user_profile()
  from public, anon, authenticated;

drop trigger if exists on_auth_user_created_student_profile on auth.users;

create trigger on_auth_user_created_student_profile
after insert on auth.users
for each row
execute function public.handle_new_auth_user_profile();

commit;
