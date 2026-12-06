-- Members who pay in cash or by e-transfer: given by hand, but counted as paying, with the monthly
-- amount they pay (before GST) so Admin revenue includes them. Safe to run more than once.
alter table public.memberships drop constraint if exists memberships_manual_kind_check;
alter table public.memberships
  add constraint memberships_manual_kind_check
  check (manual_kind in ('complimentary', 'paid', 'test'));
alter table public.memberships
  add column if not exists manual_monthly numeric(8, 2)
  check (manual_monthly is null or manual_monthly >= 0);
