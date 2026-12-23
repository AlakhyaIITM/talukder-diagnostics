-- =====================================================================
--  Phase 6B: referrals and staff incentives (Phase 6C needs no database
--  change: the Google review links live in settings.labs).
--  Run in Supabase → SQL Editor AFTER 20261223000000_labs_collectors.sql.
--  Safe to run again.
--
--  * referrers: doctors, pharmacies and other labs that send patients, each
--    with an optional incentive % of the paid bill. Only admins can read the
--    table; customers get names only, through public_referrers().
--    India's NMC rules bar doctors from taking referral fees, so the % is 0
--    by default (the screen warns before a doctor gets one).
--  * bookings.referrer_id: picked at checkout or walk-in. The name is copied
--    into bookings.referred_by, which still holds a typed name when the
--    referrer isn't on the list.
--  * bookings.drawn_by: the staff member (collector / technician account) who
--    drew the blood. Empty = the owner. Collectors' home visits fill it in when
--    they mark the visit collected. Staff earn profiles.incentive_per_sample.
--  * payouts: what the lab paid a referrer or a staff member for a period.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tables and columns
-- ---------------------------------------------------------------------
create table if not exists public.referrers (
  id             uuid primary key default gen_random_uuid(),
  kind           text not null default 'doctor' check (kind in ('doctor', 'pharmacy', 'lab')),
  name           text not null check (length(trim(name)) between 2 and 80),
  place          text not null default '' check (length(place) <= 120),
  phone          text not null default '' check (phone = '' or phone ~ '^[0-9]{10}$'),
  incentive_pct  numeric(5, 2) not null default 0 check (incentive_pct between 0 and 100),
  active         boolean not null default true,
  created_at     timestamptz not null default now()
);

create table if not exists public.payouts (
  id           uuid primary key default gen_random_uuid(),
  referrer_id  uuid references public.referrers (id) on delete cascade,
  staff_id     uuid references public.profiles (id) on delete cascade,
  period_from  date not null,
  period_to    date not null,
  amount       numeric(10, 2) not null check (amount >= 0),
  paid_on      date not null default public.lab_today(),
  mode         text not null default '' check (length(mode) <= 20),
  note         text not null default '' check (length(note) <= 200),
  created_at   timestamptz not null default now(),
  check (period_to >= period_from),
  check (num_nonnulls(referrer_id, staff_id) = 1)
);
create index if not exists payouts_referrer_idx on public.payouts (referrer_id, period_from);
create index if not exists payouts_staff_idx on public.payouts (staff_id, period_from);

alter table public.bookings add column if not exists referrer_id uuid references public.referrers (id) on delete set null;
alter table public.bookings add column if not exists drawn_by uuid references public.profiles (id) on delete set null;
create index if not exists bookings_referrer_idx on public.bookings (referrer_id, slot_date);
create index if not exists bookings_drawn_by_idx on public.bookings (drawn_by, slot_date);

alter table public.profiles add column if not exists incentive_per_sample numeric(10, 2) not null default 0;
alter table public.profiles drop constraint if exists profiles_incentive_check;
alter table public.profiles add constraint profiles_incentive_check check (incentive_per_sample >= 0);

-- ---------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------
-- A booking's referrer must be on the list (and active, unless an admin sets it);
-- their name is copied into referred_by. Customers can't say who drew the blood.
create or replace function public.check_booking_referrer()
returns trigger language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if tg_op = 'INSERT' and not public.is_admin() then new.drawn_by := null; end if;
  if new.referrer_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.referrer_id is not distinct from old.referrer_id then return new; end if;
  select name, active into r from public.referrers where id = new.referrer_id;
  if not found or (not r.active and not public.is_admin()) then
    raise exception 'Please choose from the list';
  end if;
  new.referred_by := r.name;
  return new;
end $$;

drop trigger if exists check_booking_referrer on public.bookings;
create trigger check_booking_referrer before insert or update of referrer_id on public.bookings
  for each row execute function public.check_booking_referrer();

-- Staff can't change their own incentive (nor role / phone / lab, as before).
create or replace function public.protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.id := old.id; new.role := old.role; new.phone := old.phone; new.created_at := old.created_at;
    new.lab_id := old.lab_id; new.incentive_per_sample := old.incentive_per_sample;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- RPC functions
-- ---------------------------------------------------------------------
-- Names for the checkout picker: no phone numbers, no incentive %.
create or replace function public.public_referrers()
returns table (id uuid, kind text, name text, place text) language sql stable security definer set search_path = public as $$
  select r.id, r.kind, r.name, r.place from public.referrers r where r.active order by r.kind, r.name;
$$;

-- Collector marks a visit collected: as before, and now they are recorded as the one who drew the blood.
create or replace function public.collector_mark_collected(bid uuid, amount numeric default null, mode text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_collector() or public.is_admin()) then raise exception 'Collectors only'; end if;
  if amount is not null and amount < 0 then raise exception 'Amount can''t be negative'; end if;
  if length(coalesce(mode, '')) > 20 then raise exception 'Payment mode is too long'; end if;
  update public.bookings
     set status = 'sample_collected', collected_at = now(), amount_collected = amount,
         collected_mode = coalesce(mode, ''), updated_at = now(),
         drawn_by = coalesce(case when public.is_collector() then auth.uid() end, drawn_by, collector_id)
   where id = bid and (collector_id = auth.uid() or public.is_admin())
     and status in ('pending', 'confirmed');
  if not found then raise exception 'This visit can''t be marked collected (not assigned to you, or already done)'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security: admins only
-- ---------------------------------------------------------------------
alter table public.referrers enable row level security;
alter table public.payouts   enable row level security;

drop policy if exists "referrers: admin all" on public.referrers;
create policy "referrers: admin all" on public.referrers for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "payouts: admin all" on public.payouts;
create policy "payouts: admin all" on public.payouts for all
  using (public.is_admin()) with check (public.is_admin());

revoke all on public.referrers, public.payouts from anon;
grant select, insert, update, delete on public.referrers, public.payouts to authenticated;

revoke execute on function public.check_booking_referrer(), public.public_referrers() from public, anon;
grant execute on function public.public_referrers() to anon, authenticated;
