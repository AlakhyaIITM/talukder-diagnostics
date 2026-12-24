-- Lab photos for the home page gallery: a public bucket, so anyone can view them;
-- only staff with the admin role can add, change or remove a photo.
-- The list of photos (url, path, caption, lab) lives in settings.data.photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site', 'site', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "site: admin insert" on storage.objects;
create policy "site: admin insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'site' and public.is_admin());

drop policy if exists "site: admin update" on storage.objects;
create policy "site: admin update" on storage.objects for update to authenticated
  using (bucket_id = 'site' and public.is_admin())
  with check (bucket_id = 'site' and public.is_admin());

drop policy if exists "site: admin delete" on storage.objects;
create policy "site: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'site' and public.is_admin());

-- the dashboard lists the bucket's files when it removes one
drop policy if exists "site: admin read" on storage.objects;
create policy "site: admin read" on storage.objects for select to authenticated
  using (bucket_id = 'site' and public.is_admin());
