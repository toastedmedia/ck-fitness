-- Staff knowledge base, what the Admin Assistant learns from staff, and a tighter app_settings.
-- Server only tables: Admin reads and writes them with the service key after checking the staff
-- role. Idempotent: safe to run more than once.

-- Guides written or changed in Admin. A row with the address of a shipped guide replaces it.
create table if not exists public.kb_guides (
  slug        text primary key check (slug ~ '^[a-z0-9][a-z0-9-]{1,79}$'),
  place       text not null default 'start',
  title       text not null check (char_length(title) between 3 and 140),
  who         text[] not null default '{}',
  minutes     int not null default 3 check (minutes between 1 and 60),
  href        text not null default '/admin',
  keywords    text not null default '',
  steps       text[] not null check (cardinality(steps) between 1 and 12),
  note        text not null default '',
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null
);
alter table public.kb_guides enable row level security;

-- Ratings, corrections, questions without an answer, and suggested changes to guides.
create table if not exists public.assistant_feedback (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('helpful', 'wrong', 'question', 'guide_helpful', 'guide_change')),
  status      text not null default 'open' check (status in ('open', 'approved', 'dismissed', 'logged')),
  question    text not null default '',
  -- The same question in other words counts as one.
  question_key text not null default '',
  answer      text not null default '',
  -- What it should have said, or the change asked for.
  note        text not null default '',
  guide       text,
  -- A guide the weekly review drafted for an unanswered question, waiting for approval.
  suggestion  jsonb,
  times       int not null default 1,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  decided_by  uuid references auth.users(id) on delete set null,
  decided_at  timestamptz
);
alter table public.assistant_feedback enable row level security;
create index if not exists assistant_feedback_status on public.assistant_feedback (status, kind, updated_at desc);
create unique index if not exists assistant_feedback_open_question
  on public.assistant_feedback (question_key) where kind = 'question' and status = 'open';

-- One self-review a week.
create table if not exists public.assistant_reviews (
  week        date primary key,
  body        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
alter table public.assistant_reviews enable row level security;

-- app_settings was readable by anyone holding the public key. It now also holds staff-only things
-- (the Assistant's waiting replies, alert lists, tester emails), so only the settings the member app
-- and the public pages need stay readable. Owners and admins keep full access; the server is not
-- affected.
drop policy if exists "app_settings: anyone can read" on public.app_settings;
drop policy if exists "app_settings: public keys" on public.app_settings;
create policy "app_settings: public keys" on public.app_settings for select using (
  key in (
    'support_email', 'daily_goals', 'referral_reward', 'community_audience',
    'community_photo_approval', 'nutrition_daily_scans', 'feature_switches'
  )
);
