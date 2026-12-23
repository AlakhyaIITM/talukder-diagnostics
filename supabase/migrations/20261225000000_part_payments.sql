-- =====================================================================
--  Part payments on invoices.
--  Run in Supabase → SQL Editor AFTER 20261224000000_referrals.sql. Safe to run again.
--
--  Patients usually pay part of the bill when the blood is drawn and the rest
--  when they collect the report. An invoice now keeps a list of payments:
--    payments = [{ "amount": 500, "mode": "Cash", "paid_on": "2026-12-23", "note": "Advance at blood draw" }, …]
--  The database works out amount_paid and payment_status (unpaid / partial / paid)
--  from that list, so they can never disagree. payment_mode keeps the last mode used.
-- =====================================================================

alter table public.invoices add column if not exists payments jsonb not null default '[]';
alter table public.invoices add column if not exists amount_paid numeric(10, 2) not null default 0;
alter table public.invoices drop constraint if exists invoices_payment_status_check;
alter table public.invoices add constraint invoices_payment_status_check check (payment_status in ('unpaid', 'partial', 'paid'));

-- Invoices already marked paid: one payment for the full amount, on the day the invoice was made.
update public.invoices
   set payments = jsonb_build_array(jsonb_build_object(
         'amount', total, 'mode', coalesce(nullif(payment_mode, ''), 'Cash'),
         'paid_on', to_char((created_at at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD'), 'note', ''))
 where payment_status = 'paid' and payments = '[]'::jsonb and total > 0;

create or replace function public.sync_invoice_payments()
returns trigger language plpgsql set search_path = public as $$
declare p jsonb; amt numeric; paid numeric := 0; last_mode text := ''; n int := 0;
begin
  if jsonb_typeof(new.payments) is distinct from 'array' then raise exception 'Payments must be a list'; end if;
  for p in select * from jsonb_array_elements(new.payments) loop
    n := n + 1;
    if n > 30 then raise exception 'Too many payments on one invoice'; end if;
    if jsonb_typeof(p) <> 'object' or jsonb_typeof(p -> 'amount') <> 'number' then raise exception 'Each payment needs an amount'; end if;
    amt := (p ->> 'amount')::numeric;
    if amt <= 0 or amt <> round(amt, 2) then raise exception 'Payment amounts must be more than ₹0'; end if;
    if length(coalesce(p ->> 'mode', '')) not between 1 and 20 then raise exception 'How was it paid? Choose cash, UPI, card or bank transfer.'; end if;
    if coalesce(p ->> 'paid_on', '') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Each payment needs a date'; end if;
    if (p ->> 'paid_on')::date > public.lab_today() then raise exception 'A payment can’t be dated in the future'; end if;
    if length(coalesce(p ->> 'note', '')) > 80 then raise exception 'Payment note is too long'; end if;
    paid := paid + amt;
    last_mode := p ->> 'mode';
  end loop;
  if paid > new.total + 0.005 then
    raise exception 'Payments (₹%) add up to more than the bill (₹%)', paid, new.total;
  end if;
  new.amount_paid := paid;
  new.payment_status := case when new.total <= 0 or paid >= new.total then 'paid' when paid > 0 then 'partial' else 'unpaid' end;
  new.payment_mode := last_mode;
  return new;
end $$;

drop trigger if exists sync_invoice_payments on public.invoices;
create trigger sync_invoice_payments before insert or update on public.invoices
  for each row execute function public.sync_invoice_payments();

-- Fill amount_paid / status for existing rows (the trigger runs on this update).
update public.invoices set payments = payments;

-- Add one payment without overwriting a payment someone else saved at the same moment.
create or replace function public.add_invoice_payment(inv uuid, amount numeric, mode text, paid_on date default null, note text default '')
returns public.invoices language plpgsql security definer set search_path = public as $$
declare r public.invoices;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  update public.invoices
     set payments = payments || jsonb_build_array(jsonb_build_object(
           'amount', round(amount, 2), 'mode', coalesce(mode, ''),
           'paid_on', to_char(coalesce(paid_on, public.lab_today()), 'YYYY-MM-DD'), 'note', coalesce(note, '')))
   where id = inv
   returning * into r;
  if not found then raise exception 'Invoice not found'; end if;
  return r;
end $$;

revoke execute on function public.sync_invoice_payments(), public.add_invoice_payment(uuid, numeric, text, date, text) from public, anon;
grant execute on function public.add_invoice_payment(uuid, numeric, text, date, text) to authenticated;
