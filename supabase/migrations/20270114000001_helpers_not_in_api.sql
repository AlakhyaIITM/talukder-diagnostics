-- Helper functions that no page calls through the API (/rest/v1/rpc). Only the database's own functions
-- and triggers use them, and those run as their owner, so nobody else needs to call them directly.
--   push_day, slot_start_minutes: used only inside bookings_notify and push_tick (security definer).
--     They were never taken off the API, so visitors and signed-in users could call them.
--   calc_discount, is_collector: used only inside security definer functions (price_booking, my_visits,
--     my_earnings, collector_mark_collected, bookings_notify). The read policy that once called
--     is_collector() for guests was dropped in 20270109000000_phlebotomists.sql.
--   lab_today: signed-in staff still need it (column defaults and sync_invoice_payments run as the
--     person saving); visitors who are not signed in never write anything, so only they lose it.
-- No visible change. Safe to run again.
revoke execute on function public.push_day(date), public.slot_start_minutes(text) from public, anon, authenticated;
revoke execute on function public.calc_discount(numeric, text, numeric, numeric), public.is_collector(), public.lab_today() from public, anon;
