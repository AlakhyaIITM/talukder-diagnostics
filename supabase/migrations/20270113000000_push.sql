-- Phone notifications (Web Push).
--
-- How it works: something happens (a booking, a payment, the evening before a visit) → a row in
-- public.notifications (the outbox) → pg_net calls the send-push Edge Function with the row id → it sends
-- the message to every phone that person (or group) turned notifications on for, and marks the row sent.
--
-- Wording rule: messages show on the lock screen, so a customer's never names tests, results or amounts.
--
-- Kinds (each one is a switch on the Profile page; offers are off until the customer turns them on):
--   customer:     booking (confirmed / cancelled / moved by the lab), reminder (evening before), report, payment, offers
--   phlebotomist: visits (assigned, changed, cancelled, taken away)
--   admin:        new_booking (online + prescription + cancelled by the patient), collected, late, unassigned,
--                 stock, dues, daily, payments (recorded by another admin login)

create extension if not exists pg_net;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------------
-- Phones that receive notifications (one row per browser/app install)
-- ---------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  user_agent   text not null default '',
  created_at   timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "push: read own" on public.push_subscriptions for select using (user_id = (select auth.uid()));
create policy "push: delete own" on public.push_subscriptions for delete using (user_id = (select auth.uid()));
-- inserts go through save_push_subscription (a phone that changes account moves with it)

create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_agent text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Log in first'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then raise exception 'Not a valid notification subscription'; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_agent, ''), 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
end $$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

-- which kinds each person wants; a missing key means "on" (offers: "off")
alter table public.profiles add column if not exists notify_prefs jsonb not null default '{}';

-- ---------------------------------------------------------------------
-- The outbox
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id            bigserial primary key,
  user_id       uuid references public.profiles (id) on delete cascade, -- one person …
  audience      text check (audience in ('admins', 'offers')),           -- … or a group
  exclude_user  uuid,                                                    -- not the admin who did it
  kind          text not null,
  title         text not null,
  body          text not null default '',
  url           text not null default '#/',
  dedupe        text unique,                                             -- scheduled ones: once
  created_at    timestamptz not null default now(),
  sent_at       timestamptz,
  sent_count    int,
  error         text,
  check (user_id is not null or audience is not null)
);
create index if not exists notifications_user_idx on public.notifications (user_id);
create index if not exists notifications_created_idx on public.notifications (created_at);
alter table public.notifications enable row level security;
create policy "notifications: read own or admin" on public.notifications for select
  using (user_id = (select auth.uid()) or (audience = 'admins' and (select public.is_admin())));

-- where the send-push function lives; empty (no sending) until set on the hosted project, see docs/SETUP.md
create table if not exists public.push_config (
  id            int primary key default 1 check (id = 1),
  function_url  text not null
);
alter table public.push_config enable row level security; -- no policies: only the functions below read it

create or replace function public.push_dispatch()
returns trigger language plpgsql security definer set search_path = public as $$
declare u text;
begin
  select function_url into u from public.push_config where id = 1;
  if u is not null and u <> '' then
    perform net.http_post(url := u, body := jsonb_build_object('id', new.id), headers := '{"Content-Type": "application/json"}'::jsonb);
  end if;
  return new;
exception when others then
  return new; -- a notification must never block the booking or payment that caused it
end $$;
drop trigger if exists push_dispatch on public.notifications;
create trigger push_dispatch after insert on public.notifications for each row execute function public.push_dispatch();

create or replace function public.notify(p_user uuid, p_audience text, p_kind text, p_title text, p_body text, p_url text,
  p_dedupe text default null, p_exclude uuid default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_user is null and p_audience is null then return; end if;
  insert into public.notifications (user_id, audience, exclude_user, kind, title, body, url, dedupe)
  values (p_user, p_audience, p_exclude, p_kind, p_title, coalesce(p_body, ''), coalesce(p_url, '#/'), p_dedupe)
  on conflict (dedupe) do nothing;
end $$;
revoke all on function public.notify(uuid, text, text, text, text, text, text, uuid) from public, anon, authenticated;

-- "Fri 26 Dec"
create or replace function public.push_day(d date) returns text language sql immutable as $$
  select to_char(d, 'Dy DD Mon');
$$;

-- minutes after midnight when a slot starts ("06:30 – 07:30 AM", "11:30 AM – 12:30 PM"), like js/slots.js
create or replace function public.slot_start_minutes(label text) returns int language plpgsql immutable as $$
declare
  t text[]; h int; m int; own text; endm text; endh int; mer text;
begin
  t := regexp_match(coalesce(label, ''), '(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?[^0-9]*(\d{1,2})?(?::\d{2})?\s*(AM|PM)?', 'i');
  if t is null then return null; end if;
  h := t[1]::int; m := coalesce(t[2], '0')::int; own := upper(t[3]); endh := t[4]::int; endm := upper(t[5]);
  mer := coalesce(own, endm, '');
  if own is null and endm is not null and endh = 12 and h < 12 and h >= 9 then mer := 'AM'; end if;
  if mer = 'PM' and h < 12 then h := h + 12; end if;
  if mer = 'AM' and h = 12 then h := 0; end if;
  return h * 60 + m;
end $$;

-- true when a booking has a test whose preparation note asks for fasting (same reading as js/items.js)
create or replace function public.booking_needs_fasting(lines jsonb) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(lines, '[]'::jsonb)) l join public.items i on i.id = l ->> 'id'
    where lower(i.preparation) ~ 'fast'
      and lower(i.preparation) !~ '\m(no|not|non|without)\M[\s-]*(\w+\s+){0,2}fast|fast\w*\s+(is\s+)?not\s+(needed|required|necessary)|non-?fasting');
