-- CK Nutrition: a member's own AI-scan allowance per day, set by owners/admins in Admin
-- (for example a larger or unlimited allowance for someone who has an add-on).
-- No row = the standard daily limit (Admin -> Settings). daily_limit null = unlimited (a safety ceiling still applies).
-- Idempotent: safe to run more than once.

create table if not exists public.nutrition_scan_limits (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  daily_limit int check (daily_limit between 1 and 100),
  note        text check (char_length(note) <= 200),
  set_by      uuid references auth.users(id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table public.nutrition_scan_limits enable row level security;

drop policy if exists "scan limits: own read" on public.nutrition_scan_limits;
create policy "scan limits: own read" on public.nutrition_scan_limits for select
  using (user_id = auth.uid());
drop policy if exists "scan limits: owner/admin all" on public.nutrition_scan_limits;
create policy "scan limits: owner/admin all" on public.nutrition_scan_limits for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));
