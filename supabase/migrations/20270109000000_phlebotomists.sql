-- Phlebotomists with their own login, and a fee typed for each booking.
--
--  * A phlebotomist is an account with role 'collector' (shown as "Phlebotomist"), made by the admin.
--    At confirm the admin picks who takes the sample: Me, a phlebotomist (bookings.collector_id)
--    or a pharmacy collection point (bookings.sample_partner_id, no login).
--  * bookings.sample_fee: what the lab owes the phlebotomist or pharmacy for this booking. The admin
--    types it in the costs window after the report (it differs per booking). Null when the owner took it.
--  * A phlebotomist sees only their assigned visits, through my_visits() and only the fields a visit
--    needs (no lab notes, referrer, prescription or report). Their earnings come from my_earnings().

alter table public.bookings add column if not exists sample_fee numeric(10, 2);
alter table public.bookings drop constraint if exists bookings_sample_fee_check;
alter table public.bookings add constraint bookings_sample_fee_check check (sample_fee is null or sample_fee >= 0);

-- customers can't set it
create or replace function public.clear_report_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    new.report_sent_at := null; new.sample_partner_id := null; new.costs_checked_at := null; new.sample_fee := null;
  end if;
  return new;
end $$;
revoke execute on function public.clear_report_sent() from public, anon, authenticated;

-- Phlebotomists no longer read whole booking rows; my_visits() gives them what a visit needs.
drop policy if exists "bookings: collector reads assigned" on public.bookings;

create or replace function public.my_visits(day_from date, day_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'booking_no', b.booking_no, 'status', b.status, 'lab_id', b.lab_id,
      'slot_date', b.slot_date, 'slot_time', b.slot_time, 'route_order', b.route_order, 'collection_type', b.collection_type,
      'patient_name', b.patient_name, 'patient_age', b.patient_age, 'patient_gender', b.patient_gender,
      'phone', b.phone, 'address', b.address, 'lat', b.lat, 'lng', b.lng, 'notes', b.notes,
      'items', (select coalesce(jsonb_agg(jsonb_build_object('id', l ->> 'id', 'name', l ->> 'name')), '[]'::jsonb) from jsonb_array_elements(b.items) l),
      'total', b.total, 'collected_at', b.collected_at, 'amount_collected', b.amount_collected, 'collected_mode', b.collected_mode)
    order by b.slot_date, b.route_order nulls last, b.slot_time), '[]'::jsonb)
  from public.bookings b
  where public.is_collector() and b.collector_id = (select auth.uid())
    and b.slot_date between day_from and day_to and b.status <> 'cancelled';
$$;

-- A phlebotomist's own work and pay for a period: the samples they took, the fee typed for each,
-- and what the lab paid them. No bill amounts.
create or replace function public.my_earnings(day_from date, day_to date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'samples', coalesce((select jsonb_agg(jsonb_build_object(
        'id', b.id, 'booking_no', b.booking_no, 'slot_date', b.slot_date, 'patient', split_part(b.patient_name, ' ', 1),
        'collection_type', b.collection_type, 'amount_collected', b.amount_collected, 'collected_mode', b.collected_mode,
        'fee', b.sample_fee) order by b.slot_date desc, b.booking_no desc)
      from public.bookings b
      where b.drawn_by = (select auth.uid()) and b.status in ('sample_collected', 'completed')
        and b.slot_date between day_from and day_to), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'amount', p.amount, 'paid_on', p.paid_on, 'mode', p.mode,
        'period_from', p.period_from, 'period_to', p.period_to) order by p.paid_on desc)
      from public.payouts p
      where p.staff_id = (select auth.uid()) and p.period_from >= day_from and p.period_to <= day_to), '[]'::jsonb))
  where public.is_collector();
$$;
revoke execute on function public.my_visits(date, date), public.my_earnings(date, date) from public, anon;
grant execute on function public.my_visits(date, date), public.my_earnings(date, date) to authenticated;

-- The costs window, now with the fee for whoever took the sample.
drop function if exists public.save_booking_costs(uuid, uuid, uuid, jsonb, numeric, text);
create or replace function public.save_booking_costs(bid uuid, drawn uuid, partner uuid, used jsonb, outside numeric, outside_note text, fee numeric default null)
returns void language plpgsql set search_path = public as $$
declare b public.bookings; u jsonb; someone_else boolean;
begin
  if not public.is_admin() then raise exception 'You are not allowed to do that'; end if;
  select * into b from public.bookings where id = bid;
  if not found then raise exception 'Booking not found'; end if;
  if coalesce(b.lab_id, '') = '' then raise exception 'This booking has no lab'; end if;
  if fee is not null and fee < 0 then raise exception 'The fee can’t be negative'; end if;
  someone_else := partner is not null or (drawn is not null and not exists (select 1 from public.profiles where id = drawn and role = 'admin'));
  update public.bookings
     set drawn_by = drawn, sample_partner_id = partner, costs_checked_at = now(),
         sample_fee = case when someone_else then round(coalesce(fee, 0), 2) end
   where id = bid;
  delete from public.inventory_moves where booking_id = bid and reason = 'used';
  for u in select * from jsonb_array_elements(coalesce(used, '[]'::jsonb)) loop
    if (u ->> 'qty')::int > 0 then
      insert into public.inventory_moves (item_id, lab_id, qty, reason, booking_id, note)
      values ((u ->> 'item_id')::uuid, b.lab_id, -((u ->> 'qty')::int), 'used', bid, 'Booking ' || b.booking_no);
    end if;
  end loop;
  if coalesce(outside, 0) > 0 then
    insert into public.expenses (spent_on, amount, category, mode, note, booking_id)
    values (public.lab_today(), round(outside, 2), 'outsourced', '', left(coalesce(nullif(trim(outside_note), ''), 'Sent to another lab'), 200), bid);
  end if;
end $$;
revoke execute on function public.save_booking_costs(uuid, uuid, uuid, jsonb, numeric, text, numeric) from public, anon;
grant execute on function public.save_booking_costs(uuid, uuid, uuid, jsonb, numeric, text, numeric) to authenticated;
