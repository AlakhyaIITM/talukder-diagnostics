-- Fixes from Supabase's security advisor for the notifications migration (no visible change):
-- the helpers get a fixed search_path, the trigger and helper functions can't be called through the API,
-- and pg_net lives in the extensions schema (its functions stay in "net").

alter function public.push_day(date) set search_path = public;
alter function public.slot_start_minutes(text) set search_path = public;

revoke all on function public.booking_needs_fasting(jsonb) from public, anon, authenticated;
revoke all on function public.bookings_notify() from public, anon, authenticated;
revoke all on function public.invoices_notify() from public, anon, authenticated;
revoke all on function public.offers_notify() from public, anon, authenticated;
revoke all on function public.push_dispatch() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname = 'pg_net' and n.nspname = 'public') then
    drop extension pg_net;
    create extension pg_net with schema extensions;
  end if;
end $$;
