-- Security fixes from the scan and the attack surface analysis. Safe to run again.
--
--  1. Sign-up: the phone must be a valid 10-digit mobile number and match the login address.
--  2. Length limits on what customers type (bookings, profiles, family members).
--  3. Online bookings: the database sets the booking number, checks the time slot (one of the lab's
--     slots, not already started, the slot limit holds when two people book at once), refuses home
--     collection while it is switched off, applies a coupon only to its own tests and limits how often
--     one account uses it, clears fields that only staff set, and limits bookings per account.
--  4. Blacklist: numbers compared as 10 digits; an online booking blacklists the account's own phone.
--  5. Customers read their bookings and bills through my_bookings / my_invoices, without the lab's
--     notes, fees, referrer and who collected.
--  6. Prescriptions: at most 20 uploads a day per account.
--  7. Phone notifications: only the real push services, at most 5 phones per person.
--  8. Passwords: the admin reset needs letters and digits; a customer's change checks the current password.
--  9. Admin live updates go through a private channel only admins can join.
-- 10. Visitors without a login no longer read slot counts.

-- ---------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------
-- the last 10 digits: '+91 98765 43210', '098765 43210' and '9876543210' are the same number
create or replace function public.phone10(t text) returns text language sql immutable set search_path = public as $$
  select right(regexp_replace(coalesce(t, ''), '\D', '', 'g'), 10);
