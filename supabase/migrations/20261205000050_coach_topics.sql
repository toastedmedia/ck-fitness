-- 0050 (owner request 2026-12-05): sort Ask Coach questions into topics for Admin -> Ask Coach.
-- Each member question gets a topic, a short theme that groups the same question asked in
-- different words, and two flags: a safety question (pain, pregnancy, medical) and an answer
-- where Coach was not sure. Filled in by the server after each answer. Safe to repeat.
alter table public.coach_messages add column if not exists topic text;
alter table public.coach_messages add column if not exists theme text check (theme is null or char_length(theme) <= 80);
alter table public.coach_messages add column if not exists safety boolean not null default false;
alter table public.coach_messages add column if not exists unsure boolean not null default false;
alter table public.coach_messages add column if not exists sorted_at timestamptz;
create index if not exists coach_messages_topic on public.coach_messages (topic, created_at desc) where role = 'user';
