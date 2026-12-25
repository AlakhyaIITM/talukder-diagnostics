-- Stock (vials, containers, needles, rapid kits) at each lab, and the costs window after a report.
--
-- inventory_items   what the lab keeps; `use_key` lets the costs window suggest what a booking used
-- inventory_moves   a ledger: +qty bought, −qty used, ± an adjustment. Stock = sum(qty) per item per lab.
-- bookings.costs_checked_at   set when the costs of a finished booking were entered.

create table if not exists public.inventory_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  kind text not null default 'consumable' check (kind in ('tube', 'container', 'needle', 'consumable', 'kit')),
  use_key text not null default '' check (length(use_key) <= 20),
  for_tests text[] not null default '{}',
  unit text not null default 'pcs' check (length(unit) <= 20),
  low_at integer not null default 0 check (low_at >= 0),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_moves (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.inventory_items (id) on delete cascade,
  lab_id text not null check (length(lab_id) between 1 and 40),
  qty integer not null check (qty <> 0),
  reason text not null check (reason in ('purchase', 'used', 'adjust')),
  booking_id uuid references public.bookings (id) on delete set null,
  expense_id uuid references public.expenses (id) on delete set null,
  moved_on date not null default public.lab_today(),
  note text not null default '' check (length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (reason <> 'purchase' or qty > 0),
  check (reason <> 'used' or qty < 0)
);
create index if not exists inventory_moves_item_lab_idx on public.inventory_moves (item_id, lab_id);
create index if not exists inventory_moves_booking_idx on public.inventory_moves (booking_id);
create index if not exists inventory_moves_expense_idx on public.inventory_moves (expense_id);
create index if not exists inventory_moves_created_by_idx on public.inventory_moves (created_by);

alter table public.inventory_items enable row level security;
alter table public.inventory_moves enable row level security;
drop policy if exists "inventory items: admin" on public.inventory_items;
create policy "inventory items: admin" on public.inventory_items for all using (public.is_admin()) with check (public.is_admin());
drop policy if exists "inventory moves: admin" on public.inventory_moves;
create policy "inventory moves: admin" on public.inventory_moves for all using (public.is_admin()) with check (public.is_admin());

-- a booking's costs were entered (the window after the report)
alter table public.bookings add column if not exists costs_checked_at timestamptz;
create or replace function public.clear_report_sent()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then new.report_sent_at := null; new.sample_partner_id := null; new.costs_checked_at := null; end if;
  return new;
end $$;
revoke execute on function public.clear_report_sent() from public, anon, authenticated;

-- The costs window in one step: who took the sample, what it used, what another lab charged.
-- used = [{"item_id": "…", "qty": 2}, …] (replaces what was recorded for this booking before).
create or replace function public.save_booking_costs(bid uuid, drawn uuid, partner uuid, used jsonb, outside numeric, outside_note text)
returns void language plpgsql set search_path = public as $$
declare b public.bookings; u jsonb;
begin
  if not public.is_admin() then raise exception 'You are not allowed to do that'; end if;
  select * into b from public.bookings where id = bid;
  if not found then raise exception 'Booking not found'; end if;
  if coalesce(b.lab_id, '') = '' then raise exception 'This booking has no lab'; end if;
  update public.bookings set drawn_by = drawn, sample_partner_id = partner, costs_checked_at = now() where id = bid;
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
revoke execute on function public.save_booking_costs(uuid, uuid, uuid, jsonb, numeric, text) from public, anon;
grant execute on function public.save_booking_costs(uuid, uuid, uuid, jsonb, numeric, text) to authenticated;

-- Buying stock: the Materials expense and the stock it adds, together.
-- lines = [{"item_id": "…", "qty": 100}, …]
create or replace function public.restock(lab text, lines jsonb, cost numeric, spent date, pay_mode text, note text)
returns uuid language plpgsql set search_path = public as $$
declare ex uuid; l jsonb; n int := 0;
begin
  if not public.is_admin() then raise exception 'You are not allowed to do that'; end if;
  if coalesce(lab, '') = '' then raise exception 'Which lab is it for?'; end if;
  if spent > public.lab_today() then raise exception 'The date can’t be in the future'; end if;
  if coalesce(cost, 0) > 0 then
    insert into public.expenses (spent_on, amount, category, mode, note)
    values (coalesce(spent, public.lab_today()), round(cost, 2), 'kits', left(coalesce(pay_mode, ''), 20), left(coalesce(nullif(trim(note), ''), 'Stock bought'), 200))
    returning id into ex;
  end if;
  for l in select * from jsonb_array_elements(coalesce(lines, '[]'::jsonb)) loop
    if (l ->> 'qty')::int > 0 then
      insert into public.inventory_moves (item_id, lab_id, qty, reason, expense_id, moved_on, note)
      values ((l ->> 'item_id')::uuid, lab, (l ->> 'qty')::int, 'purchase', ex, coalesce(spent, public.lab_today()), left(coalesce(note, ''), 200));
      n := n + 1;
    end if;
  end loop;
  if n = 0 then raise exception 'Enter how many you bought'; end if;
  return ex;
end $$;
revoke execute on function public.restock(text, jsonb, numeric, date, text, text) from public, anon;
grant execute on function public.restock(text, jsonb, numeric, date, text, text) to authenticated;

-- live Stock page
do $$ begin
  begin alter publication supabase_realtime add table public.inventory_moves; exception when others then null; end;
end $$;

-- A starting list (standard colour codes, ISO 6710). The lab renames, adds or hides items.
insert into public.inventory_items (name, kind, use_key, for_tests, unit, low_at, sort)
select v.name, v.kind, v.use_key, v.for_tests, v.unit, v.low_at, v.sort from (values
  ('EDTA tube (lavender cap)', 'tube', 'edta', '{}'::text[], 'pcs', 50, 1),
  ('Serum tube with gel (yellow cap)', 'tube', 'serum', '{}'::text[], 'pcs', 50, 2),
  ('Plain tube (red cap)', 'tube', 'plain', '{}'::text[], 'pcs', 20, 3),
  ('Citrate tube (light blue cap)', 'tube', 'citrate', '{}'::text[], 'pcs', 20, 4),
  ('Fluoride tube (grey cap)', 'tube', 'fluoride', '{}'::text[], 'pcs', 30, 5),
  ('Heparin tube (green cap)', 'tube', 'heparin', '{}'::text[], 'pcs', 10, 6),
  ('ESR tube (black cap)', 'tube', 'esr', '{}'::text[], 'pcs', 20, 7),
  ('Blood culture bottle', 'tube', 'culture', '{}'::text[], 'pcs', 5, 8),
  ('Urine container (sterile)', 'container', 'urine', '{}'::text[], 'pcs', 30, 10),
  ('24-hour urine container', 'container', 'urine24', '{}'::text[], 'pcs', 5, 11),
  ('Stool container', 'container', 'stool', '{}'::text[], 'pcs', 10, 12),
  ('Sputum container', 'container', 'sputum', '{}'::text[], 'pcs', 10, 13),
  ('Vacutainer needle 21G', 'needle', 'needle', '{}'::text[], 'pcs', 50, 20),
  ('Needle holder', 'needle', '', '{}'::text[], 'pcs', 5, 21),
  ('Butterfly needle 23G (scalp vein set)', 'needle', '', '{}'::text[], 'pcs', 20, 22),
  ('Syringe 5 ml with needle', 'needle', '', '{}'::text[], 'pcs', 30, 23),
  ('Syringe 2 ml with needle', 'needle', '', '{}'::text[], 'pcs', 30, 24),
  ('Alcohol swabs', 'consumable', 'swab', '{}'::text[], 'pcs', 100, 30),
  ('Gloves', 'consumable', '', '{}'::text[], 'pairs', 50, 31),
  ('Cotton roll', 'consumable', '', '{}'::text[], 'rolls', 2, 32),
  ('Plaster strips', 'consumable', '', '{}'::text[], 'pcs', 50, 33),
  ('Tourniquet', 'consumable', '', '{}'::text[], 'pcs', 2, 34),
  ('Sharps container', 'consumable', '', '{}'::text[], 'pcs', 1, 35),
  ('Biohazard bags', 'consumable', '', '{}'::text[], 'pcs', 20, 36),
  ('Dengue NS1 rapid kit', 'kit', '', array['ns1']::text[], 'tests', 10, 40),
  ('Dengue IgG/IgM rapid kit', 'kit', '', array['dengue-igg-rapid', 'dengue-igm-rapid']::text[], 'tests', 10, 41),
  ('Malaria antigen rapid kit', 'kit', '', array['mal']::text[], 'tests', 10, 42),
  ('HBsAg rapid kit', 'kit', '', array['hbsag']::text[], 'tests', 10, 43),
  ('HIV rapid kit', 'kit', '', array['hiv-rapid-card-test']::text[], 'tests', 10, 44),
  ('HCV rapid kit', 'kit', '', array['hcv-card-test']::text[], 'tests', 10, 45),
  ('Urine pregnancy kit', 'kit', '', array['urine-pregnancy-test']::text[], 'tests', 10, 46)
) as v (name, kind, use_key, for_tests, unit, low_at, sort)
where not exists (select 1 from public.inventory_items i where lower(i.name) = lower(v.name));
