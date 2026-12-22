-- =====================================================================
--  Talukder's Diagnostics — database schema
--  Run this ONCE in Supabase → SQL Editor (then run supabase/seed.sql).
--  Safe defaults: Row Level Security is ON for every table.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '',
  phone       text unique,
  email       text not null default '',
  gender      text not null default '',
  dob         date,
  address     text not null default '',
  role        text not null default 'customer' check (role in ('customer', 'admin')),
  created_at  timestamptz not null default now()
);

create table if not exists public.family_members (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name        text not null,
  relation    text not null default '',
  gender      text not null default '',
  age         int check (age is null or (age >= 0 and age < 130)),
  created_at  timestamptz not null default now()
);

create table if not exists public.items (
  id           text primary key default gen_random_uuid()::text,
  type         text not null default 'test' check (type in ('test', 'package')),
  code         text,
  name         text not null,
  category     text not null default '',
  description  text not null default '',
  sample_type  text not null default '',
  preparation  text not null default '',
  report_time  text not null default '',
  price        numeric(10, 2) not null default 0 check (price >= 0),
  mrp          numeric(10, 2),
  parameters   int,
  includes     text[] not null default '{}',
  tag          text,
  popular      boolean not null default false,
  active       boolean not null default true,
  sort         int not null default 0,
  created_at   timestamptz not null default now()
);

create table if not exists public.offers (
  id             text primary key default gen_random_uuid()::text,
  title          text not null,
  description    text not null default '',
  discount_type  text not null default 'percent' check (discount_type in ('percent', 'flat')),
  value          numeric(10, 2) not null default 0 check (value >= 0),
  applies_to     text not null default 'all' check (applies_to in ('all', 'tests', 'packages', 'selected')),
  item_ids       text[] not null default '{}',
  coupon_code    text unique check (coupon_code is null or coupon_code = upper(coupon_code) and coupon_code <> ''),
  min_order      numeric(10, 2),
  max_discount   numeric(10, 2),
  start_date     date,
  end_date       date,
  active         boolean not null default true,
  show_banner    boolean not null default false,
  created_at     timestamptz not null default now()
);

create table if not exists public.settings (
  id    int primary key default 1 check (id = 1),
  data  jsonb not null default '{}'
);

create sequence if not exists public.booking_seq start 1001;
create sequence if not exists public.invoice_seq start 1;

create table if not exists public.bookings (
  id                 uuid primary key default gen_random_uuid(),
  booking_no         text not null unique default ('TD' || nextval('public.booking_seq')),
  user_id            uuid references public.profiles (id) on delete set null,
  source             text not null default 'online' check (source in ('online', 'walkin')),
  patient_name       text not null,
  patient_age        int,
  patient_gender     text not null default '',
  family_member_id   uuid references public.family_members (id) on delete set null,
  phone              text not null default '',
  collection_type    text not null default 'lab' check (collection_type in ('home', 'lab')),
  address            text not null default '',
  slot_date          date not null,
  slot_time          text not null default '',
  items              jsonb not null default '[]',
  subtotal           numeric(10, 2) not null default 0,
  offer_discount     numeric(10, 2) not null default 0,
  coupon_code        text,
  coupon_discount    numeric(10, 2) not null default 0,
  home_charge        numeric(10, 2) not null default 0,
  total              numeric(10, 2) not null default 0,
  status             text not null default 'pending'
                       check (status in ('pending', 'confirmed', 'sample_collected', 'completed', 'cancelled')),
  referred_by        text not null default '',
  notes              text not null default '',
  admin_notes        text not null default '',
  prescription_path  text,
  report_path        text,
  report_uploaded_at timestamptz,
  invoice_id         uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists bookings_user_idx on public.bookings (user_id);
create index if not exists bookings_slot_idx on public.bookings (slot_date, slot_time);

create table if not exists public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  invoice_no           text not null unique
                         default ('INV-' || to_char(now() at time zone 'Asia/Kolkata', 'YYMM') || '-' || lpad(nextval('public.invoice_seq')::text, 4, '0')),
  booking_id           uuid unique references public.bookings (id) on delete cascade,
  booking_no           text,
  user_id              uuid references public.profiles (id) on delete set null,
  patient_name         text not null default '',
  patient_age          int,
  patient_gender       text not null default '',
  phone                text not null default '',
  address              text not null default '',
  collection_type      text not null default '',
  slot_date            date,
  referred_by          text not null default '',
  items                jsonb not null default '[]',
  subtotal             numeric(10, 2) not null default 0,
  offer_discount       numeric(10, 2) not null default 0,
  coupon_code          text,
  coupon_discount      numeric(10, 2) not null default 0,
  home_charge          numeric(10, 2) not null default 0,
  extra_discount_type  text not null default 'flat' check (extra_discount_type in ('flat', 'percent')),
  extra_discount_value numeric(10, 2) not null default 0,
  extra_discount       numeric(10, 2) not null default 0,
  discount_note        text not null default '',
  total                numeric(10, 2) not null default 0,
  payment_status       text not null default 'unpaid' check (payment_status in ('paid', 'unpaid')),
  payment_mode         text not null default '',
  created_at           timestamptz not null default now()
);
create index if not exists invoices_created_idx on public.invoices (created_at);

