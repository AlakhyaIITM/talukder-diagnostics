-- Phlebotomists can be referrers too (e.g. a freelance technician who brings patients or samples).
-- Incentives depend on the lab's profit, so the app no longer works them out: the admin records
-- each payout by hand. referrers.incentive_pct and profiles.incentive_per_sample stay (unused) so
-- older data keeps loading.
alter table public.referrers drop constraint if exists referrers_kind_check;
alter table public.referrers add constraint referrers_kind_check
  check (kind in ('doctor', 'pharmacy', 'lab', 'phlebotomist'));
