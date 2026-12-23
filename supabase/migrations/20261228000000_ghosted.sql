-- =====================================================================
--  "Customer ghosted": the blood was drawn, but the patient never paid the
--  balance or came for the report.
--  Run in Supabase → SQL Editor AFTER 20261227000000_report_after_payment.sql. Safe to run again.
--
--  * bookings.status gets 'ghosted' (shown to customers as "Closed – unpaid").
--  * The invoice keeps whatever was paid (the advance is real money received);
--    the rest is marked written off, so it no longer counts as "balance due".
--  * The phone number can be put on a blacklist: it can't book online until the
--    lab removes it, and staff see a warning when they book it as a walk-in.
--  * Nothing is deleted: reopen_booking() undoes all of it if the patient comes back.
-- =====================================================================

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('pending', 'confirmed', 'sample_collected', 'completed', 'cancelled', 'ghosted'));

alter table public.invoices add column if not exists written_off boolean not null default false;

create table if not exists public.blacklist (
  phone      text primary key check (phone ~ '^[6-9]\d{9}$'),
  name       text not null default '',
  reason     text not null default '' check (length(reason) <= 200),
  booking_id uuid references public.bookings (id) on delete set null,
  amount_due numeric(10, 2) not null default 0,
  created_at timestamptz not null default now()
);
alter table public.blacklist enable row level security;
drop policy if exists "blacklist: admin only" on public.blacklist;
create policy "blacklist: admin only" on public.blacklist for all
  using (public.is_admin()) with check (public.is_admin());

-- Online bookings from a blacklisted number (the account's phone or the patient phone typed in) are refused.
create or replace function public.check_blacklist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if exists (select 1 from public.blacklist bl
              where bl.phone = new.phone
                 or bl.phone = (select p.phone from public.profiles p where p.id = auth.uid())) then
    raise exception 'Online booking isn''t available for this number. Please call the lab.';
  end if;
  return new;
end $$;
drop trigger if exists check_blacklist on public.bookings;
create trigger check_blacklist before insert on public.bookings
  for each row execute function public.check_blacklist();

-- Close a booking whose patient never paid / never came back.
create or replace function public.ghost_booking(bid uuid, add_to_blacklist boolean default true, reason text default '')
returns public.bookings language plpgsql security definer set search_path = public as $$
declare b public.bookings; inv public.invoices; due numeric := 0; acct_phone text;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into b from public.bookings where id = bid for update;
  if not found then raise exception 'Booking not found'; end if;
  if b.status <> 'sample_collected' then raise exception 'Only a booking whose sample was collected can be closed as ghosted'; end if;
  select * into inv from public.invoices where booking_id = bid;
  if found then
    if inv.payment_status = 'paid' then raise exception 'This bill is fully paid: upload the report instead'; end if;
    due := inv.total - inv.amount_paid;
    update public.invoices set written_off = true where id = inv.id;
  else
    due := b.total;
  end if;
  update public.bookings
     set status = 'ghosted', updated_at = now(),
         admin_notes = trim(both from admin_notes || E'\n' || 'Ghosted ' || to_char(public.lab_today(), 'DD Mon YYYY')
                       || ': ₹' || trim_scale(due) || ' unpaid' || case when coalesce(reason, '') <> '' then ' – ' || left(reason, 200) else '' end)
   where id = bid returning * into b;
  if add_to_blacklist then
    select p.phone into acct_phone from public.profiles p where p.id = b.user_id;
    insert into public.blacklist (phone, name, reason, booking_id, amount_due)
      select distinct ph, b.patient_name, left(coalesce(reason, ''), 200), b.id, due
        from unnest(array[b.phone, acct_phone]) ph where ph ~ '^[6-9]\d{9}$'
    on conflict (phone) do update set reason = excluded.reason, booking_id = excluded.booking_id,
      amount_due = public.blacklist.amount_due + excluded.amount_due, created_at = now();
  end if;
  return b;
end $$;

-- The patient came back: the booking waits for its report again, the balance is due again,
-- and (optionally) the number comes off the blacklist.
create or replace function public.reopen_booking(bid uuid, remove_from_blacklist boolean default true)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  if not public.is_admin() then raise exception 'Admins only'; end if;
  select * into b from public.bookings where id = bid for update;
  if not found or b.status <> 'ghosted' then raise exception 'This booking isn''t closed as ghosted'; end if;
  update public.invoices set written_off = false where booking_id = bid;
  update public.bookings set status = 'sample_collected', updated_at = now() where id = bid returning * into b;
  if remove_from_blacklist then
    delete from public.blacklist where booking_id = bid
       or phone in (b.phone, (select p.phone from public.profiles p where p.id = b.user_id));
  end if;
  return b;
end $$;

revoke execute on function public.check_blacklist(), public.ghost_booking(uuid, boolean, text), public.reopen_booking(uuid, boolean) from public, anon;
grant execute on function public.ghost_booking(uuid, boolean, text), public.reopen_booking(uuid, boolean) to authenticated;
