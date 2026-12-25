-- RLS: evaluate the role check once per query, not once per row.
-- is_admin() is SECURITY DEFINER (it reads profiles), so Postgres cannot inline it; written bare in a policy
-- it runs a profiles lookup for every row an admin list scans (an N+1 inside the database).
-- Wrapped as (select ...) it becomes an InitPlan: one lookup per query. Same for the few bare auth.uid() calls
-- in the storage policies. Supabase guide: "RLS performance: wrap functions in select".
-- Rewrites every current policy in public and storage; already wrapped calls are left alone, so it can run again.
do $$
declare
  p record;
  q text;
  c text;
  sql text;
  wrap constant text := '(?<!SELECT )(?<!select )(public\.)?(is_admin|is_collector)\(\)';
  uid constant text := '(?<!SELECT )(?<!select )auth\.uid\(\)';
begin
  for p in select schemaname, tablename, policyname, qual, with_check from pg_policies where schemaname in ('public', 'storage') loop
    q := regexp_replace(regexp_replace(p.qual, wrap, '(select public.\2())', 'g'), uid, '(select auth.uid())', 'g');
    c := regexp_replace(regexp_replace(p.with_check, wrap, '(select public.\2())', 'g'), uid, '(select auth.uid())', 'g');
    if q is not distinct from p.qual and c is not distinct from p.with_check then continue; end if;
    sql := format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
    if q is not null then sql := sql || format(' using (%s)', q); end if;
    if c is not null then sql := sql || format(' with check (%s)', c); end if;
    execute sql;
  end loop;
end $$;
