-- Hand-given memberships say why they are free, so Admin can split members into paying (Stripe),
-- complimentary (studio clients, gifts: counted as members, never as revenue) and test or internal
-- accounts (not counted at all). Stripe rows leave it empty. Safe to run more than once.
alter table public.memberships
  add column if not exists manual_kind text
  check (manual_kind in ('complimentary', 'test'));

update public.memberships
  set manual_kind = 'complimentary'
  where provider = 'manual' and manual_kind is null;
