-- One read policy per table (Supabase performance advisor: multiple permissive policies).
-- The "admin write" policies were FOR ALL, so they also applied to SELECT next to the read
-- policy. They are split into insert / update / delete; the read policies already let the
-- admin read everything. Who can do what does not change.

-- items, offers, settings, invoices: admin writes, the existing read policy stays
do $$
declare t text;
begin
  foreach t in array array['items', 'offers', 'settings', 'invoices'] loop
    execute format('drop policy if exists %I on public.%I', t || ': admin write', t);
    execute format('drop policy if exists %I on public.%I', t || ': admin insert', t);
    execute format('drop policy if exists %I on public.%I', t || ': admin update', t);
    execute format('drop policy if exists %I on public.%I', t || ': admin delete', t);
    execute format('create policy %I on public.%I for insert with check (public.is_admin())', t || ': admin insert', t);
    execute format('create policy %I on public.%I for update using (public.is_admin()) with check (public.is_admin())', t || ': admin update', t);
    execute format('create policy %I on public.%I for delete using (public.is_admin())', t || ': admin delete', t);
  end loop;
end $$;

-- family members: a customer manages their own; the admin reads all
drop policy if exists "family: admin read" on public.family_members;
drop policy if exists "family: own" on public.family_members;
drop policy if exists "family: read own or admin" on public.family_members;
drop policy if exists "family: own insert" on public.family_members;
drop policy if exists "family: own update" on public.family_members;
drop policy if exists "family: own delete" on public.family_members;
create policy "family: read own or admin" on public.family_members for select using (user_id = (select auth.uid()) or public.is_admin());
create policy "family: own insert" on public.family_members for insert with check (user_id = (select auth.uid()));
create policy "family: own update" on public.family_members for update using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "family: own delete" on public.family_members for delete using (user_id = (select auth.uid()));
