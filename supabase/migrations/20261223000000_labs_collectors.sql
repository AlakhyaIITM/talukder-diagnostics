-- =====================================================================
--  Phase 6A: two labs (Falakata, Jateswar) and home-collection routes.
--  Run in Supabase → SQL Editor AFTER 20261222000000_init.sql.
--  Safe to run again.
--
--  * The labs are listed in settings.labs; a booking says which lab it belongs to.
--  * A collector is a normal account the admin switches to role "collector".
--    Collectors see only the home visits assigned to them, and can only mark
--    them "sample collected" (through collector_mark_collected()).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('customer', 'admin', 'collector'));
alter table public.profiles add column if not exists lab_id text not null default '';

alter table public.bookings add column if not exists lab_id text not null default '';
alter table public.bookings add column if not exists collector_id uuid references public.profiles (id) on delete set null;
alter table public.bookings add column if not exists route_order int;
alter table public.bookings add column if not exists lat numeric(9, 6);
alter table public.bookings add column if not exists lng numeric(9, 6);
alter table public.bookings add column if not exists collected_at timestamptz;
alter table public.bookings add column if not exists amount_collected numeric(10, 2);
alter table public.bookings add column if not exists collected_mode text not null default '';

alter table public.bookings drop constraint if exists bookings_latlng_check;
alter table public.bookings add constraint bookings_latlng_check
  check ((lat is null and lng is null)
      or (lat is not null and lng is not null and lat between -90 and 90 and lng between -180 and 180));
alter table public.bookings drop constraint if exists bookings_amount_collected_check;
alter table public.bookings add constraint bookings_amount_collected_check check (amount_collected is null or amount_collected >= 0);

create index if not exists bookings_collector_idx on public.bookings (collector_id, slot_date);

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.is_collector()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'collector' from public.profiles where id = auth.uid()), false);
$$;

-- Customers can't change their own role / phone / lab (now also lab_id).
create or replace function public.protect_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.id := old.id; new.role := old.role; new.phone := old.phone; new.created_at := old.created_at; new.lab_id := old.lab_id;
  end if;
  return new;
end $$;

-- New customer bookings: the lab must be one of ours (first lab if none chosen),
-- and customers can't assign collectors, routes or collection details.
create or replace function public.check_booking_lab()
returns trigger language plpgsql security definer set search_path = public as $$
declare labs jsonb;
begin
  if public.is_admin() then return new; end if;
  new.collector_id := null; new.route_order := null;
  new.collected_at := null; new.amount_collected := null; new.collected_mode := '';
  select data -> 'labs' into labs from public.settings where id = 1;
  if labs is null or jsonb_typeof(labs) <> 'array' or jsonb_array_length(labs) = 0 then
    new.lab_id := '';
  elsif coalesce(new.lab_id, '') = '' then
    new.lab_id := labs -> 0 ->> 'id';
  elsif not exists (select 1 from jsonb_array_elements(labs) l where l ->> 'id' = new.lab_id) then
    raise exception 'Please choose one of our labs';
  end if;
  return new;
end $$;

drop trigger if exists check_booking_lab on public.bookings;
create trigger check_booking_lab before insert on public.bookings
  for each row execute function public.check_booking_lab();

-- ---------------------------------------------------------------------
-- RPC functions
-- ---------------------------------------------------------------------
-- Admin: make an account a collector (for one lab) or a customer again. Admins can't be changed here.
create or replace function public.admin_set_role(target_user uuid, new_role text, lab text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access only'; end if;
  if new_role not in ('customer', 'collector') then raise exception 'Role must be customer or collector'; end if;
  update public.profiles
     set role = new_role, lab_id = case when new_role = 'collector' then coalesce(lab, '') else '' end
   where id = target_user and role <> 'admin';
  if not found then raise exception 'Account not found (admin accounts can''t be changed here)'; end if;
  if new_role = 'customer' then
    update public.bookings set collector_id = null, route_order = null
     where collector_id = target_user and status in ('pending', 'confirmed');
  end if;
end $$;

-- Admin: assign stops to a collector in this order (null collector = unassign).
create or replace function public.set_route(ids uuid[], collector uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin access only'; end if;
  if collector is not null and not exists (select 1 from public.profiles where id = collector and role = 'collector') then
    raise exception 'That account is not a collector';
  end if;
  update public.bookings b
     set collector_id = collector,
         route_order = case when collector is null then null else o.ord end,
         updated_at = now()
    from unnest(ids) with ordinality as o(id, ord)
   where b.id = o.id;
end $$;

-- Collector: mark one of their own visits as collected, with what was paid.
create or replace function public.collector_mark_collected(bid uuid, amount numeric default null, mode text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_collector() or public.is_admin()) then raise exception 'Collectors only'; end if;
  if amount is not null and amount < 0 then raise exception 'Amount can''t be negative'; end if;
  if length(coalesce(mode, '')) > 20 then raise exception 'Payment mode is too long'; end if;
  update public.bookings
     set status = 'sample_collected', collected_at = now(), amount_collected = amount,
         collected_mode = coalesce(mode, ''), updated_at = now()
   where id = bid and (collector_id = auth.uid() or public.is_admin())
     and status in ('pending', 'confirmed');
  if not found then raise exception 'This visit can''t be marked collected (not assigned to you, or already done)'; end if;
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security: collectors read only their assigned visits
-- (and their own bookings as a customer, through the existing policy).
-- They have no update policy: changes go through collector_mark_collected().
-- ---------------------------------------------------------------------
drop policy if exists "bookings: collector reads assigned" on public.bookings;
create policy "bookings: collector reads assigned" on public.bookings for select
  using (collector_id = auth.uid() and public.is_collector());

revoke execute on function public.check_booking_lab(), public.admin_set_role(uuid, text, text),
  public.set_route(uuid[], uuid), public.collector_mark_collected(uuid, numeric, text) from public, anon;
-- is_collector() is used inside a read policy, so guests must be able to call it (it just says false).
grant execute on function public.is_collector() to anon, authenticated;
grant execute on function public.admin_set_role(uuid, text, text),
  public.set_route(uuid[], uuid), public.collector_mark_collected(uuid, numeric, text) to authenticated;

-- Labs for an existing project (new projects get them from seed.sql).
update public.settings
   set data = data || jsonb_build_object('labs', jsonb_build_array(
     jsonb_build_object('id', 'falakata', 'name', 'Falakata', 'address', 'Falakata, Alipurduar, West Bengal',
       'map_query', 'Falakata, West Bengal', 'timings', coalesce(data ->> 'timings', '')),
     jsonb_build_object('id', 'jateswar', 'name', 'Jateswar', 'address', 'Jateswar, Alipurduar, West Bengal',
       'map_query', 'Jateswar, West Bengal', 'timings', coalesce(data ->> 'timings', ''))))
 where id = 1 and not (data ? 'labs');
