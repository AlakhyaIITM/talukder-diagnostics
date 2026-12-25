-- Hardening from the Supabase advisors (no behaviour change).

-- 1. Fixed search_path on the two helper functions that lacked one.
alter function public.calc_discount(numeric, text, numeric, numeric) set search_path = public;
alter function public.lab_today() set search_path = public;

-- 2. Trigger functions are not API calls: take them off /rest/v1/rpc.
--    Triggers still fire; EXECUTE is only checked when a trigger is created.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- 3. Evaluate auth.uid() once per query, not once per row.
alter policy "profiles: read own or admin" on public.profiles
  using ((id = (select auth.uid())) or public.is_admin());
alter policy "profiles: update own or admin" on public.profiles
  using ((id = (select auth.uid())) or public.is_admin())
  with check ((id = (select auth.uid())) or public.is_admin());
alter policy "family: own" on public.family_members
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
alter policy "bookings: read own or admin" on public.bookings
  using ((user_id = (select auth.uid())) or public.is_admin());
alter policy "bookings: collector reads assigned" on public.bookings
  using ((collector_id = (select auth.uid())) and public.is_collector());
alter policy "invoices: read own or admin" on public.invoices
  using ((user_id = (select auth.uid())) or public.is_admin());
alter policy "bookings: customer create" on public.bookings
  with check (
    public.is_admin() or (
      (select auth.uid()) is not null
      and user_id = (select auth.uid())
      and status = 'pending'
      and source = 'online'
      and report_path is null
      and report_uploaded_at is null
      and invoice_id is null
      and admin_notes = ''
      and (family_member_id is null or exists (
        select 1 from public.family_members f
        where f.id = bookings.family_member_id and f.user_id = (select auth.uid())))
      and (prescription_path is null
        or prescription_path like ((select auth.uid())::text || '/%'))
    )
  );

-- 4. Indexes for foreign keys that had none.
create index if not exists blacklist_booking_idx on public.blacklist (booking_id);
create index if not exists bookings_family_member_idx on public.bookings (family_member_id);
create index if not exists bookings_sample_partner_idx on public.bookings (sample_partner_id);
create index if not exists expenses_created_by_idx on public.expenses (created_by);
create index if not exists family_members_user_idx on public.family_members (user_id);
create index if not exists invoices_user_idx on public.invoices (user_id);
create index if not exists recurring_costs_staff_idx on public.recurring_costs (staff_id);
