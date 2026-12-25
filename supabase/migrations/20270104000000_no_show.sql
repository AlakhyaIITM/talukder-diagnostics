-- =====================================================================
--  No-show: the patient never came for the visit (before any sample was drawn).
--  "Ghosted" stays for after the draw (the bill was never paid).
--
--  * bookings.status gets 'no_show'.
--  * An advance paid before the visit is kept (a no-show charge). The lab never refunds:
--    once a payment is recorded it stays (see invoice_payments_are_final below).
--    The unpaid rest is written off.
--  * Blacklisting is optional (amount due 0: they owe nothing, they just didn't come).
--  * reopen_booking() now also reopens a no-show (back to Confirmed); the advance still counts.
--  * Payments are final: a recorded payment can't be removed or changed, and an
--    invoice with payments can't be deleted.
-- =====================================================================

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending', 'confirmed', 'sample_collected', 'completed', 'cancelled', 'ghosted', 'no_show'));

create or replace function public.no_show_booking(bid uuid, add_to_blacklist boolean default false, reason text default '')
returns public.bookings language plpgsql security definer set search_path = public as $$
declare b public.bookings; inv public.invoices; paid numeric := 0; acct_phone text; what text;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into b from public.bookings where id = bid for update;
  if not found then raise exception 'Booking not found'; end if;
  if b.status not in ('pending', 'confirmed') then
    raise exception 'Only a booking still waiting for its visit can be closed as a no-show';
  end if;
  select * into inv from public.invoices where booking_id = bid for update;
  if found then
    paid := inv.amount_paid;
    update public.invoices set written_off = true where id = inv.id;
  end if;
  what := case when paid <= 0 then 'no advance' else 'advance ₹' || trim_scale(paid) || ' kept' end;
  update public.bookings
     set status = 'no_show', updated_at = now(),
         admin_notes = trim(both from admin_notes || E'\n' || 'No-show ' || to_char(public.lab_today(), 'DD Mon YYYY')
                       || ': ' || what || case when coalesce(reason, '') <> '' then ' – ' || left(reason, 200) else '' end)
   where id = bid returning * into b;
  if add_to_blacklist then
    select p.phone into acct_phone from public.profiles p where p.id = b.user_id;
    insert into public.blacklist (phone, name, reason, booking_id, amount_due)
      select distinct ph, b.patient_name, left(coalesce(nullif(reason, ''), 'Did not come for the visit'), 200), b.id, 0
        from unnest(array[b.phone, acct_phone]) ph where ph ~ '^[6-9]\d{9}$'
    on conflict (phone) do update set reason = excluded.reason, booking_id = excluded.booking_id, created_at = now();
  end if;
  return b;
end $$;

-- The patient came back: a ghosted booking waits for its report again (balance due again);
-- a no-show waits for its visit again. Optionally the number comes off the blacklist.
create or replace function public.reopen_booking(bid uuid, remove_from_blacklist boolean default true)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into b from public.bookings where id = bid for update;
  if not found or b.status not in ('ghosted', 'no_show') then raise exception 'This booking isn''t closed'; end if;
  update public.invoices set written_off = false where booking_id = bid;
  update public.bookings set status = case when b.status = 'ghosted' then 'sample_collected' else 'confirmed' end, updated_at = now()
   where id = bid returning * into b;
  if remove_from_blacklist then
    delete from public.blacklist where booking_id = bid
       or phone in (b.phone, (select p.phone from public.profiles p where p.id = b.user_id));
  end if;
  return b;
end $$;

revoke execute on function public.no_show_booking(uuid, boolean, text) from public, anon;
grant execute on function public.no_show_booking(uuid, boolean, text) to authenticated;

-- Payments are final: no refunds. Saved payments can only be added to, never removed or edited
-- (each one stays exactly as recorded), and an invoice that has payments can't be deleted.
create or replace function public.invoice_payments_are_final()
returns trigger language plpgsql set search_path = public as $$
declare n int;
begin
  if tg_op = 'DELETE' then
    if old.amount_paid > 0 then raise exception 'This invoice has payments, so it can''t be deleted. Payments are final.'; end if;
    return old;
  end if;
  n := coalesce(jsonb_array_length(old.payments), 0);
  if jsonb_typeof(new.payments) is distinct from 'array' or jsonb_array_length(new.payments) < n
     or exists (select 1 from generate_series(0, n - 1) i where (old.payments -> i) is distinct from (new.payments -> i)) then
    raise exception 'A payment already recorded can''t be removed or changed. Payments are final.';
  end if;
  return new;
end $$;

drop trigger if exists invoice_payments_are_final on public.invoices;
create trigger invoice_payments_are_final before update of payments or delete on public.invoices
  for each row execute function public.invoice_payments_are_final();
