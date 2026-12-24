-- Only the lab records who referred a patient. Customers no longer pick "Referred by" at checkout,
-- and any referrer or typed name sent with an online booking is dropped; admins set it on the
-- booking or the walk-in form. Same function as in 20261224000000_referrals.sql, plus that rule.
create or replace function public.check_booking_referrer()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'INSERT' and not public.is_admin() then
    new.drawn_by := null; new.referrer_id := null; new.referred_by := '';
    return new;
  end if;
  if new.referrer_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.referrer_id is not distinct from old.referrer_id then return new; end if;
  select name, active into r from public.referrers where id = new.referrer_id;
  if not found or (not r.active and not public.is_admin()) then
    raise exception 'Please choose from the list';
  end if;
  new.referred_by := r.name;
  return new;
end $$;
