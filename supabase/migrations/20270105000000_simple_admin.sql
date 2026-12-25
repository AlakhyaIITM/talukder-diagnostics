-- =====================================================================
--  Simpler admin: the booking's last step is telling the patient their report is ready.
--  report_sent_at is set when staff tap "Send on WhatsApp" (the tap, not WhatsApp delivery).
--  Reports uploaded before this existed count as already sent.
--  (The bill is now made automatically from the booking; that needs no database change:
--   invoices.booking_id is unique, so two staff can't make two bills for one booking.)
-- =====================================================================

alter table public.bookings add column if not exists report_sent_at timestamptz;

update public.bookings set report_sent_at = coalesce(report_uploaded_at, updated_at)
 where report_path is not null and report_sent_at is null;

-- Customers can't mark their own booking's report as sent.
create or replace function public.clear_report_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then new.report_sent_at := null; end if;
  return new;
end $$;

drop trigger if exists clear_report_sent on public.bookings;
create trigger clear_report_sent before insert on public.bookings
  for each row execute function public.clear_report_sent();
