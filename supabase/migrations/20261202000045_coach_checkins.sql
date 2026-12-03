-- Ask Coach as accountability coach: check-ins Coach schedules for a member (with her OK), sent as
-- an in-app and phone notification and/or an email at her local time. Written only by the server.
-- She reads her own (and can stop them in Ask Coach); owners, admins and coaches read them.
-- Idempotent: safe to run more than once.

create table if not exists public.coach_checkins (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  channel       text not null default 'push' check (channel in ('push', 'email', 'both')),
  subject       text not null default 'A check-in from your CK Coach' check (char_length(subject) <= 120),
  message       text not null check (char_length(message) between 1 and 600),
  local_time    text not null check (local_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  repeat        text not null default 'once' check (repeat in ('once', 'daily', 'weekdays', 'weekly')),
  weekday       smallint check (weekday between 0 and 6),
  timezone      text not null default 'America/Vancouver',
  next_at       timestamptz,
  active        boolean not null default true,
  sends         int not null default 0,
  last_sent_at  timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists coach_checkins_due on public.coach_checkins (next_at) where active;
create index if not exists coach_checkins_user on public.coach_checkins (user_id, created_at);
alter table public.coach_checkins enable row level security;

drop policy if exists "coach checkins: read own" on public.coach_checkins;
create policy "coach checkins: read own" on public.coach_checkins for select
  using (user_id = auth.uid());
drop policy if exists "coach checkins: staff read" on public.coach_checkins;
create policy "coach checkins: staff read" on public.coach_checkins for select
  using (public.has_staff_role(array['owner','admin','coach']));
