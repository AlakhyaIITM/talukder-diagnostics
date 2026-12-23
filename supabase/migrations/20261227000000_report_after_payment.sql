-- =====================================================================
--  A report is handed over only when the bill is fully paid.
--  Run in Supabase → SQL Editor AFTER 20261226000000_my_tests.sql. Safe to run again.
--
--  The lab's rule: the report is not uploaded until the patient has cleared
--  the whole amount. A booking can get a report only when its invoice exists
--  and is fully paid (payment_status = 'paid', which sync_invoice_payments
--  derives from the payments list).
-- =====================================================================

create or replace function public.report_needs_payment()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.report_path is not null and new.report_path is distinct from old.report_path
     and not exists (select 1 from public.invoices i where i.booking_id = new.id and i.payment_status = 'paid') then
    raise exception 'Collect the full payment before uploading the report';
  end if;
  return new;
end $$;

drop trigger if exists report_needs_payment on public.bookings;
create trigger report_needs_payment before update of report_path on public.bookings
  for each row execute function public.report_needs_payment();

revoke execute on function public.report_needs_payment() from public, anon;
