-- Consent records, and patients' data requests and complaints (pages #/grievance and Admin → Setup → Requests).
-- consents: what each person agreed to, which version of the policy, and when. Never changed afterwards.
-- privacy_requests: made only through send_privacy_request(), answered by an admin. Safe to run again.

create table if not exists public.consents (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  purpose        text not null check (purpose in ('account', 'booking')),
  policy_version text not null check (length(policy_version) between 1 and 20),
  guardian       boolean not null default false, -- agreed as the parent or legal guardian of a patient under 18
  patient_name   text not null default '' check (length(patient_name) <= 120),
  created_at     timestamptz not null default now()
);
create index if not exists consents_user_idx on public.consents (user_id, created_at);
alter table public.consents enable row level security;
revoke all on public.consents from anon, authenticated;
grant select on public.consents to authenticated;
grant insert (purpose, policy_version, guardian, patient_name) on public.consents to authenticated; -- not the time or the person
drop policy if exists "consents: own or admin read" on public.consents;
create policy "consents: own or admin read" on public.consents for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
drop policy if exists "consents: own insert" on public.consents;
create policy "consents: own insert" on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()));

create sequence if not exists public.privacy_request_seq start 1001;
revoke all on sequence public.privacy_request_seq from anon, authenticated;
create table if not exists public.privacy_requests (
  id         uuid primary key default gen_random_uuid(),
  request_no text not null unique default ('RQ' || nextval('public.privacy_request_seq')),
  user_id    uuid references public.profiles (id) on delete set null, -- the log stays when the account goes
  name       text not null default '',
  phone      text not null default '',
  kind       text not null check (kind in ('copy', 'correct', 'delete', 'withdraw', 'nominate', 'complaint')),
  message    text not null default '' check (length(message) <= 2000),
  status     text not null default 'open' check (status in ('open', 'done')),
  reply      text not null default '' check (length(reply) <= 2000),
  created_at timestamptz not null default now(),
  closed_at  timestamptz
);
create index if not exists privacy_requests_user_idx on public.privacy_requests (user_id);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from anon, authenticated;
grant select on public.privacy_requests to authenticated;
drop policy if exists "privacy_requests: own or admin read" on public.privacy_requests;
create policy "privacy_requests: own or admin read" on public.privacy_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create or replace function public.send_privacy_request(p_kind text, p_message text default '')
returns public.privacy_requests language plpgsql security definer set search_path = public as $$
declare me public.profiles; r public.privacy_requests;
begin
  select * into me from public.profiles where id = auth.uid() for update; -- one at a time, so the limit holds
  if me.id is null then raise exception 'Please log in first'; end if;
  if (select count(*) from public.privacy_requests where user_id = me.id and status = 'open') >= 5 then
    raise exception 'You already have 5 open requests. Please call us.';
  end if;
  insert into public.privacy_requests (user_id, name, phone, kind, message)
  values (me.id, me.name, coalesce(me.phone, ''), p_kind, trim(coalesce(p_message, ''))) returning * into r;
  begin
    perform public.notify(null, 'admins', 'privacy', 'New request ' || r.request_no, 'A patient sent a data request or complaint. Reply within 48 hours.', '#/admin/requests', 'privacy:' || r.id);
  exception when others then null; -- a message must never block the request
  end;
  return r;
end $$;

create or replace function public.close_privacy_request(p_id uuid, p_reply text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'You are not allowed to do that'; end if;
  update public.privacy_requests set status = 'done', reply = trim(coalesce(p_reply, '')), closed_at = now() where id = p_id and status = 'open';
  if not found then raise exception 'This request is already closed'; end if;
end $$;

-- Deletes the login, and with it the profile, family members, consents and phone subscriptions. Only for a
-- patient who asked for it. Bookings, bills and reports are the lab's records and stay, without the GPS point.
create or replace function public.erase_account(p_request uuid, p_reply text default '')
returns void language plpgsql security definer set search_path = public as $$
declare r public.privacy_requests;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'You are not allowed to do that'; end if;
  select * into r from public.privacy_requests where id = p_request and kind = 'delete' and status = 'open' for update;
  if r.id is null or r.user_id is null then raise exception 'There is no open request to delete this account'; end if;
  if not exists (select 1 from public.profiles where id = r.user_id and role = 'customer') then raise exception 'Only a patient account can be deleted here'; end if;
  if exists (select 1 from public.bookings where user_id = r.user_id and (status = 'sample_collected' or (status in ('pending', 'confirmed') and slot_date >= public.lab_today()))) then
    raise exception 'This patient has a booking in progress. Finish or cancel it first.';
  end if;
  update public.bookings set lat = null, lng = null where user_id = r.user_id and (lat is not null or lng is not null);
  update public.privacy_requests set status = 'done', closed_at = now(), reply = coalesce(nullif(trim(p_reply), ''), 'Account deleted') where id = r.id;
  delete from auth.users where id = r.user_id;
end $$;

revoke all on function public.send_privacy_request(text, text), public.close_privacy_request(uuid, text), public.erase_account(uuid, text) from public, anon;
grant execute on function public.send_privacy_request(text, text), public.close_privacy_request(uuid, text), public.erase_account(uuid, text) to authenticated;
