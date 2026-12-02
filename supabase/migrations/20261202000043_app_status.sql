-- What each member's phone app reports: are notifications allowed, is Apple Health connected,
-- and how many times our "please turn this on" popups have been shown. Written only by the server
-- (/api/app-status, with her session checked); staff read it in Admin. No member reads or writes it directly.
-- Idempotent: safe to run more than once.

create table if not exists public.member_app_status (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  push_state       text check (push_state in ('on', 'blocked', 'prompt', 'old-app')),
  health_state     text check (health_state in ('on', 'off', 'old-app')),
  push_asks        int not null default 0,
  push_asked_at    timestamptz,
  health_asks      int not null default 0,
  health_asked_at  timestamptz,
  updated_at       timestamptz not null default now()
);
alter table public.member_app_status enable row level security;

drop policy if exists "app status: staff read" on public.member_app_status;
create policy "app status: staff read" on public.member_app_status for select
  using (public.has_staff_role(array['owner','admin','coach','support']));
