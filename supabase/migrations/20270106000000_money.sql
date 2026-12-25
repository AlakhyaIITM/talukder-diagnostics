-- =====================================================================
--  Money: expenses, rent & salaries, service fees, profit.
--
--  * expenses: what the lab spends (admin only), optionally for one booking.
--  * recurring_costs: rent and salary lines set up once; each month's payment is an expense row
--    pointing at its line (recurring_id + for_month).
--  * Service fees are paid only for work done: ₹ per sample a phlebotomist drew or a pharmacy
--    collection point collected (bookings.sample_partner_id), or ₹ per sample for staff
--    (profiles.incentive_per_sample). Never a % of the bill, and never anything to a doctor:
--    India's NMC rules forbid referral fees.
--  Profit is worked out in the browser: payments received − expenses − service fees paid.
-- =====================================================================

-- ---------- expenses ----------
create table if not exists public.expenses (
  id           uuid primary key default gen_random_uuid(),
  spent_on     date not null default public.lab_today(),
  amount       numeric(10, 2) not null check (amount > 0),
  category     text not null check (category in ('outsourced', 'kits', 'rent', 'salaries', 'utilities', 'travel', 'repairs', 'other')),
  mode         text not null default '' check (length(mode) <= 20),
  note         text not null default '' check (length(note) <= 200),
  booking_id   uuid references public.bookings (id) on delete set null,
  recurring_id uuid,
  for_month    date check (for_month is null or extract(day from for_month) = 1),
  created_by   uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now(),
  check ((recurring_id is null) = (for_month is null))
);
create index if not exists expenses_day_idx on public.expenses (spent_on);
create index if not exists expenses_booking_idx on public.expenses (booking_id) where booking_id is not null;

-- ---------- rent & salaries ----------
create table if not exists public.recurring_costs (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('rent', 'salary')),
  name        text not null check (length(name) between 1 and 80),
  staff_id    uuid references public.profiles (id) on delete set null,
  lab_id      text not null default '' check (length(lab_id) <= 40),
  amount      numeric(10, 2) not null check (amount > 0),
  due_day     int not null default 5 check (due_day between 1 and 28),
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  check (kind = 'salary' or staff_id is null)
);
alter table public.expenses drop constraint if exists expenses_recurring_fk;
alter table public.expenses add constraint expenses_recurring_fk foreign key (recurring_id) references public.recurring_costs (id) on delete set null;
create index if not exists expenses_recurring_idx on public.expenses (recurring_id, for_month) where recurring_id is not null;

-- a rent or salary payment carries its line's category
create or replace function public.expense_recurring_category()
returns trigger language plpgsql set search_path = public as $$
declare k text;
begin
  if new.recurring_id is not null then
    select kind into k from public.recurring_costs where id = new.recurring_id;
    if k is null then raise exception 'Rent or salary line not found'; end if;
    new.category := case k when 'rent' then 'rent' else 'salaries' end;
  end if;
  return new;
end $$;
drop trigger if exists expense_recurring_category on public.expenses;
create trigger expense_recurring_category before insert or update on public.expenses
  for each row execute function public.expense_recurring_category();

alter table public.expenses enable row level security;
alter table public.recurring_costs enable row level security;
drop policy if exists expenses_admin on public.expenses;
create policy expenses_admin on public.expenses for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists recurring_admin on public.recurring_costs;
create policy recurring_admin on public.recurring_costs for all using (public.is_admin()) with check (public.is_admin());

-- ---------- service fees: for work done only ----------
update public.referrers set incentive_pct = 0 where incentive_pct <> 0;
alter table public.referrers drop constraint if exists referrers_no_pct;
alter table public.referrers add constraint referrers_no_pct check (incentive_pct = 0);
alter table public.referrers add column if not exists fee_per_sample numeric(10, 2) not null default 0 check (fee_per_sample >= 0);
-- only a phlebotomist (draws blood) or a pharmacy collection point (collects samples) does work the lab pays for
alter table public.referrers drop constraint if exists referrers_fee_kind;
alter table public.referrers add constraint referrers_fee_kind check (fee_per_sample = 0 or kind in ('pharmacy', 'phlebotomist'));

-- who drew or collected the sample outside the lab's own staff
alter table public.bookings add column if not exists sample_partner_id uuid references public.referrers (id) on delete set null;
create or replace function public.check_sample_partner()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.sample_partner_id is not null and not exists (select 1 from public.referrers where id = new.sample_partner_id and kind in ('pharmacy', 'phlebotomist')) then
    raise exception 'Only a phlebotomist or a pharmacy collection point can be recorded as taking the sample';
  end if;
  return new;
end $$;
drop trigger if exists check_sample_partner on public.bookings;
create trigger check_sample_partner before insert or update of sample_partner_id on public.bookings
  for each row execute function public.check_sample_partner();

-- customers can't set it (nor report_sent_at, as before)
create or replace function public.clear_report_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then new.report_sent_at := null; new.sample_partner_id := null; end if;
  return new;
end $$;

-- a payment says what work it was for, and never goes to a doctor or a lab
alter table public.payouts add column if not exists work_note text not null default '' check (length(work_note) <= 120);
create or replace function public.check_payout_payee()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.referrer_id is not null and exists (select 1 from public.referrers where id = new.referrer_id and kind in ('doctor', 'lab')) then
    raise exception 'Doctors and labs can’t be paid: fees are only for samples a phlebotomist or a collection point took';
  end if;
  return new;
end $$;
drop trigger if exists check_payout_payee on public.payouts;
create trigger check_payout_payee before insert or update on public.payouts
  for each row execute function public.check_payout_payee();

-- live Money pages
do $$ begin
  begin alter publication supabase_realtime add table public.expenses; exception when duplicate_object or undefined_object then null; end;
  begin alter publication supabase_realtime add table public.recurring_costs; exception when duplicate_object or undefined_object then null; end;
end $$;
