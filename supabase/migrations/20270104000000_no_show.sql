-- =====================================================================
--  No-show: the patient never came for the visit (before any sample was drawn).
--  "Ghosted" stays for after the draw (the bill was never paid).
--
--  * bookings.status gets 'no_show'.
--  * An advance paid before the visit is either kept (a no-show charge) or refunded:
--    refunding removes the advance from the invoice (payments can't be negative) and the
--    lab notes record "advance ₹… refunded". The unpaid rest is written off either way.
--  * Blacklisting is optional (amount due 0: they owe nothing, they just didn't come).
--  * reopen_booking() now also reopens a no-show (back to Confirmed). A refunded
--    advance is not put back: record it again if they pay again.
-- =====================================================================

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending', 'confirmed', 'sample_collected', 'completed', 'cancelled', 'ghosted', 'no_show'));

create or replace function public.no_show_booking(bid uuid, refund boolean default false, add_to_blacklist boolean default false, reason text default '')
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
    if refund and paid > 0 then
      update public.invoices set payments = '[]'::jsonb, written_off = true where id = inv.id;
    else
      update public.invoices set written_off = true where id = inv.id;
    end if;
  end if;
  what := case when paid <= 0 then 'no advance'
               when refund then 'advance ₹' || trim_scale(paid) || ' refunded'
               else 'advance ₹' || trim_scale(paid) || ' kept' end;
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

revoke execute on function public.no_show_booking(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.no_show_booking(uuid, boolean, boolean, text) to authenticated;