-- ---------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles where id = auth.uid()), false);
$$;

-- discount amount in whole rupees, same rules as js/pricing.js (max_discount 0/null = no cap)
create or replace function public.calc_discount(amount numeric, dtype text, val numeric, maxd numeric)
returns numeric language sql immutable as $$
  select least(amount, round(greatest(0, least(amount,
           least(case when dtype = 'percent' then amount * coalesce(val, 0) / 100 else coalesce(val, 0) end,
                 coalesce(nullif(maxd, 0), 'infinity'::numeric))))));
$$;

create or replace function public.lab_today()
returns date language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date; $$;

-- New auth user → profile row (name & phone come from sign-up metadata)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, phone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'name', ''), nullif(new.raw_user_meta_data ->> 'phone', ''));
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Customers can't change their own role / phone / id.
-- (SQL Editor / service role have no auth.uid(), so "make admin" SQL still works.)
create or replace function public.protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.id := old.id; new.role := old.role; new.phone := old.phone; new.created_at := old.created_at;
  end if;
  return new;
end $$;

drop trigger if exists protect_profile on public.profiles;
create trigger protect_profile before update on public.profiles
  for each row execute function public.protect_profile();

-- Customer bookings: the server recalculates every price (offers, coupon,
-- home charge) from the catalogue, so prices can't be tampered with.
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

  if jsonb_typeof(new.items) is distinct from 'array' or jsonb_array_length(new.items) = 0 then
    raise exception 'Please add at least one test';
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
    home := case when free_above is not null and (after_off - cdisc) >= free_above then 0 else fee end;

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

drop trigger if exists price_booking on public.bookings;
create trigger price_booking before insert on public.bookings
  for each row execute function public.price_booking();

