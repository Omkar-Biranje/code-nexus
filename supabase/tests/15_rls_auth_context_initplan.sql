begin;

select no_plan();

select is(
  (
    select count(*)::bigint
    from pg_policies
    where schemaname = 'public'
      and (
        (
          coalesce(qual, '') ~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
          and coalesce(qual, '') !~* '[(][[:space:]]*select[[:space:]]+auth[.]uid'
        )
        or
        (
          coalesce(with_check, '') ~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
          and coalesce(with_check, '') !~* '[(][[:space:]]*select[[:space:]]+auth[.]uid'
        )
      )
  ),
  0::bigint,
  'RLS policies cache auth.uid() once per statement'
);

select is(
  (
    select count(*)::bigint
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ~* 'is_admin[[:space:]]*[(][[:space:]]*auth[.]uid'
        or coalesce(with_check, '') ~* 'is_admin[[:space:]]*[(][[:space:]]*auth[.]uid'
      )
  ),
  0::bigint,
  'RLS policies cache caller-scoped admin checks'
);

select ok(
  has_function_privilege('authenticated','public.is_admin(uuid)','execute')
  and not has_function_privilege('anon','public.is_admin(uuid)','execute'),
  'policy optimization preserves the authenticated admin helper grant'
);

select * from finish();
rollback;
