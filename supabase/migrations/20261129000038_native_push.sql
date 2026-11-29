-- 0038: native push for the iPhone app (1.0.1). One row per phone that allowed notifications.
-- Server only (no row-level policies): the app sends its token to /api/push/native after a login
-- check, and the server sends through Apple (APNs). A token moves to whoever signed in last on that
-- phone, and is removed on sign-out, when Apple says it is gone, and with the account. Idempotent.

create table if not exists public.native_push_tokens (
  token        text primary key check (char_length(token) between 32 and 200),
  user_id      uuid not null references auth.users(id) on delete cascade,
  platform     text not null default 'ios' check (platform in ('ios','android')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists native_push_tokens_user on public.native_push_tokens (user_id);
alter table public.native_push_tokens enable row level security;
