-- Live admin lists: send booking and invoice changes over Supabase Realtime.
-- Row-level security still applies, so admins get every change, collectors only their own
-- visits and customers only their own bookings. Safe to run again.
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  begin alter publication supabase_realtime add table public.bookings; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.invoices; exception when duplicate_object then null; end;
end $$;
