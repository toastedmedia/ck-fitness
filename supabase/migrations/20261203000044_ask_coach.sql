-- Ask Coach: the AI coach inside the app (CK Membership).
-- Conversations and messages are written only by the server (/api/coach/chat, after checking her session
-- and her access). Members read their own; owners, admins and coaches read them to improve the coach.
-- Coaching notes (what the owners teach the coach) and the coach's own suggestions are staff only.
-- Idempotent: safe to run more than once.

create table if not exists public.coach_conversations (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null default 'New chat',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists coach_conversations_user on public.coach_conversations (user_id, updated_at desc);
alter table public.coach_conversations enable row level security;

create table if not exists public.coach_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.coach_conversations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null default '',
  page             text,
  tools            jsonb not null default '[]'::jsonb,
  model            text,
  input_tokens     int,
  output_tokens    int,
  cost_usd         numeric(10, 5),
  feedback         smallint check (feedback in (-1, 1)),
  feedback_note    text check (char_length(feedback_note) <= 500),
  feedback_at      timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists coach_messages_conversation on public.coach_messages (conversation_id, created_at);
create index if not exists coach_messages_user_day on public.coach_messages (user_id, created_at desc);
create index if not exists coach_messages_feedback on public.coach_messages (feedback, created_at desc) where feedback is not null;
alter table public.coach_messages enable row level security;

-- What the coach remembers about one member (her own words or what she told it). She can see and delete it.
create table if not exists public.coach_memories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  fact        text not null check (char_length(fact) between 1 and 300),
  created_at  timestamptz not null default now()
);
create index if not exists coach_memories_user on public.coach_memories (user_id, created_at);
alter table public.coach_memories enable row level security;

-- One row per member: when she agreed that her questions go to the AI service.
create table if not exists public.coach_consents (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  agreed_at   timestamptz not null default now()
);
alter table public.coach_consents enable row level security;

-- Coaching notes: what the owners teach the coach. Every active note is part of what it knows.
create table if not exists public.coach_knowledge (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 1 and 120),
  body        text not null check (char_length(body) between 1 and 4000),
  category    text not null default 'general',
  active      boolean not null default true,
  source      text not null default 'owner' check (source in ('owner', 'suggestion')),
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.coach_knowledge enable row level security;

-- What the coach proposes after reviewing feedback (the learning loop). Staff approve or dismiss.
create table if not exists public.coach_suggestions (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('knowledge', 'content_idea', 'insight')),
  title       text not null,
  body        text not null,
  reason      text not null default '',
  status      text not null default 'pending' check (status in ('pending', 'approved', 'dismissed')),
  decided_by  uuid references auth.users(id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists coach_suggestions_status on public.coach_suggestions (status, created_at desc);
alter table public.coach_suggestions enable row level security;

-- Members: read their own chats, memories and consent. All writes go through the server.
drop policy if exists "coach conversations: read own" on public.coach_conversations;
create policy "coach conversations: read own" on public.coach_conversations for select
  using (user_id = auth.uid());
drop policy if exists "coach messages: read own" on public.coach_messages;
create policy "coach messages: read own" on public.coach_messages for select
  using (user_id = auth.uid());
drop policy if exists "coach memories: read own" on public.coach_memories;
create policy "coach memories: read own" on public.coach_memories for select
  using (user_id = auth.uid());
drop policy if exists "coach consents: read own" on public.coach_consents;
create policy "coach consents: read own" on public.coach_consents for select
  using (user_id = auth.uid());

-- Staff (owner, admin, coach): read chats and memories to improve the coach and follow up.
drop policy if exists "coach conversations: staff read" on public.coach_conversations;
create policy "coach conversations: staff read" on public.coach_conversations for select
  using (public.has_staff_role(array['owner','admin','coach']));
drop policy if exists "coach messages: staff read" on public.coach_messages;
create policy "coach messages: staff read" on public.coach_messages for select
  using (public.has_staff_role(array['owner','admin','coach']));
drop policy if exists "coach memories: staff read" on public.coach_memories;
create policy "coach memories: staff read" on public.coach_memories for select
  using (public.has_staff_role(array['owner','admin','coach']));
drop policy if exists "coach knowledge: staff read" on public.coach_knowledge;
create policy "coach knowledge: staff read" on public.coach_knowledge for select
  using (public.has_staff_role(array['owner','admin','coach']));
drop policy if exists "coach suggestions: staff read" on public.coach_suggestions;
create policy "coach suggestions: staff read" on public.coach_suggestions for select
  using (public.has_staff_role(array['owner','admin','coach']));