-- ---------------------------------------------------------------------
-- RPC functions (called from the website)
-- ---------------------------------------------------------------------
-- Look up a coupon by code (coupons aren't publicly listable)
create or replace function public.get_coupon(code text)
returns setof public.offers language sql stable security definer set search_path = public as $$
  select * from public.offers where coupon_code = upper(trim(code)) limit 1;
$$;

-- Booked home-collection counts per slot for a date (no personal data)
create or replace function public.slot_counts(d date)
returns table (slot_time text, n bigint) language sql stable security definer set search_path = public as $$
  select b.slot_time, count(*) from public.bookings b
   where b.slot_date = d and b.collection_type = 'home' and b.status <> 'cancelled'
   group by b.slot_time;
$$;

-- Customer cancels their own booking (only while not yet collected)
create or replace function public.cancel_booking(bid uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.bookings set status = 'cancelled', updated_at = now()
   where id = bid and user_id = auth.uid() and status in ('pending', 'confirmed');
  if not found then raise exception 'This booking can no longer be cancelled'; end if;
end $$;

-- Admin sets a new password for a customer (there is no SMS reset)
create or replace function public.admin_reset_password(target_user uuid, new_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'Admin access only'; end if;
  if length(coalesce(new_password, '')) < 6 then raise exception 'Password must be at least 6 characters'; end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
   where id = target_user;
  if not found then raise exception 'Customer not found'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles       enable row level security;
alter table public.family_members enable row level security;
alter table public.items          enable row level security;
alter table public.offers         enable row level security;
alter table public.settings       enable row level security;
alter table public.bookings       enable row level security;
alter table public.invoices       enable row level security;

-- profiles
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles for select
  using (id = auth.uid() or public.is_admin());
drop policy if exists "profiles: update own or admin" on public.profiles;
create policy "profiles: update own or admin" on public.profiles for update
  using (id = auth.uid() or public.is_admin()) with check (id = auth.uid() or public.is_admin());

-- family members
drop policy if exists "family: own" on public.family_members;
create policy "family: own" on public.family_members for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "family: admin read" on public.family_members;
create policy "family: admin read" on public.family_members for select using (public.is_admin());

-- catalogue
drop policy if exists "items: public read active" on public.items;
create policy "items: public read active" on public.items for select using (active or public.is_admin());
drop policy if exists "items: admin write" on public.items;
create policy "items: admin write" on public.items for all
  using (public.is_admin()) with check (public.is_admin());

-- offers (secret coupons are hidden unless show_banner)
drop policy if exists "offers: public read" on public.offers;
create policy "offers: public read" on public.offers for select
  using ((active and (coupon_code is null or show_banner)) or public.is_admin());
drop policy if exists "offers: admin write" on public.offers;
create policy "offers: admin write" on public.offers for all
  using (public.is_admin()) with check (public.is_admin());

-- settings
drop policy if exists "settings: public read" on public.settings;
create policy "settings: public read" on public.settings for select using (true);
drop policy if exists "settings: admin write" on public.settings;
create policy "settings: admin write" on public.settings for all
  using (public.is_admin()) with check (public.is_admin());

-- bookings
drop policy if exists "bookings: read own or admin" on public.bookings;
create policy "bookings: read own or admin" on public.bookings for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "bookings: customer create" on public.bookings;
create policy "bookings: customer create" on public.bookings for insert
  with check (
    public.is_admin() or (
      auth.uid() is not null
      and user_id = auth.uid()
      and status = 'pending' and source = 'online'
      and report_path is null and report_uploaded_at is null and invoice_id is null and admin_notes = ''
      and (family_member_id is null or exists (
            select 1 from public.family_members f where f.id = family_member_id and f.user_id = auth.uid()))
      and (prescription_path is null or prescription_path like auth.uid()::text || '/%')
    ));
drop policy if exists "bookings: admin update" on public.bookings;
create policy "bookings: admin update" on public.bookings for update
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "bookings: admin delete" on public.bookings;
create policy "bookings: admin delete" on public.bookings for delete using (public.is_admin());

-- invoices
drop policy if exists "invoices: read own or admin" on public.invoices;
create policy "invoices: read own or admin" on public.invoices for select
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "invoices: admin write" on public.invoices;
create policy "invoices: admin write" on public.invoices for all
  using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- Privileges (explicit, in case the project doesn't grant them by default)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.items, public.offers, public.settings to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_coupon(text), public.slot_counts(date), public.is_admin(),
  public.calc_discount(numeric, text, numeric, numeric), public.lab_today() to anon, authenticated;
grant execute on function public.cancel_booking(uuid), public.admin_reset_password(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- File storage: private buckets for reports and prescriptions
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('reports', 'reports', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('prescriptions', 'prescriptions', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- reports/<customer id>/<booking id>/<file>   (walk-ins: reports/walkin/…)
drop policy if exists "reports: admin all" on storage.objects;
create policy "reports: admin all" on storage.objects for all to authenticated
  using (bucket_id = 'reports' and public.is_admin())
  with check (bucket_id = 'reports' and public.is_admin());
drop policy if exists "reports: owner read" on storage.objects;
create policy "reports: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'reports' and (storage.foldername(name))[1] = auth.uid()::text);

-- prescriptions/<customer id>/<file>
drop policy if exists "prescriptions: owner upload" on storage.objects;
create policy "prescriptions: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'prescriptions' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "prescriptions: owner or admin read" on storage.objects;
create policy "prescriptions: owner or admin read" on storage.objects for select to authenticated
  using (bucket_id = 'prescriptions' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
drop policy if exists "prescriptions: admin delete" on storage.objects;
create policy "prescriptions: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'prescriptions' and public.is_admin());
