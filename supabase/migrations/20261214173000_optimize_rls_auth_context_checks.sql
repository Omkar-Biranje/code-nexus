-- Cache caller identity and caller-scoped admin checks once per statement in
-- RLS policy expressions. This preserves the original access predicates while
-- avoiding repeated auth helper evaluation for each scanned row.
begin;

do $rls_policy_initplan$
declare
  policy_row record;
  using_expression text;
  check_expression text;
  role_list text;
  create_statement text;
begin
  for policy_row in
    select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (
        coalesce(qual, '') ~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
        or coalesce(with_check, '') ~* 'auth[.]uid[[:space:]]*[(][[:space:]]*[)]'
      )
  loop
    using_expression := policy_row.qual;
    check_expression := policy_row.with_check;

    if using_expression is not null then
      using_expression := regexp_replace(
        using_expression,
        '(public[.])?is_admin[[:space:]]*[(][[:space:]]*auth[.]uid[[:space:]]*[(][[:space:]]*[)][[:space:]]*[)]',
        '(SELECT public.is_admin())',
        'gi'
      );
      using_expression := regexp_replace(
        using_expression,
        'auth[.]uid[[:space:]]*[(][[:space:]]*[)]',
        '(SELECT auth.uid())',
        'gi'
      );
    end if;

    if check_expression is not null then
      check_expression := regexp_replace(
        check_expression,
        '(public[.])?is_admin[[:space:]]*[(][[:space:]]*auth[.]uid[[:space:]]*[(][[:space:]]*[)][[:space:]]*[)]',
        '(SELECT public.is_admin())',
        'gi'
      );
      check_expression := regexp_replace(
        check_expression,
        'auth[.]uid[[:space:]]*[(][[:space:]]*[)]',
        '(SELECT auth.uid())',
        'gi'
      );
    end if;

    select string_agg(
      case when role_name = 'public' then 'public' else quote_ident(role_name) end,
      ', ' order by role_name
    )
    into role_list
    from unnest(policy_row.roles) as role_name;

    create_statement := format(
      'CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename,
      policy_row.permissive,
      policy_row.cmd,
      role_list
    );

    if using_expression is not null then
      create_statement := create_statement || format(' USING (%s)', using_expression);
    end if;
    if check_expression is not null then
      create_statement := create_statement || format(' WITH CHECK (%s)', check_expression);
    end if;

    execute format(
      'DROP POLICY %I ON %I.%I',
      policy_row.policyname,
      policy_row.schemaname,
      policy_row.tablename
    );
    execute create_statement;
  end loop;
end
$rls_policy_initplan$;

commit;