$$;

-- ---------------------------------------------------------------------
-- Bookings: 5, 9, 11 (customer) · 14, 15 (phlebotomist) · 19, 20, 21, 22 (admin)
-- ---------------------------------------------------------------------
create or replace function public.bookings_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid();
  by_admin boolean := public.is_admin();
  by_collector boolean := public.is_collector();
  cust text := '#/account/booking/' || new.id;
  adm text := '#/admin/booking/' || new.id;
  who text := coalesce(nullif(new.patient_name, ''), 'A patient');
  where_ text := case when new.collection_type = 'home' then 'Home visit' else 'At the lab' end;
  slot text := public.push_day(new.slot_date) || ' · ' || coalesce(new.slot_time, '');
  cname text;
  confirmed_now boolean := false;
begin
  if tg_op = 'INSERT' then
    if new.source = 'online' then
      if new.prescription_path is not null and jsonb_array_length(coalesce(new.items, '[]'::jsonb)) = 0 then
        perform public.notify(null, 'admins', 'new_booking', 'Prescription booking ' || new.booking_no, who || ' · ' || slot || '. Read the prescription and set the tests.', adm);
      else
        perform public.notify(null, 'admins', 'new_booking', 'New booking ' || new.booking_no, who || ' · ' || where_ || ' · ' || slot, adm);
      end if;
    elsif new.user_id is not null and new.status = 'confirmed' then
      perform public.notify(new.user_id, null, 'booking', 'Booking confirmed', 'Booking ' || new.booking_no || ' · ' || where_ || ' · ' || slot, cust);
    end if;
    if new.collector_id is not null and new.status not in ('cancelled', 'completed') then
      perform public.notify(new.collector_id, null, 'visits', 'New visit: ' || new.booking_no, who || ' · ' || slot, '#/collector');
    end if;
    return new;
  end if;

  -- confirmed by the lab
  if old.status = 'pending' and new.status = 'confirmed' and new.user_id is not null then
    confirmed_now := true; -- carries the new time too: no separate "moved" message
    perform public.notify(new.user_id, null, 'booking', 'Booking confirmed', 'Booking ' || new.booking_no || ' · ' || where_ || ' · ' || slot, cust);
  end if;

  -- cancelled: by the patient (tell the lab) or by the lab (tell the patient); the phlebotomist either way
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    if actor is not null and actor = new.user_id and not by_admin then
      perform public.notify(null, 'admins', 'new_booking', 'Cancelled by the patient: ' || new.booking_no, who || ' · ' || slot, adm);
    elsif new.user_id is not null then
      perform public.notify(new.user_id, null, 'booking', 'Booking cancelled', 'Booking ' || new.booking_no || ' was cancelled by the lab. Call us to book a new time.', cust);
    end if;
    if old.collector_id is not null then
      perform public.notify(old.collector_id, null, 'visits', 'Visit cancelled: ' || new.booking_no, who || ' · ' || public.push_day(old.slot_date) || ' · ' || coalesce(old.slot_time, ''), '#/collector');
    end if;
    return new;
  end if;

  -- moved to another day or time by the lab
  if (new.slot_date is distinct from old.slot_date or new.slot_time is distinct from old.slot_time) and new.status not in ('cancelled', 'completed') then
    if new.user_id is not null and not confirmed_now and (actor is null or actor is distinct from new.user_id) then
      perform public.notify(new.user_id, null, 'booking', 'Booking moved', 'Booking ' || new.booking_no || ' is now ' || slot, cust);
    end if;
    if new.collector_id is not null and new.collector_id is not distinct from old.collector_id then
      perform public.notify(new.collector_id, null, 'visits', 'Visit moved: ' || new.booking_no, who || ' · now ' || slot, '#/collector');
    end if;
  elsif new.address is distinct from old.address and new.collector_id is not null and new.collector_id is not distinct from old.collector_id
        and new.collection_type = 'home' and new.status not in ('cancelled', 'completed') then
    perform public.notify(new.collector_id, null, 'visits', 'Address changed: ' || new.booking_no, who || ' · ' || slot, '#/collector');
  end if;

  -- phlebotomist given or taken away
  if new.collector_id is distinct from old.collector_id and new.status not in ('cancelled', 'completed') then
    if new.collector_id is not null then
      perform public.notify(new.collector_id, null, 'visits', 'New visit: ' || new.booking_no, who || ' · ' || slot, '#/collector');
    end if;
    if old.collector_id is not null then
      perform public.notify(old.collector_id, null, 'visits', 'Visit taken off your list: ' || new.booking_no, who || ' · ' || public.push_day(old.slot_date), '#/collector');
    end if;
  end if;

  -- sample taken by a phlebotomist (the admin marking it at the lab needs no message)
  if old.collected_at is null and new.collected_at is not null and by_collector and not by_admin then
    select name into cname from public.profiles where id = actor;
    perform public.notify(null, 'admins', 'collected', coalesce(cname, 'Phlebotomist') || ' took the sample: ' || new.booking_no,
      who || case when coalesce(new.amount_collected, 0) > 0 then ' · ₹' || trim(to_char(new.amount_collected, 'FM999G999G990')) || ' ' || coalesce(nullif(lower(new.collected_mode), ''), 'cash') || ' taken' else ' · no payment taken' end, adm);
  end if;

  -- report ready
  if old.report_path is null and new.report_path is not null and new.user_id is not null then
    perform public.notify(new.user_id, null, 'report', 'Your report is ready', 'Booking ' || new.booking_no || '. Tap to view or download it.', cust);
  end if;
  return new;
