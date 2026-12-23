-- "My tests": a customer can attach (or replace) the doctor's prescription on one of their
-- own bookings after it was made, and staff can attach one on the patient's behalf.

-- Customers may not update bookings directly (only admins can), so this goes through a
-- narrow function that changes nothing but prescription_path.
create or replace function public.attach_prescription(bid uuid, path text)
returns public.bookings
language plpgsql security definer set search_path = public as $$
declare b public.bookings;
begin
  if auth.uid() is null then raise exception 'Please log in first'; end if;
  select * into b from public.bookings where id = bid for update;
  if not found or (b.user_id is distinct from auth.uid() and not public.is_admin()) then
    raise exception 'Booking not found';
  end if;
  if b.status = 'cancelled' then raise exception 'This booking was cancelled'; end if;
  -- the file must sit in the booking owner's folder (customers can only upload to their own)
  if path is null or path not like coalesce(b.user_id::text, 'walkin') || '/%' or length(path) > 300 then
    raise exception 'Upload the prescription again';
  end if;
  update public.bookings set prescription_path = path, updated_at = now() where id = bid returning * into b;
  return b;
end $$;

revoke all on function public.attach_prescription(uuid, text) from public, anon;
grant execute on function public.attach_prescription(uuid, text) to authenticated;

-- staff upload a prescription into the patient's folder (or walkin/ for bookings without an account)
drop policy if exists "prescriptions: admin upload" on storage.objects;
create policy "prescriptions: admin upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'prescriptions' and public.is_admin());
