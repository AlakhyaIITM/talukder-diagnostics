-- =====================================================================
--  A report is handed over only when the bill is fully paid, and a booking
--  is completed only by uploading that report.
--  Run in Supabase → SQL Editor AFTER 20261226000000_my_tests.sql. Safe to run again.
--
--  The lab's rule: the report is not uploaded until the patient has cleared
--  the whole amount (an advance alone is not enough), and "completed" means
--  the report is out. So:
--    * report_path can be set only when the booking's invoice is fully paid
--      (payment_status = 'paid', derived by sync_invoice_payments);
--    * status can become 'completed' only with a report and that paid invoice;
--    * no booking can be created as completed or with a report.
-- =====================================================================

create or replace function public.report_needs_payment()
returns trigger language plpgsql set search_path = public as $$
declare paid boolean;
begin
  if tg_op = 'INSERT' then
    if new.status = 'completed' or new.report_path is not null then
      raise exception 'A booking is completed by uploading its report, once the bill is fully paid';
    end if;
    return new;
  end if;
  paid := exists (select 1 from public.invoices i where i.booking_id = new.id and i.payment_status = 'paid');
  if new.report_path is not null and new.report_path is distinct from old.report_path and not paid then
    raise exception 'Collect the full payment before uploading the report';
  end if;
  if new.status = 'completed' and old.status is distinct from 'completed' then
    if not paid then raise exception 'Collect the full payment before completing the booking'; end if;
    if new.report_path is null then raise exception 'Upload the report to complete the booking'; end if;
  end if;
  return new;
end $$;

drop trigger if exists report_needs_payment on public.bookings;
create trigger report_needs_payment before insert or update on public.bookings
  for each row execute function public.report_needs_payment();

revoke execute on function public.report_needs_payment() from public, anon;
