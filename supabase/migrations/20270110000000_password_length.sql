-- Passwords need at least 8 characters (was 6). The website checks the same, and the
-- Supabase Auth setting "Minimum password length" should be 8 too (Authentication → Providers → Email).
-- Existing shorter passwords still work for logging in; only new ones must be 8+.
create or replace function public.admin_reset_password(target_user uuid, new_password text)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not public.is_admin() then raise exception 'Admin access only'; end if;
  if length(coalesce(new_password, '')) < 8 then raise exception 'Password must be at least 8 characters'; end if;
  update auth.users
     set encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf')), updated_at = now()
   where id = target_user;
  if not found then raise exception 'Customer not found'; end if;
end $$;
revoke execute on function public.admin_reset_password(uuid, text) from public, anon;
grant execute on function public.admin_reset_password(uuid, text) to authenticated;