$$;
revoke execute on function public.phone10(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 1. sign-up
-- ---------------------------------------------------------------------
-- The login address is the lab's address with the phone added (talukders.diagnostics+919876543210@…),
-- so the phone in the sign-up details must be the one in the address: nobody can sign up as one
-- number and log in as another, and every account has a phone.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare ph text := public.phone10(new.raw_user_meta_data ->> 'phone');
begin
  if ph !~ '^[6-9]\d{9}$' or split_part(coalesce(new.email, ''), '@', 1) !~ ('(^|\+)91' || ph || '$') then
    raise exception 'Sign up with a valid 10-digit mobile number';
  end if;
  insert into public.profiles (id, name, phone)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', ''), 100), ph);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. length limits (NOT VALID: rows already saved are not checked, every new write is)
-- ---------------------------------------------------------------------
do $$
declare c record;
begin
  for c in select * from (values
    ('profiles', 'profiles_phone_format', $c$phone is null or phone ~ '^[6-9]\d{9}$'$c$),
    ('profiles', 'profiles_text_sizes', $c$length(name) <= 100 and length(email) <= 200 and length(address) <= 500 and length(gender) <= 20$c$),
    ('profiles', 'profiles_prefs_size', $c$pg_column_size(notify_prefs) <= 2000$c$),
    ('family_members', 'family_text_sizes', $c$length(name) <= 100 and length(relation) <= 40 and length(gender) <= 20$c$),
    ('bookings', 'bookings_text_sizes', $c$length(patient_name) <= 100 and length(patient_gender) <= 20 and length(phone) <= 20
      and length(address) <= 500 and length(slot_time) <= 40 and length(notes) <= 1000 and length(referred_by) <= 120
      and length(admin_notes) <= 4000 and length(coalesce(prescription_path, '')) <= 300 and length(collected_mode) <= 40$c$),
    ('bookings', 'bookings_items_size', $c$pg_column_size(items) <= 100000$c$)
  ) as t(tbl, name, expr) loop
    execute format('alter table public.%I drop constraint if exists %I', c.tbl, c.name);
    execute format('alter table public.%I add constraint %I check (%s) not valid', c.tbl, c.name, c.expr);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. online bookings
-- ---------------------------------------------------------------------
-- blank = no limit; otherwise how many bookings one account may use this coupon on
alter table public.offers add column if not exists uses_per_customer int;
alter table public.offers drop constraint if exists offers_uses_per_customer_check;
alter table public.offers add constraint offers_uses_per_customer_check check (uses_per_customer is null or uses_per_customer > 0);

-- Same function as in 20270102000000_prescription_bookings.sql, with the checks above added.
create or replace function public.price_booking()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  today       date := public.lab_today();
  now_min     int := extract(hour from now() at time zone 'Asia/Kolkata')::int * 60 + extract(minute from now() at time zone 'Asia/Kolkata')::int;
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
  cbase       numeric := 0;
  cdisc       numeric := 0;
  home        numeric := 0;
  fee         numeric;
  free_above  numeric;
  cap         int;
  taken       int;
  days_ahead  int;
  slots       jsonb;
  start_min   int;
  cur_no      bigint;
begin
  if public.is_admin() then return new; end if;

  -- the booking number comes from the sequence, never from the browser
  begin cur_no := currval('public.booking_seq'); exception when others then cur_no := null; end;
  if cur_no is null or new.booking_no is distinct from ('TD' || cur_no) then
    new.booking_no := 'TD' || nextval('public.booking_seq');
  end if;

  -- fields only staff set
  new.admin_notes := ''; new.drawn_by := null; new.collector_id := null; new.route_order := null;
  new.collected_at := null; new.amount_collected := null; new.collected_mode := ''; new.sample_fee := null;
  new.sample_partner_id := null; new.costs_checked_at := null; new.report_sent_at := null;

  select data into s from public.settings where id = 1;
  s := coalesce(s, '{}'::jsonb);

  -- one account can't flood the lab (each booking also notifies the admins);
  -- settings max_open_bookings / max_bookings_per_day, 10 and 15 when not set
  if (select count(*) from public.bookings b where b.user_id = auth.uid() and b.status in ('pending', 'confirmed') and b.slot_date >= today)
     >= coalesce(nullif(s ->> 'max_open_bookings', '')::int, 10) then
    raise exception 'You already have % bookings waiting. Please call the lab to book more.', coalesce(nullif(s ->> 'max_open_bookings', '')::int, 10);
  end if;
  if (select count(*) from public.bookings b where b.user_id = auth.uid() and b.created_at > now() - interval '1 day')
     >= coalesce(nullif(s ->> 'max_bookings_per_day', '')::int, 15) then
    raise exception 'Too many bookings today. Please call the lab.';
  end if;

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

  -- date checks
  days_ahead := coalesce(nullif(s ->> 'booking_days_ahead', '')::int, 30);
  if new.slot_date < today or new.slot_date > today + days_ahead then
    raise exception 'Please choose a date between today and % days ahead', days_ahead;
  end if;

  -- time: one of the lab's slots, and not one that has already started today
  slots := s -> 'slots';
  if jsonb_typeof(slots) = 'array' and jsonb_array_length(slots) > 0 and not (slots ? coalesce(new.slot_time, '')) then
    raise exception 'Please choose one of the lab''s time slots';
  end if;
  if new.slot_date = today then
    start_min := public.slot_start_minutes(new.slot_time);
    if start_min is not null and start_min <= now_min then
      raise exception 'The % slot has already started. Please pick a later time.', new.slot_time;
    end if;
  end if;

  if new.collection_type = 'home' and (s -> 'home_collection_enabled') = 'false'::jsonb then
    raise exception 'Home collection isn''t available right now. Please choose a visit to the lab.';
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
    -- the coupon counts only the tests it is for (same as js/pricing.js)
    select coalesce(sum((l ->> 'final')::numeric), 0) into cbase from jsonb_array_elements(new_items) l
     where o.applies_to = 'all'
        or (o.applies_to = 'tests' and l ->> 'type' = 'test')
        or (o.applies_to = 'packages' and l ->> 'type' = 'package')
        or (o.applies_to = 'selected' and l ->> 'id' = any (o.item_ids));
    if cbase <= 0 then raise exception 'Coupon % doesn''t apply to these tests', o.coupon_code; end if;
    if o.uses_per_customer is not null and (select count(*) from public.bookings b
         where b.user_id = auth.uid() and b.coupon_code = o.coupon_code and b.status <> 'cancelled') >= o.uses_per_customer then
      raise exception 'You have already used coupon %', o.coupon_code;
    end if;
    cdisc := public.calc_discount(cbase, o.discount_type, o.value, o.max_discount);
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
      -- two bookings for the same slot at the same moment wait for each other, so the count is right
      perform pg_advisory_xact_lock(hashtextextended('slot:' || new.slot_date || ':' || new.slot_time, 0));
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
revoke execute on function public.price_booking() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. blacklist
-- ---------------------------------------------------------------------
create or replace function public.check_blacklist()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then return new; end if;
  if exists (select 1 from public.blacklist bl
              where bl.phone = public.phone10(new.phone)
                 or bl.phone = (select public.phone10(p.phone) from public.profiles p where p.id = auth.uid())) then
    raise exception 'Online booking isn''t available for this number. Please call the lab.';
  end if;
  return new;
end $$;
revoke execute on function public.check_blacklist() from public, anon, authenticated;

-- Which numbers a closed booking blacklists. An online booking: only the account's own phone (the
-- patient phone was typed by whoever booked, and could be anyone's). A walk-in: the phone staff took
-- down, and the account's if the booking was put on one.
create or replace function public.blacklist_phones(b public.bookings) returns text[] language sql stable security definer set search_path = public as $$
  select array(select distinct ph from unnest(array[
      case when b.source = 'online' then null else public.phone10(b.phone) end,
      (select public.phone10(p.phone) from public.profiles p where p.id = b.user_id)]) ph
    where ph ~ '^[6-9]\d{9}$');
$$;
revoke execute on function public.blacklist_phones(public.bookings) from public, anon, authenticated;

-- Same as in 20261228000000_ghosted.sql; only the numbers put on the blacklist changed.
create or replace function public.ghost_booking(bid uuid, add_to_blacklist boolean default true, reason text default '')
returns public.bookings language plpgsql security definer set search_path = public as $$
declare b public.bookings; inv public.invoices; due numeric := 0;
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
    insert into public.blacklist (phone, name, reason, booking_id, amount_due)
      select ph, b.patient_name, left(coalesce(reason, ''), 200), b.id, due from unnest(public.blacklist_phones(b)) ph
    on conflict (phone) do update set reason = excluded.reason, booking_id = excluded.booking_id,
      amount_due = public.blacklist.amount_due + excluded.amount_due, created_at = now();
  end if;
  return b;
end $$;

-- Same as in 20270104000000_no_show.sql; only the numbers put on the blacklist changed.
create or replace function public.no_show_booking(bid uuid, add_to_blacklist boolean default false, reason text default '')
returns public.bookings language plpgsql security definer set search_path = public as $$
declare b public.bookings; inv public.invoices; paid numeric := 0; what text;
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
    insert into public.blacklist (phone, name, reason, booking_id, amount_due)
      select ph, b.patient_name, left(coalesce(nullif(reason, ''), 'Did not come for the visit'), 200), b.id, 0
        from unnest(public.blacklist_phones(b)) ph
    on conflict (phone) do update set reason = excluded.reason, booking_id = excluded.booking_id, created_at = now();
  end if;
  return b;
end $$;
revoke execute on function public.ghost_booking(uuid, boolean, text), public.no_show_booking(uuid, boolean, text) from public, anon;
grant execute on function public.ghost_booking(uuid, boolean, text), public.no_show_booking(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. what customers read
-- ---------------------------------------------------------------------
-- The tables are read by admins (and phlebotomists their assigned visits); a customer reads their own
-- rows through these views, which leave out admin_notes, sample_fee, drawn_by, collector_id,
-- route_order, referrer_id, referred_by, sample_partner_id and costs_checked_at.
drop policy if exists "bookings: read own or admin" on public.bookings;
drop policy if exists "bookings: admin read" on public.bookings;
create policy "bookings: admin read" on public.bookings for select using ((select public.is_admin()));
drop policy if exists "invoices: read own or admin" on public.invoices;
drop policy if exists "invoices: admin read" on public.invoices;
create policy "invoices: admin read" on public.invoices for select using ((select public.is_admin()));

create or replace view public.my_bookings with (security_invoker = false) as
  select id, booking_no, user_id, source, patient_name, patient_age, patient_gender, family_member_id, phone,
         collection_type, address, slot_date, slot_time, items, subtotal, offer_discount, coupon_code, coupon_discount,
         home_charge, total, status, notes, prescription_path, report_path, report_uploaded_at, invoice_id,
         created_at, updated_at, lab_id, lat, lng, collected_at, amount_collected, collected_mode, report_sent_at
    from public.bookings where user_id = (select auth.uid());

create or replace view public.my_invoices with (security_invoker = false) as
  select id, invoice_no, booking_id, booking_no, user_id, patient_name, patient_age, patient_gender, phone, address,
         collection_type, slot_date, items, subtotal, offer_discount, coupon_code, coupon_discount, home_charge,
         extra_discount_type, extra_discount_value, extra_discount, discount_note, total, payment_status, payment_mode,
         created_at, payments, amount_paid, written_off
    from public.invoices where user_id = (select auth.uid());

-- read only: these simple views could otherwise be written through, past the tables' rules
revoke all on public.my_bookings, public.my_invoices from public, anon, authenticated;
grant select on public.my_bookings, public.my_invoices to authenticated;

-- attach_prescription returned the whole booking row; now only what the page needs
drop function if exists public.attach_prescription(uuid, text);
create function public.attach_prescription(bid uuid, path text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  select * into b from public.bookings where id = bid for update;
  if not found or (b.user_id is distinct from auth.uid() and not public.is_admin()) then
    raise exception 'Booking not found';
  end if;
  if b.status = 'cancelled' then raise exception 'This booking was cancelled'; end if;
  -- the file must sit in the booking owner's folder (customers can only upload to their own)
  if path is null or path not like coalesce(b.user_id::text, 'walkin') || '/%' or length(path) > 300 then
    raise exception 'Upload the prescription again';
  end if;
  update public.bookings set prescription_path = path, updated_at = now() where id = bid;
  return jsonb_build_object('id', bid, 'prescription_path', path);
end $$;
revoke all on function public.attach_prescription(uuid, text) from public, anon;
grant execute on function public.attach_prescription(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. prescription uploads: at most 20 a day per account
-- ---------------------------------------------------------------------
create or replace function public.prescription_uploads_today() returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from storage.objects
   where bucket_id = 'prescriptions' and name like (auth.uid()::text || '/%') and created_at > now() - interval '1 day';
$$;
revoke execute on function public.prescription_uploads_today() from public, anon;
grant execute on function public.prescription_uploads_today() to authenticated;

drop policy if exists "prescriptions: owner upload" on storage.objects;
create policy "prescriptions: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = (select auth.uid())::text
              and (select public.prescription_uploads_today()) < 20);

-- ---------------------------------------------------------------------
-- 7. phone notifications
-- ---------------------------------------------------------------------
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_agent text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  -- the push services of Chrome / Android / Edge / Samsung (Google), Firefox, Safari / iPhone and Windows;
  -- send-push calls this address, so it must not be any other server
  if length(coalesce(p_endpoint, '')) > 1000 or length(coalesce(p_p256dh, '')) > 200 or length(coalesce(p_auth, '')) > 100
     or coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
     or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'Not a valid notification subscription';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_agent, ''), 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, created_at = now();
  -- at most 5 phones per person: the newest stay
  delete from public.push_subscriptions where user_id = auth.uid()
     and id not in (select id from public.push_subscriptions where user_id = auth.uid() order by created_at desc limit 5);
end $$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 8. passwords
-- ---------------------------------------------------------------------
create or replace function public.admin_reset_password(target_user uuid, new_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'Admin access only'; end if;
  if length(coalesce(new_password, '')) < 8 or new_password !~ '[A-Za-z]' or new_password !~ '[0-9]' then
    raise exception 'The password needs at least 8 characters, with letters and numbers';
  end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
   where id = target_user;
  if not found then raise exception 'Customer not found'; end if;
end $$;
revoke execute on function public.admin_reset_password(uuid, text) from public, anon;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;

-- A signed-in person changes their own password: the current one must be right.
create or replace function public.change_my_password(current_password text, new_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare enc text;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  select encrypted_password into enc from auth.users where id = auth.uid();
  if coalesce(enc, '') = '' or extensions.crypt(coalesce(current_password, ''), enc) <> enc then
    raise exception 'The current password is wrong';
  end if;
  if length(coalesce(new_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
   where id = auth.uid();
end $$;
revoke execute on function public.change_my_password(text, text) from public, anon;
grant execute on function public.change_my_password(text, text) to authenticated;

-- Supabase Auth's own "update user" (any signed-in session could call it) no longer changes a password:
-- the two functions above do, and they run as the database owner, not as the Auth service.
create or replace function public.keep_password_from_auth_api()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- session_user: the role the Auth service logged in as (current_user is this function's owner)
  if session_user = 'supabase_auth_admin' and coalesce(old.encrypted_password, '') <> ''
     and new.encrypted_password is distinct from old.encrypted_password then
    new.encrypted_password := old.encrypted_password;
  end if;
  return new;
end $$;
revoke execute on function public.keep_password_from_auth_api() from public, anon, authenticated;
drop trigger if exists keep_password_from_auth_api on auth.users;
create trigger keep_password_from_auth_api before update of encrypted_password on auth.users
  for each row execute function public.keep_password_from_auth_api();

-- ---------------------------------------------------------------------
-- 9. admin live updates: a private channel
-- ---------------------------------------------------------------------
-- Realtime's table changes skip the read rules for deletes, so any signed-in person could see when a
-- booking or bill was deleted. The changes now go to the private channel admin-live, which only
-- admins can join.
create or replace function public.admin_live()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform realtime.broadcast_changes('admin-live', tg_op, tg_op, tg_table_name, tg_table_schema, new, old);
  return null;
exception when others then
  return null; -- a live update must never block the change itself
end $$;
revoke execute on function public.admin_live() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['bookings', 'invoices', 'expenses', 'recurring_costs', 'inventory_moves'] loop
    execute format('drop trigger if exists admin_live on public.%I', t);
    execute format('create trigger admin_live after insert or update or delete on public.%I for each row execute function public.admin_live()', t);
    begin
      execute format('alter publication supabase_realtime drop table public.%I', t);
    exception when others then null; -- not in the publication
    end;
  end loop;
end $$;

drop policy if exists "admin-live: admins read" on realtime.messages;
create policy "admin-live: admins read" on realtime.messages for select to authenticated
  using ((select realtime.topic()) = 'admin-live' and (select public.is_admin()));

-- ---------------------------------------------------------------------
-- 10. slot counts: signed-in people only (checkout needs a login)
-- ---------------------------------------------------------------------
revoke execute on function public.slot_counts(date) from public, anon;
grant execute on function public.slot_counts(date) to authenticated;