end $$;
drop trigger if exists bookings_notify on public.bookings;
create trigger bookings_notify after insert or update on public.bookings for each row execute function public.bookings_notify();

-- ---------------------------------------------------------------------
-- Invoices: 10 (customer: payment received) · 28 (other admins)
-- ---------------------------------------------------------------------
create or replace function public.invoices_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  before numeric := case when tg_op = 'UPDATE' then coalesce(old.amount_paid, 0) else 0 end;
  aname text;
begin
  if coalesce(new.amount_paid, 0) <= before then return new; end if;
  if new.user_id is not null then
    perform public.notify(new.user_id, null, 'payment', 'Payment received',
      case when new.payment_status = 'paid' then 'Bill ' || new.invoice_no || ' is fully paid. Thank you.'
           else 'Thank you. Bill ' || new.invoice_no || ' still has a balance: tap to see it.' end,
      '#/invoice/' || new.id);
  end if;
  if public.is_admin() then
    select name into aname from public.profiles where id = auth.uid();
    perform public.notify(null, 'admins', 'payments', 'Payment recorded: ' || new.invoice_no,
      '₹' || trim(to_char(new.amount_paid - before, 'FM999G999G990')) || ' by ' || coalesce(aname, 'an admin') || ' · ' || coalesce(nullif(new.patient_name, ''), 'patient'),
      '#/invoice/' || new.id, null, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists invoices_notify on public.invoices;
create trigger invoices_notify after insert or update of payments, amount_paid on public.invoices for each row execute function public.invoices_notify();

-- ---------------------------------------------------------------------
-- Offers: 13 (customers who turned offers on), once per offer, when it first goes public
-- ---------------------------------------------------------------------
create or replace function public.offers_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  pub boolean := new.active and (new.coupon_code is null or new.show_banner);
  was boolean := tg_op = 'UPDATE' and old.active and (old.coupon_code is null or old.show_banner);
begin
  if pub and not coalesce(was, false) then
    perform public.notify(null, 'offers', 'offers', 'New offer: ' || new.title, coalesce(nullif(new.description, ''), 'Tap to see it.'), '#/offers', 'offer:' || new.id);
  end if;
  return new;
end $$;
drop trigger if exists offers_notify on public.offers;
create trigger offers_notify after insert or update on public.offers for each row execute function public.offers_notify();

-- ---------------------------------------------------------------------
-- Every 15 minutes: 7 (reminder 7 PM), 23 (visit late), 24 (6 PM), 25 + 26 (9 AM), 27 (9 PM); old rows cleared at 3 AM.
-- Times are the lab's (India). `at` lets the tests run it for any moment.
-- ---------------------------------------------------------------------
create or replace function public.push_tick(at timestamptz default now())
returns void language plpgsql security definer set search_path = public as $$
declare
  t timestamp := at at time zone 'Asia/Kolkata';
  d date := t::date;
  hm int := extract(hour from t)::int * 60 + extract(minute from t)::int;
  b record; n int; txt text; money numeric;
begin
  -- 7 PM: tomorrow's visits, with the fasting note when a test needs it
  if hm >= 19 * 60 and hm < 19 * 60 + 15 then
    for b in select * from public.bookings where slot_date = d + 1 and status = 'confirmed' and user_id is not null loop
      perform public.notify(b.user_id, null, 'reminder', 'Your visit is tomorrow',
        coalesce(b.slot_time, '') || ' · ' || case when b.collection_type = 'home' then 'We come to your address.' else 'At the lab.' end
          || case when public.booking_needs_fasting(b.items) then ' A test needs fasting: see the instructions in your booking.' else '' end,
        '#/account/booking/' || b.id, 'remind:' || b.id);
    end loop;
  end if;

  -- a home visit 30 minutes past its start with no sample taken
  for b in select bk.*, p.name as cname from public.bookings bk left join public.profiles p on p.id = bk.collector_id
           where bk.slot_date = d and bk.collection_type = 'home' and bk.status = 'confirmed' and bk.collected_at is null
             and public.slot_start_minutes(bk.slot_time) is not null and public.slot_start_minutes(bk.slot_time) + 30 <= hm loop
    perform public.notify(null, 'admins', 'late', 'Visit not started: ' || b.booking_no,
      coalesce(nullif(b.patient_name, ''), 'Patient') || ' · ' || b.slot_time || ' · ' || coalesce(b.cname, 'no phlebotomist'),
      '#/admin/booking/' || b.id, 'late:' || b.id);
  end loop;

  -- 6 PM: tomorrow's home visits nobody is going to
  if hm >= 18 * 60 and hm < 18 * 60 + 15 then
    select count(*) into n from public.bookings where slot_date = d + 1 and collection_type = 'home' and status in ('pending', 'confirmed') and collector_id is null;
    if n > 0 then
      perform public.notify(null, 'admins', 'unassigned', n || ' home visit' || case when n = 1 then '' else 's' end || ' tomorrow without a phlebotomist',
        'Give each one a phlebotomist on the Home visits page.', '#/admin/routes?date=' || (d + 1), 'unassigned:' || d);
    end if;
  end if;

  if hm >= 9 * 60 and hm < 9 * 60 + 15 then
    -- stock at or below its reminder, at labs whose stock has been entered
    select count(*), string_agg(name, ', ' order by name) filter (where rn <= 3) into n, txt from (
      select i.name, row_number() over (order by i.name) as rn
      from public.inventory_items i cross join (select distinct lab_id from public.inventory_moves) l
      where i.active and i.low_at > 0
        and coalesce((select sum(m.qty) from public.inventory_moves m where m.item_id = i.id and m.lab_id = l.lab_id), 0) <= i.low_at) x;
    if n > 0 then
      perform public.notify(null, 'admins', 'stock', n || ' stock item' || case when n = 1 then '' else 's' end || ' running low',
        txt || case when n > 3 then '…' else '' end, '#/admin/stock', 'stock:' || d);
    end if;
    -- rent and salaries due today (or on the last day, for a due day the month doesn't have), not yet paid
    select count(*), string_agg(r.name, ', ' order by r.name) into n, txt from public.recurring_costs r
    where r.active and least(r.due_day, extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int) = extract(day from d)::int
      and not exists (select 1 from public.expenses e where e.recurring_id = r.id and e.for_month = date_trunc('month', d)::date);
    if n > 0 then
      perform public.notify(null, 'admins', 'dues', 'Due today: ' || txt, 'Rent or salary to pay this month.', '#/admin/rent', 'dues:' || d);
    end if;
  end if;

  -- 9 PM: the day in one line
  if hm >= 21 * 60 and hm < 21 * 60 + 15 then
    select coalesce(sum((p ->> 'amount')::numeric), 0) into money
      from public.invoices i, jsonb_array_elements(i.payments) p where p ->> 'paid_on' = to_char(d, 'YYYY-MM-DD');
    perform public.notify(null, 'admins', 'daily',
      'Today: ' || (select count(*) from public.bookings where slot_date = d and status <> 'cancelled') || ' bookings, '
        || (select count(*) from public.bookings where (collected_at at time zone 'Asia/Kolkata')::date = d) || ' samples taken',
      (select count(*) from public.bookings where status = 'sample_collected' and report_path is null) || ' reports to upload · ₹'
        || trim(to_char(money, 'FM999G999G990')) || ' received',
      '#/admin', 'daily:' || d);
  end if;

  if hm >= 3 * 60 and hm < 3 * 60 + 15 then
    delete from public.notifications where created_at < at - interval '30 days';
  end if;
end $$;
revoke all on function public.push_tick(timestamptz) from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'push-tick';
  perform cron.schedule('push-tick', '*/15 * * * *', 'select public.push_tick()');
end $$;
