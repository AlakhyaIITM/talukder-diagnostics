-- Referrer names (doctors, pharmacies, labs, phlebotomists) for the walk-in form only.
-- Since 20270103000000_admin_only_referrals.sql the checkout no longer asks who referred the patient, so
-- only the lab's own staff use this list (Admin -> New booking). Visitors who are not signed in can no
-- longer call it, and a signed-in customer or phlebotomist gets an empty list. Admins get the same list.
-- Same function as in 20261224000000_referrals.sql, plus the admin check. Safe to run again.
create or replace function public.public_referrers()
returns table (id uuid, kind text, name text, place text) language sql stable security definer set search_path = public as $$
  select r.id, r.kind, r.name, r.place from public.referrers r where r.active and (select public.is_admin()) order by r.kind, r.name;
$$;
revoke execute on function public.public_referrers() from public, anon;
grant execute on function public.public_referrers() to authenticated;
