-- Only the database may call the send-push Edge Function.
--
-- The function is deployed with "Verify JWT" off (docs/SETUP.md, section 5), because the database calls it
-- without a login. That also let anyone on the internet call it. Now the database keeps a random secret in
-- push_config (which no visitor, customer or admin can read: the table has row level security and no
-- policies) and sends it with every call; the function refuses a call without it.
--
-- No visible change: the database's own calls carry the secret. Run this file BEFORE deploying the new
-- supabase/functions/send-push/index.ts (the new function refuses calls from a database without the secret).
-- Safe to run again; the secret is made once, when the column is added.
alter table public.push_config add column if not exists caller_secret text not null
  default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

create or replace function public.push_dispatch()
returns trigger language plpgsql security definer set search_path = public as $$
declare u text; s text;
begin
  select function_url, caller_secret into u, s from public.push_config where id = 1;
  if u is not null and u <> '' then
    perform net.http_post(url := u, body := jsonb_build_object('id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', coalesce(s, '')));
  end if;
  return new;
exception when others then
  return new; -- a notification must never block the booking or payment that caused it
end $$;
revoke all on function public.push_dispatch() from public, anon, authenticated;
