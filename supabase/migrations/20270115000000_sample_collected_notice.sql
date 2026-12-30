-- The patient is told when their sample has been taken (by a phlebotomist at home or by the lab), so every
-- step of a booking now sends them a message: confirmed, moved or cancelled, the evening reminder, sample
-- taken, report ready, payment received. As with the other patient messages it names no test, result or amount.
-- Kind 'sample' (on unless the patient turns it off in Profile → Notifications). Sent once per booking.

create or replace function public.bookings_notify_sample()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.collected_at is null and new.collected_at is not null and new.user_id is not null
     and new.status is distinct from 'cancelled' then
    perform public.notify(new.user_id, null, 'sample', 'Sample collected',
      'Booking ' || new.booking_no || '. Your sample is on its way to the lab. We will tell you when the report is ready.',
      '#/account/booking/' || new.id, 'sample:' || new.id);
  end if;
  return new;
exception when others then
  return new; -- a message must never block the booking change that caused it
end $$;
revoke all on function public.bookings_notify_sample() from public, anon, authenticated;

drop trigger if exists bookings_notify_sample on public.bookings;
create trigger bookings_notify_sample after update of collected_at on public.bookings
  for each row execute function public.bookings_notify_sample();
