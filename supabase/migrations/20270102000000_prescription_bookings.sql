-- Book with a prescription: a customer may book with no tests when they attach their own
-- prescription. The booking is priced at zero (no home charge either) until the lab calls the
-- patient and sets the tests from Admin -> booking -> Set the tests.
-- Same function as in 20261222000000_init.sql; only the "at least one test" check changed.

create or replace function public.price_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  today       date := public.lab_today();
  s           jsonb;
  line        jsonb;
  it          public.items%rowtype;
  o           public.offers%rowtype;
  new_items   jsonb := '[]'::jsonb;
  best        numeric;
  best_title  text;
  d           numeric;
  sub         numeric := 0;
  after_off   numeric := 0;
  cdisc       numeric := 0;
  home        numeric := 0;
  fee         numeric;
  free_above  numeric;
  cap         int;
  taken       int;
  days_ahead  int;
begin
  if public.is_admin() then return new; end if;

  -- No tests is allowed only with the customer's own prescription (a file in their folder of the
  -- prescriptions bucket): the lab reads it, calls the patient and sets the tests as admin.
  if jsonb_typeof(new.items) is distinct from 'array' then new.items := '[]'::jsonb; end if;
  if jsonb_array_length(new.items) = 0 then
    if coalesce(new.prescription_path, '') = '' or position((auth.uid()::text || '/') in new.prescription_path) <> 1
       or not exists (select 1 from storage.objects so where so.bucket_id = 'prescriptions' and so.name = new.prescription_path) then
      raise exception 'Please add at least one test';
    end if;
    new.coupon_code := null;
  end if;
  if jsonb_array_length(new.items) > 50 then raise exception 'Too many tests in one booking'; end if;

  select data into s from public.settings where id = 1;
  s := coalesce(s, '{}'::jsonb);

  -- date checks
  days_ahead := coalesce(nullif(s ->> 'booking_days_ahead', '')::int, 30);
  if new.slot_date < today or new.slot_date > today + days_ahead then
    raise exception 'Please choose a date between today and % days ahead', days_ahead;
  end if;

  for line in select * from jsonb_array_elements(new.items) loop
    select * into it from public.items where id = line ->> 'id' and active;
    if not found then
      raise exception '"%" is no longer available. Please remove it from your cart.', coalesce(line ->> 'name', line ->> 'id');
    end if;
    best := 0; best_title := null;
    for o in
      select * from public.offers
       where active and coupon_code is null
         and (start_date is null or start_date <= today)
         and (end_date is null or end_date >= today)
         and (applies_to = 'all'
              or (applies_to = 'tests' and it.type = 'test')
              or (applies_to = 'packages' and it.type = 'package')
              or (applies_to = 'selected' and it.id = any (item_ids)))
    loop
      d := public.calc_discount(it.price, o.discount_type, o.value, o.max_discount);
      if d > best then best := d; best_title := o.title; end if;
    end loop;
    new_items := new_items || jsonb_build_array(jsonb_build_object(
      'id', it.id, 'type', it.type, 'code', it.code, 'name', it.name,
      'price', it.price, 'final', round(it.price - best, 2), 'offer', best_title));
    sub := sub + it.price;
    after_off := after_off + round(it.price - best, 2);
  end loop;

  if coalesce(new.coupon_code, '') <> '' then
    select * into o from public.offers
     where coupon_code = upper(trim(new.coupon_code)) and active
       and (start_date is null or start_date <= today)
       and (end_date is null or end_date >= today);
    if not found then raise exception 'Coupon % is not valid', upper(new.coupon_code); end if;
    if o.min_order is not null and after_off < o.min_order then
      raise exception 'Coupon % needs a minimum order of Rs %', o.coupon_code, o.min_order;
    end if;
    cdisc := public.calc_discount(after_off, o.discount_type, o.value, o.max_discount);
    new.coupon_code := o.coupon_code;
  else
    new.coupon_code := null;
  end if;

  if new.collection_type = 'home' then
    if coalesce(trim(new.address), '') = '' then raise exception 'Please enter the address for home collection'; end if;
    fee := coalesce(nullif(s ->> 'home_collection_fee', '')::numeric, 0);
    -- free_home_collection_above: 0 = always free, N = free from Rs N, blank/null = always charged
    free_above := nullif(s ->> 'free_home_collection_above', '')::numeric;
    home := case when jsonb_array_length(new_items) = 0 then 0 when free_above is not null and (after_off - cdisc) >= free_above then 0 else fee end;

    cap := nullif(s ->> 'slot_capacity', '')::int;
    if cap is not null and cap > 0 then
      select count(*) into taken from public.bookings
       where slot_date = new.slot_date and slot_time = new.slot_time
         and collection_type = 'home' and status <> 'cancelled';
      if taken >= cap then raise exception 'Sorry, the % slot is full. Please pick another time.', new.slot_time; end if;
    end if;
  end if;

  new.items := new_items;
  new.subtotal := sub;
  new.offer_discount := round(sub - after_off, 2);
  new.coupon_discount := cdisc;
  new.home_charge := home;
  new.total := round(after_off - cdisc + home, 2);
  new.created_at := now();
  new.updated_at := now();
  return new;
end $$;
