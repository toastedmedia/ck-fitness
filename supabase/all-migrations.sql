-- CK Fitness: all database migrations in order, for pasting into the Supabase SQL editor.
-- Run ONCE on a new, empty project. To update an existing project, run only the NEW migration files.
-- Do not run seed.sql on production.

-- ===== 20261009000001_base.sql =====
-- Milestone 1A: base tables every later milestone depends on.
-- profiles, staff_roles, app_settings, admin_audit_log + helper functions + RLS.


create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------- staff_roles
create table public.staff_roles (
  user_id    uuid not null references auth.users(id) on delete cascade,
  role       text not null check (role in ('owner','admin','coach','content_manager','support')),
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);
alter table public.staff_roles enable row level security;

-- security definer so policies can check roles without recursing into RLS.
create or replace function public.has_staff_role(roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff_roles
    where user_id = auth.uid() and active and role = any(roles)
  );
$$;

-- A user may see only her own staff rows. Writes: service role only (no policy).
create policy "staff_roles: read own" on public.staff_roles
  for select using (user_id = auth.uid());

-- ------------------------------------------------------------------- profiles
create table public.profiles (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  first_name          text,
  last_name           text,
  birth_date          date,
  gender_preference   text,
  avatar_path         text,
  units               text not null default 'metric' check (units in ('metric','imperial')),
  onboarding_complete boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
alter table public.profiles enable row level security;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- Private by default: users see and edit only their own row.
create policy "profiles: read own"   on public.profiles for select using (user_id = auth.uid());
create policy "profiles: insert own" on public.profiles for insert with check (user_id = auth.uid());
create policy "profiles: update own" on public.profiles for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------- app_settings
-- Feature flags, support contact, legal URLs, displayed price. Nothing secret here.
create table public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

create policy "app_settings: anyone can read" on public.app_settings for select using (true);
create policy "app_settings: owner/admin write" on public.app_settings for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));

-- ------------------------------------------------------------- admin_audit_log
create table public.admin_audit_log (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid references auth.users(id) on delete set null,
  action     text not null,
  target     text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_audit_log enable row level security;

create policy "audit: owner/admin read" on public.admin_audit_log for select
  using (public.has_staff_role(array['owner','admin']));
create policy "audit: staff insert as self" on public.admin_audit_log for insert
  with check (actor_id = auth.uid()
    and public.has_staff_role(array['owner','admin','coach','content_manager']));
-- No update/delete policies: the audit log is append-only.

-- ===== 20261010000002_onboarding.sql =====
-- Milestone 1B: onboarding answers, notification preferences, auto-created profile on signup.

create table public.onboarding_profiles (
  user_id             uuid primary key references auth.users(id) on delete cascade,
  height_cm           numeric(5,1),
  starting_weight_kg  numeric(5,1),
  primary_goal        text,
  secondary_goals     jsonb not null default '[]'::jsonb,
  level               text check (level in ('beginner','intermediate','advanced')),
  training_location   text check (training_location in ('home','gym','both')),
  equipment           jsonb not null default '[]'::jsonb,
  preferred_days      smallint[] not null default '{}',   -- 0 = Monday ... 6 = Sunday; copied to accountability_plans in 1C
  reminder_time       time,
  weekly_commitment   smallint check (weekly_commitment between 1 and 7),
  nutrition_preference text,
  activity_range      text,
  sleep_range         text,
  schedule_constraints text,
  safety_flags        jsonb not null default '{}'::jsonb,  -- private: never shown to support staff
  starting_reason     text,
  health_ack_at       timestamptz,                          -- consent / acknowledgement timestamp
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
alter table public.onboarding_profiles enable row level security;
create trigger onboarding_profiles_updated_at before update on public.onboarding_profiles
  for each row execute function public.set_updated_at();

create policy "onboarding: read own"   on public.onboarding_profiles for select using (user_id = auth.uid());
create policy "onboarding: insert own" on public.onboarding_profiles for insert with check (user_id = auth.uid());
create policy "onboarding: update own" on public.onboarding_profiles for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.notification_preferences (
  user_id        uuid primary key references auth.users(id) on delete cascade,
  workout        boolean not null default true,
  water          boolean not null default false,
  weekly_checkin boolean not null default true,
  new_content    boolean not null default true,
  marketing      boolean not null default false,
  email          boolean not null default true,
  sms            boolean not null default false,
  push           boolean not null default false,
  quiet_hours    jsonb not null default '{"start":"21:00","end":"07:00"}'::jsonb,
  consent_updated_at timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
alter table public.notification_preferences enable row level security;
create trigger notification_preferences_updated_at before update on public.notification_preferences
  for each row execute function public.set_updated_at();

create policy "notif prefs: read own"   on public.notification_preferences for select using (user_id = auth.uid());
create policy "notif prefs: insert own" on public.notification_preferences for insert with check (user_id = auth.uid());
create policy "notif prefs: update own" on public.notification_preferences for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Every new account gets an empty profile and default preferences.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id) values (new.id) on conflict do nothing;
  insert into public.notification_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== 20261011000003_accountability.sql =====
-- Milestone 1C: accountability, tracking and progress tables. Every table is private to its owner.

alter table public.profiles
  add column if not exists last_active_at timestamptz,
  add column if not exists hide_bmi boolean not null default false,
  add column if not exists timezone text not null default 'America/Vancouver';

create table public.accountability_plans (
  user_id               uuid primary key references auth.users(id) on delete cascade,
  weekly_target_workouts smallint not null default 3 check (weekly_target_workouts between 1 and 7),
  preferred_days        smallint[] not null default '{}',
  reminder_time         time not null default '07:00',
  active                boolean not null default true,
  updated_at            timestamptz not null default now()
);

create table public.scheduled_actions (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  action_type      text not null check (action_type in ('workout','checkin','weigh_in','water','rest')),
  linked_lesson_id uuid,                     -- foreign key added in the programs migration
  scheduled_for    date not null,
  status           text not null default 'planned' check (status in ('planned','completed','rescheduled','skipped')),
  completed_at     timestamptz,
  note             text,
  created_at       timestamptz not null default now()
);
create index scheduled_actions_user_date on public.scheduled_actions (user_id, scheduled_for);
-- One planned/completed workout slot per day keeps lazy week-planning safe to repeat.
create unique index scheduled_actions_one_workout_per_day
  on public.scheduled_actions (user_id, scheduled_for)
  where action_type = 'workout' and status in ('planned','completed');

create table public.habit_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  log_date   date not null,
  habit_type text not null check (habit_type in ('water_ml','steps')),
  value      numeric not null check (value >= 0 and value <= 100000),
  created_at timestamptz not null default now()
);
create index habit_logs_user_date on public.habit_logs (user_id, log_date);
-- Steps are one running number per day (entered by hand until the iPhone app); water adds up.
create unique index habit_logs_one_steps_per_day on public.habit_logs (user_id, log_date) where habit_type = 'steps';

create table public.weigh_ins (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  log_date   date not null,
  weight_kg  numeric(5,1) not null check (weight_kg between 35 and 300),
  note       text,
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create table public.body_measurements (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  log_date   date not null,
  waist_cm   numeric(5,1), hips_cm numeric(5,1), bust_cm numeric(5,1), thigh_cm numeric(5,1), arm_cm numeric(5,1),
  extras     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, log_date)
);

create table public.weekly_checkins (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  week_start        date not null,
  planned_workouts  smallint not null default 0,
  completed_workouts smallint not null default 0,
  energy            smallint check (energy between 1 and 5),
  sleep             smallint check (sleep between 1 and 5),
  soreness          smallint check (soreness between 1 and 5),
  confidence        smallint check (confidence between 1 and 5),
  obstacle          text,
  note              text,
  next_week_target  smallint check (next_week_target between 1 and 7),
  created_at        timestamptz not null default now(),
  unique (user_id, week_start)
);

create table public.milestones (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  milestone_type text not null,
  achieved_at    timestamptz not null default now(),
  metadata       jsonb not null default '{}'::jsonb,
  seen           boolean not null default false,
  unique (user_id, milestone_type)
);

-- Current inactivity state per member. Written by the server (cron), readable by the member.
create table public.risk_states (
  user_id          uuid primary key references auth.users(id) on delete cascade,
  state            text not null default 'active' check (state in ('active','at_risk_3d','at_risk_7d','at_risk_14d')),
  detected_at      timestamptz,
  last_activity_at timestamptz,
  resolved_at      timestamptz
);

-- Row-level security: members read and write only their own rows.
do $$
declare t text;
begin
  foreach t in array array['accountability_plans','scheduled_actions','habit_logs','weigh_ins','body_measurements','weekly_checkins','milestones']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select using (user_id = auth.uid())', t || ': read own', t);
    execute format('create policy %I on public.%I for insert with check (user_id = auth.uid())', t || ': insert own', t);
    execute format('create policy %I on public.%I for update using (user_id = auth.uid()) with check (user_id = auth.uid())', t || ': update own', t);
    execute format('create policy %I on public.%I for delete using (user_id = auth.uid())', t || ': delete own', t);
  end loop;
end $$;

alter table public.risk_states enable row level security;
create policy "risk_states: read own" on public.risk_states for select using (user_id = auth.uid());
-- No write policies: only the server (service role) updates risk states.

-- ===== 20261012000004_programs_membership.sql =====
-- Milestone 1D/1E foundation: memberships (entitlements), programs, lessons, progress, and
-- database-level access rules. The server also checks access; this is the second lock.

-- ------------------------------------------------------------------ memberships
-- Written only by the server (payment webhook or manual staff assignment). Members can read their own.
create table public.memberships (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid not null unique references auth.users(id) on delete cascade,
  provider                 text not null default 'stripe' check (provider in ('stripe','apple','manual')),
  provider_customer_id     text,
  provider_subscription_id text,
  entitlement              text not null default 'ck_member' check (entitlement in ('ck_member','ck_premium')),
  status                   text not null default 'active',
  started_at               timestamptz,
  period_end               timestamptz,
  cancel_at_period_end     boolean not null default false,
  source                   text not null default 'web' check (source in ('web','apple','manual')),
  updated_at               timestamptz not null default now()
);
alter table public.memberships enable row level security;
create trigger memberships_updated_at before update on public.memberships
  for each row execute function public.set_updated_at();
create policy "memberships: read own" on public.memberships for select using (user_id = auth.uid());

-- Mirrors packages/core resolveMembership(); a test keeps the two in agreement.
create or replace function public.current_entitlement() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when m.status in ('active','trialing') and (m.period_end is null or m.period_end > now()) then m.entitlement
      when m.status = 'canceled' and m.period_end > now() then m.entitlement
      when m.status in ('past_due','unpaid') and m.period_end is not null
           and m.period_end + interval '7 days' >= now() then m.entitlement
      else 'free' end
    from public.memberships m where m.user_id = auth.uid()
  ), 'free');
$$;

create or replace function public.access_allowed(level text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when public.has_staff_role(array['owner','admin','coach','content_manager']) then true
    when level = 'free' then true
    when level in ('member','premium_preview') then public.current_entitlement() in ('ck_member','ck_premium')
    when level = 'coach_only' then public.current_entitlement() = 'ck_premium'
    else false end;
$$;

-- ----------------------------------------------------------------------- content
create table public.content_tags (
  id        uuid primary key default gen_random_uuid(),
  tag_group text not null,
  slug      text not null,
  label     text not null,
  sort_order int not null default 0,
  unique (tag_group, slug)
);

create table public.programs (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique,
  title             text not null,
  short_description text not null default '',
  long_description  text not null default '',
  cover_path        text,
  access_level      text not null default 'member' check (access_level in ('free','member','premium_preview','coach_only','hidden')),
  level             text check (level in ('beginner','intermediate','advanced')),
  duration_label    text,
  published         boolean not null default false,
  published_at      timestamptz,
  published_by      uuid references auth.users(id) on delete set null,
  featured          boolean not null default false,
  sort_order        int not null default 0,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger programs_updated_at before update on public.programs
  for each row execute function public.set_updated_at();

create table public.program_tag_map (
  program_id uuid not null references public.programs(id) on delete cascade,
  tag_id     uuid not null references public.content_tags(id) on delete cascade,
  primary key (program_id, tag_id)
);

create table public.program_sections (
  id          uuid primary key default gen_random_uuid(),
  program_id  uuid not null references public.programs(id) on delete cascade,
  title       text not null,
  section_type text not null default 'week' check (section_type in ('phase','week','module')),
  order_index int not null default 0,
  published   boolean not null default true
);
create index program_sections_program on public.program_sections (program_id, order_index);

create table public.lessons (
  id               uuid primary key default gen_random_uuid(),
  section_id       uuid not null references public.program_sections(id) on delete cascade,
  title            text not null,
  content_type     text not null default 'workout' check (content_type in ('workout','lesson','guide','replay','challenge')),
  summary          text not null default '',
  instructions     text not null default '',
  equipment        text not null default '',
  safety_notes     text not null default '',
  duration_minutes int,
  stream_uid       text,           -- Cloudflare Stream video ID only; never a playback URL
  resource_path    text,           -- private storage path of an optional PDF
  access_override  text check (access_override in ('free','member','premium_preview','coach_only','hidden')),
  order_index      int not null default 0,
  published        boolean not null default true
);
create index lessons_section on public.lessons (section_id, order_index);

alter table public.scheduled_actions
  add constraint scheduled_actions_lesson_fk foreign key (linked_lesson_id) references public.lessons(id) on delete set null;

create table public.program_enrollments (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  program_id        uuid not null references public.programs(id) on delete cascade,
  started_at        timestamptz not null default now(),
  status            text not null default 'active' check (status in ('active','completed','paused')),
  current_lesson_id uuid references public.lessons(id) on delete set null,
  completed_at      timestamptz,
  unique (user_id, program_id)
);

create table public.lesson_progress (
  user_id            uuid not null references auth.users(id) on delete cascade,
  lesson_id          uuid not null references public.lessons(id) on delete cascade,
  started_at         timestamptz not null default now(),
  playback_seconds   int not null default 0,
  completed_at       timestamptz,
  completion_source  text check (completion_source in ('manual','playback')),
  primary key (user_id, lesson_id)
);

-- ------------------------------------------------------------------- row security
alter table public.content_tags enable row level security;
alter table public.programs enable row level security;
alter table public.program_tag_map enable row level security;
alter table public.program_sections enable row level security;
alter table public.lessons enable row level security;
alter table public.program_enrollments enable row level security;
alter table public.lesson_progress enable row level security;

create policy "tags: anyone reads" on public.content_tags for select using (true);
create policy "tags: editors write" on public.content_tags for all
  using (public.has_staff_role(array['owner','admin','content_manager']))
  with check (public.has_staff_role(array['owner','admin','content_manager']));

-- Programs: published and not hidden are listed for everyone (so locked cards can show a lock).
create policy "programs: read published" on public.programs for select
  using ((published and access_level <> 'hidden') or public.has_staff_role(array['owner','admin','coach','content_manager']));
create policy "programs: editors write" on public.programs for all
  using (public.has_staff_role(array['owner','admin','content_manager']))
  with check (public.has_staff_role(array['owner','admin','content_manager']));

create policy "tag map: read" on public.program_tag_map for select using (true);
create policy "tag map: editors write" on public.program_tag_map for all
  using (public.has_staff_role(array['owner','admin','content_manager']))
  with check (public.has_staff_role(array['owner','admin','content_manager']));

create policy "sections: read published" on public.program_sections for select
  using ((published and exists (select 1 from public.programs p where p.id = program_id and p.published and p.access_level <> 'hidden'))
         or public.has_staff_role(array['owner','admin','coach','content_manager']));
create policy "sections: editors write" on public.program_sections for all
  using (public.has_staff_role(array['owner','admin','content_manager']))
  with check (public.has_staff_role(array['owner','admin','content_manager']));

-- Full lesson content (instructions, video ID, resource) is only readable when access is allowed.
create policy "lessons: read when allowed" on public.lessons for select
  using (
    public.has_staff_role(array['owner','admin','coach','content_manager'])
    or (published and exists (
      select 1 from public.program_sections s join public.programs p on p.id = s.program_id
      where s.id = section_id and s.published and p.published
        and public.access_allowed(coalesce(lessons.access_override, p.access_level))))
  );
create policy "lessons: editors write" on public.lessons for all
  using (public.has_staff_role(array['owner','admin','content_manager']))
  with check (public.has_staff_role(array['owner','admin','content_manager']));

-- Safe outline for building program pages with locks: titles and durations only, no video or text.
create view public.lesson_outline as
  select l.id, l.section_id, l.title, l.content_type, l.duration_minutes, l.order_index,
         coalesce(l.access_override, p.access_level) as effective_access
  from public.lessons l
  join public.program_sections s on s.id = l.section_id
  join public.programs p on p.id = s.program_id
  where l.published and s.published and p.published and p.access_level <> 'hidden';
grant select on public.lesson_outline to authenticated, anon;

-- Enrolling and recording progress both require current access to that content.
create policy "enrollments: read own" on public.program_enrollments for select using (user_id = auth.uid());
create policy "enrollments: insert own when allowed" on public.program_enrollments for insert
  with check (user_id = auth.uid() and exists (select 1 from public.programs p where p.id = program_id and public.access_allowed(p.access_level)));
create policy "enrollments: update own" on public.program_enrollments for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "enrollments: delete own" on public.program_enrollments for delete using (user_id = auth.uid());

create policy "progress: read own" on public.lesson_progress for select using (user_id = auth.uid());
create policy "progress: insert own when allowed" on public.lesson_progress for insert
  with check (user_id = auth.uid() and exists (select 1 from public.lessons l where l.id = lesson_id));
create policy "progress: update own" on public.lesson_progress for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "progress: delete own" on public.lesson_progress for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------- reference tags
insert into public.content_tags (tag_group, slug, label, sort_order) values
  ('category','start_here','Start Here',1), ('category','fat_loss','Fat Loss & Transformation',2),
  ('category','strength','Strength & Sculpt',3), ('category','core_pelvic','Core & Pelvic Floor',4),
  ('category','mobility','Mobility & Corrective',5), ('category','home_training','Home Training',6),
  ('category','gym_training','Gym Training',7), ('category','live_follow_along','Live / Follow-Along',8),
  ('category','performance','Performance & Conditioning',9), ('category','specialty','Specialty',10),
  ('goal','fat_loss','Fat loss',1), ('goal','strength','Strength',2), ('goal','core_pelvic','Core & pelvic',3),
  ('goal','mobility','Mobility',4), ('goal','performance','Performance',5), ('goal','postpartum','Postpartum',6),
  ('goal','general_fitness','General fitness',7),
  ('delivery','home','Home',1), ('delivery','gym','Gym',2), ('delivery','outdoor','Outdoor',3),
  ('delivery','follow_along','Follow-along',4), ('delivery','live_replay','Live replay',5),
  ('equipment','none','No equipment',1), ('equipment','mat','Mat',2), ('equipment','bands','Bands',3),
  ('equipment','dumbbells','Dumbbells',4), ('equipment','kettlebell','Kettlebell',5), ('equipment','full_gym','Full gym',6),
  ('duration','5_day','5 days',1), ('duration','4_week','4 weeks',2), ('duration','8_week','8 weeks',3),
  ('duration','12_week','12 weeks',4), ('duration','ongoing','Ongoing',5)
on conflict do nothing;

-- ===== 20261012000005_storage.sql =====
-- Storage buckets and rules. Skipped automatically where Supabase Storage does not exist (local tests).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping bucket setup';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('program-thumbnails', 'program-thumbnails', true,  2097152,  array['image/jpeg','image/png','image/webp']),
    ('program-resources',  'program-resources',  false, 20971520, array['application/pdf','image/jpeg','image/png','image/webp']),
    ('avatars',            'avatars',            true,  1048576,  array['image/jpeg','image/png','image/webp'])
  on conflict (id) do nothing;

  -- Thumbnails: anyone reads; content editors write.
  execute $p$create policy "thumbnails: editors write" on storage.objects for all
    using (bucket_id = 'program-thumbnails' and public.has_staff_role(array['owner','admin','content_manager']))
    with check (bucket_id = 'program-thumbnails' and public.has_staff_role(array['owner','admin','content_manager']))$p$;

  -- Resources are private: editors write; members download only through server-signed links.
  execute $p$create policy "resources: editors write" on storage.objects for all
    using (bucket_id = 'program-resources' and public.has_staff_role(array['owner','admin','content_manager']))
    with check (bucket_id = 'program-resources' and public.has_staff_role(array['owner','admin','content_manager']))$p$;

  -- Avatars: each member manages files in a folder named after her user id.
  execute $p$create policy "avatars: own folder" on storage.objects for all
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
end $$;

-- ===== 20261013000006_operations.sql =====
-- Milestones 1E/1F: notifications, CRM sync queue, support requests, analytics events.

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null,                  -- workout, checkin, restart, milestone, content, billing, support, announcement
  title      text not null,
  body       text not null default '',
  link       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_created on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy "notifications: read own" on public.notifications for select using (user_id = auth.uid());
-- She may mark her own as read. Creating notifications is server-only (service role).
create policy "notifications: update own" on public.notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Events waiting to be sent to Toasted Media CRM. Server-only: no member or staff policies.
create table public.crm_sync_events (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid references auth.users(id) on delete cascade,
  event_type      text not null,
  payload         jsonb not null default '{}'::jsonb,   -- never health data, weights or measurements
  status          text not null default 'pending' check (status in ('pending','sent','failed')),
  attempts        int not null default 0,
  last_error      text,
  next_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index crm_sync_events_due on public.crm_sync_events (status, next_attempt_at);
alter table public.crm_sync_events enable row level security;

create table public.support_requests (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  category     text not null default 'help' check (category in ('help','coaching','billing','other')),
  message      text not null check (char_length(message) between 1 and 2000),
  program_slug text,
  status       text not null default 'open' check (status in ('open','in_progress','resolved')),
  assigned_to  uuid references auth.users(id) on delete set null,
  crm_sync_id  text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.support_requests enable row level security;
create trigger support_requests_updated_at before update on public.support_requests
  for each row execute function public.set_updated_at();
create policy "support: read own" on public.support_requests for select using (user_id = auth.uid());
create policy "support: create own" on public.support_requests for insert with check (user_id = auth.uid() and status = 'open');
create policy "support: staff read" on public.support_requests for select
  using (public.has_staff_role(array['owner','admin','support','coach']));
create policy "support: staff update" on public.support_requests for update
  using (public.has_staff_role(array['owner','admin','support','coach']))
  with check (public.has_staff_role(array['owner','admin','support','coach']));

-- Important product events only (not every database write). Server-only.
create table public.analytics_events (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete set null,
  event_name text not null,
  properties jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index analytics_events_name_created on public.analytics_events (event_name, created_at desc);
alter table public.analytics_events enable row level security;

-- ===== 20261014000007_admin_support.sql =====
-- Milestone 1F: admin search support, notification de-duplication, support replies.

-- Email copy on the profile so staff can search members without reading the auth schema.
alter table public.profiles add column if not exists email text;
create index if not exists profiles_email_idx on public.profiles (lower(email));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email) values (new.id, new.email) on conflict (user_id) do update set email = excluded.email;
  insert into public.notification_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

create or replace function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where user_id = new.id;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function public.sync_profile_email();

update public.profiles p set email = u.email from auth.users u where u.id = p.user_id and p.email is null;

-- One in-app reminder per member per key (for example "workout:2026-10-14").
alter table public.notifications add column if not exists dedupe_key text;
create unique index if not exists notifications_dedupe on public.notifications (user_id, dedupe_key);

alter table public.support_requests
  add column if not exists staff_reply text,
  add column if not exists replied_at timestamptz,
  add column if not exists replied_by uuid references auth.users(id) on delete set null;

-- Let the admin portal join these tables to member names (PostgREST embeds follow foreign keys).
alter table public.support_requests  add constraint support_requests_profile_fk  foreign key (user_id) references public.profiles(user_id) on delete cascade;
alter table public.crm_sync_events   add constraint crm_sync_events_profile_fk   foreign key (user_id) references public.profiles(user_id) on delete cascade;
alter table public.risk_states       add constraint risk_states_profile_fk       foreign key (user_id) references public.profiles(user_id) on delete cascade;
alter table public.memberships       add constraint memberships_profile_fk       foreign key (user_id) references public.profiles(user_id) on delete cascade;

-- ===== 20261015000008_daily_checkin.sql =====
-- Home refinement: a structured daily check-in (replaces the single mood word) and the reason
-- a member gives when she misses a workout. Both are private to the member.

create table public.daily_checkins (
  user_id       uuid not null references auth.users(id) on delete cascade,
  check_date    date not null,
  energy        text not null check (energy   in ('low','okay','good','great')),
  soreness      text not null check (soreness in ('none','mild','high')),
  sleep         text not null check (sleep    in ('poor','fair','good','great')),
  mood          text not null check (mood     in ('low','okay','good','great')),
  optional_note text check (char_length(optional_note) <= 300),
  created_at    timestamptz not null default now(),
  primary key (user_id, check_date)
);
alter table public.daily_checkins enable row level security;
create policy "daily_checkins: read own"   on public.daily_checkins for select using (user_id = auth.uid());
create policy "daily_checkins: insert own" on public.daily_checkins for insert with check (user_id = auth.uid());
create policy "daily_checkins: update own" on public.daily_checkins for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "daily_checkins: delete own" on public.daily_checkins for delete using (user_id = auth.uid());

-- Why a workout was missed ("What's getting in the way?"). Saved for later accountability tools.
alter table public.scheduled_actions
  add column if not exists barrier text
  check (barrier in ('no_time','low_motivation','sore','dont_understand','nutrition','other'));

-- ===== 20261016000009_progress_photos.sql =====
-- Progress photos (feature flag progressPhotos, off by default). Highly private: only the member can
-- see, add or delete her photos. Staff have NO access policy. Files live in a private bucket.

alter table public.profiles add column if not exists photo_consent_at timestamptz;

create table public.progress_photos (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  taken_on     date not null,
  week_start   date not null,
  pose         text not null check (pose in ('front','side','back','arms_raised')),
  storage_path text not null,
  created_at   timestamptz not null default now(),
  unique (user_id, week_start, pose)
);
alter table public.progress_photos enable row level security;
create policy "photos: read own"   on public.progress_photos for select using (user_id = auth.uid());
create policy "photos: insert own" on public.progress_photos for insert
  with check (user_id = auth.uid() and storage_path like auth.uid()::text || '/%');
create policy "photos: update own" on public.progress_photos for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "photos: delete own" on public.progress_photos for delete using (user_id = auth.uid());

-- Private bucket. Each member can only touch files inside a folder named after her user id.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping bucket setup';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('progress-photos', 'progress-photos', false, 3145728, array['image/jpeg','image/webp'])
  on conflict (id) do nothing;
  execute $p$create policy "progress photos: own folder" on storage.objects for all
    using (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'progress-photos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
end $$;

-- ===== 20261017000010_terms_acceptance.sql =====
-- Record when each member accepted the Terms and Privacy Policy, and which version.
alter table public.profiles
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text;

-- The sign-up form passes these in the account's metadata; copy them onto the profile.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, terms_accepted_at, terms_version)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'terms_accepted_at', '')::timestamptz,
    nullif(new.raw_user_meta_data ->> 'terms_version', '')
  )
  on conflict (user_id) do update set email = excluded.email;
  insert into public.notification_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ===== 20261018000011_client_records.sql =====
-- Client records for coaching staff.
-- Members choose to share their records (questionnaire, check-ins, weight, measurements) with their
-- CK coach; photos need a separate, explicit choice. Staff can read ONLY when a member has agreed, and
-- the database enforces it (not just the app). She can withdraw at any time and access stops at once.

alter table public.profiles
  add column if not exists phone text,
  add column if not exists coach_access_at timestamptz,        -- agreed to share records with her coach
  add column if not exists photo_coach_access_at timestamptz;  -- agreed to share progress photos with her coach

create or replace function public.staff_can_view_client(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_staff_role(array['owner','admin','coach'])
     and exists (select 1 from public.profiles p where p.user_id = uid and p.coach_access_at is not null);
$$;

create or replace function public.staff_can_view_photos(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_staff_role(array['owner','admin','coach'])
     and exists (select 1 from public.profiles p
                 where p.user_id = uid and p.coach_access_at is not null and p.photo_coach_access_at is not null);
$$;

-- Read-only staff access to shared records. Members keep their own policies; staff cannot write any of this.
create policy "onboarding: staff read shared"      on public.onboarding_profiles for select using (public.staff_can_view_client(user_id));
create policy "daily_checkins: staff read shared"  on public.daily_checkins      for select using (public.staff_can_view_client(user_id));
create policy "weekly_checkins: staff read shared" on public.weekly_checkins     for select using (public.staff_can_view_client(user_id));
create policy "weigh_ins: staff read shared"       on public.weigh_ins           for select using (public.staff_can_view_client(user_id));
create policy "measurements: staff read shared"    on public.body_measurements   for select using (public.staff_can_view_client(user_id));
create policy "habit_logs: staff read shared"      on public.habit_logs          for select using (public.staff_can_view_client(user_id));
create policy "scheduled_actions: staff read shared" on public.scheduled_actions for select using (public.staff_can_view_client(user_id));
create policy "photos: staff read shared"          on public.progress_photos     for select using (public.staff_can_view_photos(user_id));

-- Private staff-only notes about a client. Members never see these.
create table public.client_notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  author_id  uuid references auth.users(id) on delete set null,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index client_notes_user on public.client_notes (user_id, created_at desc);
alter table public.client_notes enable row level security;
create policy "notes: staff read" on public.client_notes for select
  using (public.has_staff_role(array['owner','admin','coach','support']));
create policy "notes: staff add as self" on public.client_notes for insert
  with check (author_id = auth.uid() and public.has_staff_role(array['owner','admin','coach','support']));
create policy "notes: author or owner delete" on public.client_notes for delete
  using (author_id = auth.uid() or public.has_staff_role(array['owner']));

-- Staff can open shared photo files (signed links) only where both choices are on.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping staff photo policy';
    return;
  end if;
  execute $p$create policy "progress photos: staff read shared" on storage.objects for select
    using (bucket_id = 'progress-photos' and public.staff_can_view_photos(((storage.foldername(name))[1])::uuid))$p$;
end $$;

-- ===== 20261019000012_sharing_decision.sql =====
-- Remember that a member has made her sharing choice (yes OR no), so we ask existing members once
-- and never nag someone who chose no.
alter table public.profiles add column if not exists sharing_decided_at timestamptz;
update public.profiles set sharing_decided_at = coach_access_at where coach_access_at is not null and sharing_decided_at is null;

-- ===== 20261020000013_client_activity.sql =====
-- Full visibility for coaching staff (only for members who share), safe to run more than once.
-- 1) Video watching detail  2) staff read access to progress, enrollments, milestones, plans
-- 3) a change log of everything a member edits on her account  4) sharing on for existing pre-launch accounts

-- 1) How much of each video she actually watched
alter table public.lesson_progress
  add column if not exists furthest_seconds int not null default 0,   -- furthest point reached
  add column if not exists watch_seconds    int not null default 0,   -- total time spent watching
  add column if not exists last_watched_at  timestamptz,
  add column if not exists play_count       int not null default 0;

-- 2) Read-only staff access, only where the member shares (same rule as her other records)
drop policy if exists "lesson_progress: staff read shared" on public.lesson_progress;
create policy "lesson_progress: staff read shared" on public.lesson_progress for select using (public.staff_can_view_client(user_id));
drop policy if exists "enrollments: staff read shared" on public.program_enrollments;
create policy "enrollments: staff read shared" on public.program_enrollments for select using (public.staff_can_view_client(user_id));
drop policy if exists "milestones: staff read shared" on public.milestones;
create policy "milestones: staff read shared" on public.milestones for select using (public.staff_can_view_client(user_id));
drop policy if exists "plans: staff read shared" on public.accountability_plans;
create policy "plans: staff read shared" on public.accountability_plans for select using (public.staff_can_view_client(user_id));
drop policy if exists "notification prefs: staff read shared" on public.notification_preferences;
create policy "notification prefs: staff read shared" on public.notification_preferences for select using (public.staff_can_view_client(user_id));

-- 3) Change log: what she changed on her own account, and when
create table if not exists public.client_changes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  source     text not null,                       -- profiles, onboarding_profiles, accountability_plans, notification_preferences
  details    jsonb not null default '{}'::jsonb,  -- { field: { from, to } }
  created_at timestamptz not null default now()
);
create index if not exists client_changes_user on public.client_changes (user_id, created_at desc);
alter table public.client_changes enable row level security;
drop policy if exists "client_changes: staff read shared" on public.client_changes;
create policy "client_changes: staff read shared" on public.client_changes for select using (public.staff_can_view_client(user_id));
-- Members and staff cannot write it; only the triggers below do.

create or replace function public.log_client_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
  k text;
  diff jsonb := '{}'::jsonb;
begin
  for k in select jsonb_object_keys(n) loop
    if k in ('updated_at', 'last_active_at', 'created_at', 'consent_updated_at') then continue; end if;
    if (n -> k) is distinct from (o -> k) then
      diff := diff || jsonb_build_object(k, jsonb_build_object('from', o -> k, 'to', n -> k));
    end if;
  end loop;
  if diff <> '{}'::jsonb then
    insert into public.client_changes (user_id, source, details) values (new.user_id, tg_table_name, diff);
  end if;
  return new;
end $$;

drop trigger if exists log_changes on public.profiles;
create trigger log_changes after update on public.profiles for each row execute function public.log_client_change();
drop trigger if exists log_changes on public.onboarding_profiles;
create trigger log_changes after update on public.onboarding_profiles for each row execute function public.log_client_change();
drop trigger if exists log_changes on public.accountability_plans;
create trigger log_changes after update on public.accountability_plans for each row execute function public.log_client_change();
drop trigger if exists log_changes on public.notification_preferences;
create trigger log_changes after update on public.notification_preferences for each row execute function public.log_client_change();

-- 4) Pre-launch only: accounts that finished onboarding before the sharing agreement existed are internal
--    test accounts, so turn sharing on for them. (On a brand-new production database this matches no rows.)
update public.profiles
   set coach_access_at = coalesce(coach_access_at, now()),
       photo_coach_access_at = coalesce(photo_coach_access_at, now()),
       sharing_decided_at = coalesce(sharing_decided_at, now())
 where onboarding_complete and coach_access_at is null and sharing_decided_at is null;

-- ===== 20261021000014_community.sql =====
-- CK Community: posts, comments, likes, reports, blocks, and the moderation rules. Safe to run more than once.
-- Safety built in: guidelines must be accepted, members can report and block, three reports hide a post
-- until staff review it, staff can mute or ban, and posting is rate limited. Author names are set by the
-- database from her profile, so nobody can post under someone else's name.

alter table public.profiles
  add column if not exists community_accepted_at timestamptz,
  add column if not exists community_muted_until timestamptz,
  add column if not exists community_banned boolean not null default false;

create table if not exists public.community_posts (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  author_name   text not null default '',
  category      text not null default 'win' check (category in ('win','question','tip','motivation','announcement')),
  body          text not null check (char_length(body) between 1 and 1000),
  status        text not null default 'visible' check (status in ('visible','hidden','removed')),
  pinned        boolean not null default false,
  like_count    int not null default 0,
  comment_count int not null default 0,
  report_count  int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists community_posts_feed on public.community_posts (pinned desc, created_at desc);

create table if not exists public.community_comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.community_posts(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  body        text not null check (char_length(body) between 1 and 500),
  status      text not null default 'visible' check (status in ('visible','hidden','removed')),
  report_count int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists community_comments_post on public.community_comments (post_id, created_at);

create table if not exists public.community_likes (
  post_id    uuid not null references public.community_posts(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table if not exists public.community_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  post_id     uuid references public.community_posts(id) on delete cascade,
  comment_id  uuid references public.community_comments(id) on delete cascade,
  reason      text not null check (reason in ('harassment','medical_advice','spam','inappropriate','privacy','other')),
  note        text check (char_length(note) <= 500),
  status      text not null default 'open' check (status in ('open','resolved')),
  resolved_by uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (post_id is not null or comment_id is not null)
);
create unique index if not exists community_reports_once_post    on public.community_reports (reporter_id, post_id)    where post_id is not null;
create unique index if not exists community_reports_once_comment on public.community_reports (reporter_id, comment_id) where comment_id is not null;

create table if not exists public.community_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ------------------------------------------------------------------ helper rules
create or replace function public.is_moderator() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_staff_role(array['owner','admin','support','coach']);
$$;

-- Who may read the community: finished onboarding, not banned, and in the allowed audience.
create or replace function public.community_can_read() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_moderator() or exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid() and p.onboarding_complete and not p.community_banned
      and (coalesce((select trim(both '"' from value::text) from public.app_settings where key = 'community_audience'), 'all') = 'all'
           or public.current_entitlement() in ('ck_member','ck_premium'))
  );
$$;

-- Who may post or comment: she can read, accepted the guidelines, and is not muted.
create or replace function public.community_can_post() returns boolean
language sql stable security definer set search_path = public as $$
  select public.community_can_read() and (
    public.is_moderator() or exists (
      select 1 from public.profiles p
      where p.user_id = auth.uid() and p.community_accepted_at is not null
        and (p.community_muted_until is null or p.community_muted_until < now())
    )
  );
$$;

create or replace function public.community_blocked_between(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.community_blocks b
    where (b.blocker_id = auth.uid() and b.blocked_id = other)
       or (b.blocker_id = other and b.blocked_id = auth.uid())
  );
$$;

-- ----------------------------------------------------------------------- triggers
create or replace function public.community_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text; day_start timestamptz := now() - interval '24 hours'; n int; as_team boolean := false;
begin
  if tg_table_name = 'community_posts' then
    as_team := new.category = 'announcement' and public.has_staff_role(array['owner','admin','support','coach']);
    select count(*) into n from public.community_posts where user_id = new.user_id and created_at > day_start;
    if n >= 10 then raise exception 'You have reached today''s posting limit' using errcode = 'P0001'; end if;
  else
    select count(*) into n from public.community_comments where user_id = new.user_id and created_at > day_start;
    if n >= 40 then raise exception 'You have reached today''s comment limit' using errcode = 'P0001'; end if;
  end if;
  if as_team then
    new.author_name := 'CK Team';
  else
    select trim(coalesce(first_name,'') || ' ' || coalesce(left(last_name,1) || '.', '')) into nm from public.profiles where user_id = new.user_id;
    new.author_name := coalesce(nullif(nm, ''), 'Member');
  end if;
  return new;
end $$;
drop trigger if exists community_posts_stamp on public.community_posts;
create trigger community_posts_stamp before insert on public.community_posts for each row execute function public.community_stamp();
drop trigger if exists community_comments_stamp on public.community_comments;
create trigger community_comments_stamp before insert on public.community_comments for each row execute function public.community_stamp();

create or replace function public.community_counts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'community_likes' then
    update public.community_posts set like_count = (select count(*) from public.community_likes where post_id = coalesce(new.post_id, old.post_id)) where id = coalesce(new.post_id, old.post_id);
  elsif tg_table_name = 'community_comments' then
    update public.community_posts set comment_count = (select count(*) from public.community_comments where post_id = coalesce(new.post_id, old.post_id) and status = 'visible') where id = coalesce(new.post_id, old.post_id);
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists community_likes_count on public.community_likes;
create trigger community_likes_count after insert or delete on public.community_likes for each row execute function public.community_counts();
drop trigger if exists community_comments_count on public.community_comments;
create trigger community_comments_count after insert or delete or update of status on public.community_comments for each row execute function public.community_counts();

-- Three different members reporting something hides it until staff review it.
create or replace function public.community_report_hide() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if new.post_id is not null then
    select count(*) into n from public.community_reports where post_id = new.post_id and status = 'open';
    update public.community_posts set report_count = n, status = case when n >= 3 and status = 'visible' then 'hidden' else status end where id = new.post_id;
  else
    select count(*) into n from public.community_reports where comment_id = new.comment_id and status = 'open';
    update public.community_comments set report_count = n, status = case when n >= 3 and status = 'visible' then 'hidden' else status end where id = new.comment_id;
  end if;
  return new;
end $$;
drop trigger if exists community_reports_hide on public.community_reports;
create trigger community_reports_hide after insert on public.community_reports for each row execute function public.community_report_hide();

-- ---------------------------------------------------------------------------- RLS
alter table public.community_posts    enable row level security;
alter table public.community_comments enable row level security;
alter table public.community_likes    enable row level security;
alter table public.community_reports  enable row level security;
alter table public.community_blocks   enable row level security;

drop policy if exists "posts: read" on public.community_posts;
create policy "posts: read" on public.community_posts for select using (
  public.is_moderator() or user_id = auth.uid()
  or (status = 'visible' and public.community_can_read() and not public.community_blocked_between(user_id)));
drop policy if exists "posts: create" on public.community_posts;
create policy "posts: create" on public.community_posts for insert with check (
  user_id = auth.uid() and public.community_can_post() and status = 'visible' and not pinned
  and (category <> 'announcement' or public.is_moderator()));
drop policy if exists "posts: moderators update" on public.community_posts;
create policy "posts: moderators update" on public.community_posts for update using (public.is_moderator()) with check (public.is_moderator());
drop policy if exists "posts: delete own or moderator" on public.community_posts;
create policy "posts: delete own or moderator" on public.community_posts for delete using (user_id = auth.uid() or public.is_moderator());

drop policy if exists "comments: read" on public.community_comments;
create policy "comments: read" on public.community_comments for select using (
  public.is_moderator() or user_id = auth.uid()
  or (status = 'visible' and public.community_can_read() and not public.community_blocked_between(user_id)
      and exists (select 1 from public.community_posts p where p.id = post_id)));
drop policy if exists "comments: create" on public.community_comments;
create policy "comments: create" on public.community_comments for insert with check (
  user_id = auth.uid() and public.community_can_post() and status = 'visible'
  and exists (select 1 from public.community_posts p where p.id = post_id and p.status = 'visible'));
drop policy if exists "comments: moderators update" on public.community_comments;
create policy "comments: moderators update" on public.community_comments for update using (public.is_moderator()) with check (public.is_moderator());
drop policy if exists "comments: delete own or moderator" on public.community_comments;
create policy "comments: delete own or moderator" on public.community_comments for delete using (user_id = auth.uid() or public.is_moderator());

drop policy if exists "likes: read own" on public.community_likes;
create policy "likes: read own" on public.community_likes for select using (user_id = auth.uid());
drop policy if exists "likes: add" on public.community_likes;
create policy "likes: add" on public.community_likes for insert with check (
  user_id = auth.uid() and public.community_can_post() and exists (select 1 from public.community_posts p where p.id = post_id));
drop policy if exists "likes: remove own" on public.community_likes;
create policy "likes: remove own" on public.community_likes for delete using (user_id = auth.uid());

drop policy if exists "reports: create" on public.community_reports;
create policy "reports: create" on public.community_reports for insert with check (reporter_id = auth.uid() and public.community_can_read());
drop policy if exists "reports: read own or moderator" on public.community_reports;
create policy "reports: read own or moderator" on public.community_reports for select using (reporter_id = auth.uid() or public.is_moderator());
drop policy if exists "reports: moderators update" on public.community_reports;
create policy "reports: moderators update" on public.community_reports for update using (public.is_moderator()) with check (public.is_moderator());

drop policy if exists "blocks: own" on public.community_blocks;
create policy "blocks: own" on public.community_blocks for all using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

insert into public.app_settings (key, value) values ('community_audience', '"all"') on conflict (key) do nothing;

-- Show a blocked member's name in her "Blocked members" list (she cannot read other profiles).
alter table public.community_blocks add column if not exists blocked_name text not null default '';
create or replace function public.community_block_name() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  select trim(coalesce(first_name,'') || ' ' || coalesce(left(last_name,1) || '.', '')) into nm from public.profiles where user_id = new.blocked_id;
  new.blocked_name := coalesce(nullif(nm, ''), 'Member');
  return new;
end $$;
drop trigger if exists community_blocks_name on public.community_blocks;
create trigger community_blocks_name before insert on public.community_blocks for each row execute function public.community_block_name();

-- ===== 20261022000015_community_feed.sql =====
-- Community, richer feed: reactions, replies, editing, staff badges, photo posts with approval,
-- member directory with profile cards, notification preference. Safe to run more than once.

-- ------------------------------------------------------------------ reactions
alter table public.community_likes add column if not exists reaction text not null default 'like'
  check (reaction in ('like','love','strong','celebrate','support'));
alter table public.community_posts
  add column if not exists reaction_counts jsonb not null default '{}'::jsonb,
  add column if not exists edited_at timestamptz,
  add column if not exists is_staff boolean not null default false,
  add column if not exists approval_status text not null default 'approved' check (approval_status in ('approved','pending','rejected')),
  add column if not exists has_images boolean not null default false;
alter table public.community_comments
  add column if not exists parent_id uuid references public.community_comments(id) on delete cascade,
  add column if not exists edited_at timestamptz;

create or replace function public.community_counts() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid := coalesce(new.post_id, old.post_id);
begin
  perform set_config('ck.internal', '1', true);
  if tg_table_name = 'community_likes' then
    update public.community_posts p set
      like_count = (select count(*) from public.community_likes where post_id = pid),
      reaction_counts = coalesce((select jsonb_object_agg(reaction, n) from (select reaction, count(*) n from public.community_likes where post_id = pid group by reaction) t), '{}'::jsonb)
    where p.id = pid;
  elsif tg_table_name = 'community_comments' then
    update public.community_posts set comment_count = (select count(*) from public.community_comments where post_id = pid and status = 'visible') where id = pid;
  end if;
  perform set_config('ck.internal', '', true);
  return coalesce(new, old);
end $$;
drop trigger if exists community_likes_count on public.community_likes;
create trigger community_likes_count after insert or delete or update of reaction on public.community_likes for each row execute function public.community_counts();

drop policy if exists "likes: change own" on public.community_likes;
create policy "likes: change own" on public.community_likes for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ------------------------------------------------------- stamping (names, staff badge, approval)
create or replace function public.community_stamp() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text; day_start timestamptz := now() - interval '24 hours'; n int; as_team boolean := false; staff boolean := public.is_moderator();
begin
  if tg_table_name = 'community_posts' then
    as_team := new.category = 'announcement' and staff;
    select count(*) into n from public.community_posts where user_id = new.user_id and created_at > day_start;
    if n >= 10 then raise exception 'You have reached today''s posting limit' using errcode = 'P0001'; end if;
    new.is_staff := staff;
    new.approval_status := case when new.has_images and not staff
      and coalesce((select trim(both '"' from value::text) from public.app_settings where key = 'community_photo_approval'), 'on') = 'on'
      then 'pending' else 'approved' end;
  else
    select count(*) into n from public.community_comments where user_id = new.user_id and created_at > day_start;
    if n >= 40 then raise exception 'You have reached today''s comment limit' using errcode = 'P0001'; end if;
    if new.parent_id is not null and not exists (
      select 1 from public.community_comments c where c.id = new.parent_id and c.post_id = new.post_id and c.parent_id is null)
    then raise exception 'You can only reply to a top-level comment'; end if;
  end if;
  if as_team then new.author_name := 'CK Team';
  else
    select trim(coalesce(first_name,'') || ' ' || coalesce(left(last_name,1) || '.', '')) into nm from public.profiles where user_id = new.user_id;
    new.author_name := coalesce(nullif(nm, ''), 'Member');
  end if;
  return new;
end $$;

-- Authors can only edit the words. Everything else (status, approval, counts, pinning) is staff-only.
create or replace function public.community_guard_post_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Internal updates (counts, auto-hide, approval holds) set this flag; server tools have no member at all.
  if coalesce(current_setting('ck.internal', true), '') = '1' or auth.uid() is null or public.is_moderator() then return new; end if;
  new.user_id := old.user_id; new.author_name := old.author_name; new.category := old.category; new.status := old.status;
  new.pinned := old.pinned; new.like_count := old.like_count; new.comment_count := old.comment_count; new.report_count := old.report_count;
  new.reaction_counts := old.reaction_counts; new.is_staff := old.is_staff; new.approval_status := old.approval_status;
  new.has_images := old.has_images; new.created_at := old.created_at;
  if new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end $$;
drop trigger if exists community_posts_guard on public.community_posts;
create trigger community_posts_guard before update on public.community_posts for each row execute function public.community_guard_post_update();

create or replace function public.community_guard_comment_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('ck.internal', true), '') = '1' or auth.uid() is null or public.is_moderator() then return new; end if;
  new.user_id := old.user_id; new.author_name := old.author_name; new.post_id := old.post_id; new.parent_id := old.parent_id;
  new.status := old.status; new.report_count := old.report_count; new.created_at := old.created_at;
  if new.body is distinct from old.body then new.edited_at := now(); end if;
  return new;
end $$;
drop trigger if exists community_comments_guard on public.community_comments;
create trigger community_comments_guard before update on public.community_comments for each row execute function public.community_guard_comment_update();

drop policy if exists "posts: edit own" on public.community_posts;
create policy "posts: edit own" on public.community_posts for update
  using (user_id = auth.uid() and status = 'visible' and created_at > now() - interval '15 minutes') with check (user_id = auth.uid());
drop policy if exists "comments: edit own" on public.community_comments;
create policy "comments: edit own" on public.community_comments for update
  using (user_id = auth.uid() and status = 'visible' and created_at > now() - interval '15 minutes') with check (user_id = auth.uid());

-- Posts only show to others once approved.
drop policy if exists "posts: read" on public.community_posts;
create policy "posts: read" on public.community_posts for select using (
  public.is_moderator() or user_id = auth.uid()
  or (status = 'visible' and approval_status = 'approved' and public.community_can_read() and not public.community_blocked_between(user_id)));

-- Three different members reporting something hides it until staff review it (internal update).
create or replace function public.community_report_hide() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform set_config('ck.internal', '1', true);
  if new.post_id is not null then
    select count(*) into n from public.community_reports where post_id = new.post_id and status = 'open';
    update public.community_posts set report_count = n, status = case when n >= 3 and status = 'visible' then 'hidden' else status end where id = new.post_id;
  else
    select count(*) into n from public.community_reports where comment_id = new.comment_id and status = 'open';
    update public.community_comments set report_count = n, status = case when n >= 3 and status = 'visible' then 'hidden' else status end where id = new.comment_id;
  end if;
  perform set_config('ck.internal', '', true);
  return new;
end $$;

-- ------------------------------------------------------------------------ photos
create table if not exists public.community_post_images (
  id           uuid primary key default gen_random_uuid(),
  post_id      uuid not null references public.community_posts(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  position     int not null default 0,
  created_at   timestamptz not null default now()
);
create index if not exists community_post_images_post on public.community_post_images (post_id, position);
alter table public.community_post_images enable row level security;
drop policy if exists "images: read with the post" on public.community_post_images;
create policy "images: read with the post" on public.community_post_images for select
  using (exists (select 1 from public.community_posts p where p.id = post_id));
drop policy if exists "images: add to own new post" on public.community_post_images;
create policy "images: add to own new post" on public.community_post_images for insert with check (
  user_id = auth.uid() and storage_path like auth.uid()::text || '/%' and public.community_can_post()
  and exists (select 1 from public.community_posts p where p.id = post_id and p.user_id = auth.uid() and p.created_at > now() - interval '10 minutes'));
drop policy if exists "images: delete own or moderator" on public.community_post_images;
create policy "images: delete own or moderator" on public.community_post_images for delete using (user_id = auth.uid() or public.is_moderator());

create or replace function public.community_image_added() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; author_is_staff boolean;
begin
  select count(*) into n from public.community_post_images where post_id = new.post_id;
  if n >= 4 then raise exception 'A post can have up to 4 photos'; end if;
  select is_staff into author_is_staff from public.community_posts where id = new.post_id;
  perform set_config('ck.internal', '1', true);
  update public.community_posts set has_images = true,
    approval_status = case when not author_is_staff and approval_status = 'approved'
      and coalesce((select trim(both '"' from value::text) from public.app_settings where key = 'community_photo_approval'), 'on') = 'on'
      then 'pending' else approval_status end
  where id = new.post_id;
  perform set_config('ck.internal', '', true);
  return new;
end $$;
drop trigger if exists community_image_added on public.community_post_images;
create trigger community_image_added before insert on public.community_post_images for each row execute function public.community_image_added();

insert into public.app_settings (key, value) values ('community_photo_approval', '"on"') on conflict (key) do nothing;

-- --------------------------------------------------------------- member directory
create table if not exists public.community_profiles (
  user_id           uuid primary key references auth.users(id) on delete cascade,
  display_name      text not null default '',
  bio               text check (char_length(bio) <= 160),
  show_in_directory boolean not null default true,
  created_at        timestamptz not null default now()
);
alter table public.community_profiles enable row level security;
drop policy if exists "cprofiles: read" on public.community_profiles;
create policy "cprofiles: read" on public.community_profiles for select using (
  user_id = auth.uid() or public.is_moderator()
  or (show_in_directory and public.community_can_read() and not public.community_blocked_between(user_id)));
drop policy if exists "cprofiles: create own" on public.community_profiles;
create policy "cprofiles: create own" on public.community_profiles for insert with check (user_id = auth.uid() and public.community_can_read());
drop policy if exists "cprofiles: update own" on public.community_profiles;
create policy "cprofiles: update own" on public.community_profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "cprofiles: delete own" on public.community_profiles;
create policy "cprofiles: delete own" on public.community_profiles for delete using (user_id = auth.uid());

create or replace function public.community_profile_name() returns trigger
language plpgsql security definer set search_path = public as $$
declare nm text;
begin
  select trim(coalesce(first_name,'') || ' ' || coalesce(left(last_name,1) || '.', '')) into nm from public.profiles where user_id = new.user_id;
  new.display_name := coalesce(nullif(nm, ''), 'Member');
  return new;
end $$;
drop trigger if exists community_profile_name on public.community_profiles;
create trigger community_profile_name before insert on public.community_profiles for each row execute function public.community_profile_name();

create or replace function public.community_profile_rename() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name then
    update public.community_profiles set display_name = coalesce(nullif(trim(coalesce(new.first_name,'') || ' ' || coalesce(left(new.last_name,1) || '.', '')), ''), 'Member') where user_id = new.user_id;
  end if;
  return new;
end $$;
drop trigger if exists community_profile_rename on public.profiles;
create trigger community_profile_rename after update of first_name, last_name on public.profiles for each row execute function public.community_profile_rename();

alter table public.notification_preferences add column if not exists community boolean not null default true;

-- ---------------------------------------------------------------- photo storage
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping community media bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('community-media', 'community-media', false, 3145728, array['image/jpeg','image/webp'])
  on conflict (id) do nothing;
  drop policy if exists "community media: upload own folder" on storage.objects;
  create policy "community media: upload own folder" on storage.objects for insert
    with check (bucket_id = 'community-media' and (storage.foldername(name))[1] = auth.uid()::text and public.community_can_post());
  drop policy if exists "community media: members read" on storage.objects;
  create policy "community media: members read" on storage.objects for select
    using (bucket_id = 'community-media' and public.community_can_read());
  drop policy if exists "community media: delete own or moderator" on storage.objects;
  create policy "community media: delete own or moderator" on storage.objects for delete
    using (bucket_id = 'community-media' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_moderator()));
end $$;

-- ===== 20261023000016_push_subscriptions.sql =====
-- Web push: one row per device a member has switched notifications on for.
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;

-- A member manages only her own devices. Sending is server-only (service role).
drop policy if exists "push: read own" on public.push_subscriptions;
create policy "push: read own" on public.push_subscriptions for select using (user_id = auth.uid());
drop policy if exists "push: add own" on public.push_subscriptions;
create policy "push: add own" on public.push_subscriptions for insert with check (user_id = auth.uid());
drop policy if exists "push: remove own" on public.push_subscriptions;
create policy "push: remove own" on public.push_subscriptions for delete using (user_id = auth.uid());

-- ===== 20261024000017_lesson_video_thumbnail.sql =====
-- Videos now live in Cloudflare R2 (no per-view fees). The lesson stores only the private object key,
-- never a playback link. Each lesson can also have its own thumbnail (public-read bucket path).
alter table public.lessons add column if not exists video_key text;
alter table public.lessons add column if not exists thumbnail_path text;

-- ===== 20261025000018_program_settings.sql =====
-- Program settings: instructor profile and learning-experience switches.
alter table public.programs add column if not exists instructor_name text;
alter table public.programs add column if not exists instructor_title text;
alter table public.programs add column if not exists instructor_bio text;
alter table public.programs add column if not exists instructor_photo_path text;
alter table public.programs add column if not exists autoplay_next boolean not null default true;
alter table public.programs add column if not exists autoplay_first boolean not null default false;
alter table public.programs add column if not exists auto_complete boolean not null default true;

-- ===== 20261026000019_signup_details.sql =====
-- New accounts can arrive with a name and phone number (sign-up form, admin add, CSV import).
-- The profile row is created by this trigger, so it copies them from the account's metadata.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (user_id, email, terms_accepted_at, terms_version, first_name, last_name, phone)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'terms_accepted_at', '')::timestamptz,
    nullif(new.raw_user_meta_data ->> 'terms_version', ''),
    nullif(left(new.raw_user_meta_data ->> 'first_name', 60), ''),
    nullif(left(new.raw_user_meta_data ->> 'last_name', 60), ''),
    nullif(left(new.raw_user_meta_data ->> 'phone', 30), '')
  )
  on conflict (user_id) do update set email = excluded.email;
  insert into public.notification_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ===== 20261027000020_referrals.sql =====
-- Referrals: every member gets a personal code; a friend who signs up with it is linked to them.
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by uuid references auth.users(id) on delete set null;
update public.profiles set referral_code = substr(md5(random()::text || user_id::text), 1, 10) where referral_code is null;
alter table public.profiles alter column referral_code set default substr(md5(random()::text || clock_timestamp()::text), 1, 10);
create unique index if not exists profiles_referral_code_key on public.profiles (referral_code);
create index if not exists profiles_referred_by on public.profiles (referred_by);

-- Members cannot rewrite their own code or who referred them; only the server (no signed-in member) can.
create or replace function public.profiles_guard_referral() returns trigger
language plpgsql as $$
begin
  if auth.uid() is not null and coalesce(current_setting('ck.internal', true), '') <> '1'
     and (new.referral_code is distinct from old.referral_code or new.referred_by is distinct from old.referred_by) then
    raise exception 'referral fields are managed by CK';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_referral on public.profiles;
create trigger profiles_guard_referral before update on public.profiles
  for each row execute function public.profiles_guard_referral();

-- Sign-up trigger: also records who referred the new member (from the code in the sign-up link).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare ref uuid;
begin
  select user_id into ref from public.profiles
    where referral_code = lower(nullif(new.raw_user_meta_data ->> 'referral_code', '')) and user_id <> new.id;
  insert into public.profiles (user_id, email, terms_accepted_at, terms_version, first_name, last_name, phone, referred_by)
  values (
    new.id,
    new.email,
    nullif(new.raw_user_meta_data ->> 'terms_accepted_at', '')::timestamptz,
    nullif(new.raw_user_meta_data ->> 'terms_version', ''),
    nullif(left(new.raw_user_meta_data ->> 'first_name', 60), ''),
    nullif(left(new.raw_user_meta_data ->> 'last_name', 60), ''),
    nullif(left(new.raw_user_meta_data ->> 'phone', 30), ''),
    ref
  )
  on conflict (user_id) do update set email = excluded.email;
  insert into public.notification_preferences (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;

-- ===== 20261028000021_grace_three_days.sql =====
-- Failed renewals keep access for 3 days (was 7), counted from the last paid-through date.
create or replace function public.current_entitlement() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when m.status in ('active','trialing') and (m.period_end is null or m.period_end > now()) then m.entitlement
      when m.status = 'canceled' and m.period_end > now() then m.entitlement
      when m.status in ('past_due','unpaid') and m.period_end is not null
           and m.period_end + interval '3 days' >= now() then m.entitlement
      else 'free' end
    from public.memberships m where m.user_id = auth.uid()
  ), 'free');
$$;

-- ===== 20261029000022_member_tags.sql =====
-- Internal labels staff can put on members (for example "VIP", "imported", "5-day program").
-- Members never see them.
create table if not exists public.member_tags (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 30),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);
create unique index if not exists member_tags_name_key on public.member_tags (lower(name));

create table if not exists public.member_tag_map (
  user_id    uuid not null references auth.users(id) on delete cascade,
  tag_id     uuid not null references public.member_tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, tag_id)
);
create index if not exists member_tag_map_tag on public.member_tag_map (tag_id);

alter table public.member_tags enable row level security;
alter table public.member_tag_map enable row level security;

drop policy if exists "member tags: staff read" on public.member_tags;
create policy "member tags: staff read" on public.member_tags for select
  using (public.has_staff_role(array['owner','admin','coach','support']));
drop policy if exists "member tags: owners write" on public.member_tags;
create policy "member tags: owners write" on public.member_tags for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));

drop policy if exists "member tag map: staff read" on public.member_tag_map;
create policy "member tag map: staff read" on public.member_tag_map for select
  using (public.has_staff_role(array['owner','admin','coach','support']));
drop policy if exists "member tag map: owners write" on public.member_tag_map;
create policy "member tag map: owners write" on public.member_tag_map for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));

-- ===== 20261030000023_email_campaigns.sql =====
-- Marketing emails written in the admin (diet plans, promos, offers) and who each one was sent to.
create table if not exists public.email_campaigns (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  subject    text not null,
  preheader  text not null default '',
  heading    text not null default '',
  body       text not null default '',
  image_path text,
  cta_label  text not null default '',
  cta_url    text not null default '',
  audience   jsonb not null default '{}'::jsonb,
  status     text not null default 'draft' check (status in ('draft','sending','sent','cancelled')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at    timestamptz,
  total      int not null default 0,
  sent       int not null default 0,
  failed     int not null default 0
);

create table if not exists public.email_campaign_sends (
  campaign_id uuid not null references public.email_campaigns(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  error       text,
  sent_at     timestamptz,
  primary key (campaign_id, user_id)
);
create index if not exists email_campaign_sends_status on public.email_campaign_sends (campaign_id, status);

alter table public.email_campaigns enable row level security;
alter table public.email_campaign_sends enable row level security;
drop policy if exists "campaigns: owners all" on public.email_campaigns;
create policy "campaigns: owners all" on public.email_campaigns for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));
drop policy if exists "campaign sends: owners all" on public.email_campaign_sends;
create policy "campaign sends: owners all" on public.email_campaign_sends for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));
-- Promotional banners shown on the member Home screen (events, challenges, offers).
create table if not exists public.home_banners (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  alt        text not null default '',
  image_path text not null,
  link_url   text not null default '',
  audience   text not null default 'all' check (audience in ('all','free','member')),
  starts_at  timestamptz,
  ends_at    timestamptz,
  active     boolean not null default true,
  sort_order int not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.home_banners enable row level security;
drop policy if exists "banners: members read active" on public.home_banners;
create policy "banners: members read active" on public.home_banners for select
  using (auth.uid() is not null and active);
drop policy if exists "banners: staff all" on public.home_banners;
create policy "banners: staff all" on public.home_banners for all
  using (public.has_staff_role(array['owner','admin','content_manager']))
  with check (public.has_staff_role(array['owner','admin','content_manager']));
-- Weekly or monthly meal plans written in the admin, one per diet, shown to members.
create table if not exists public.diet_plans (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  diet        text not null check (diet in ('vegetarian','non_vegetarian')),
  body        text not null default '',
  starts_on   date not null,
  ends_on     date,
  published   boolean not null default false,
  notify_on   date,
  notified_at timestamptz,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists diet_plans_current on public.diet_plans (diet, starts_on desc);
alter table public.diet_plans enable row level security;
drop policy if exists "meal plans: members read published" on public.diet_plans;
create policy "meal plans: members read published" on public.diet_plans for select
  using (auth.uid() is not null and published);
drop policy if exists "meal plans: staff all" on public.diet_plans;
create policy "meal plans: staff all" on public.diet_plans for all
  using (public.has_staff_role(array['owner','admin','coach','content_manager']))
  with check (public.has_staff_role(array['owner','admin','coach','content_manager']));

-- Which diet each member follows (their own choice).
create table if not exists public.member_diet_pref (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  diet       text not null check (diet in ('vegetarian','non_vegetarian')),
  updated_at timestamptz not null default now()
);
alter table public.member_diet_pref enable row level security;
drop policy if exists "diet pref: own" on public.member_diet_pref;
create policy "diet pref: own" on public.member_diet_pref for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- CK Nutrition: targets, meals, food items, AI scan counter, private meal photos.
-- Idempotent. Staff can read only when the member shares records with the coach AND nutrition sharing is on.

create table if not exists public.nutrition_profiles (
  user_id              uuid primary key references auth.users(id) on delete cascade,
  daily_calorie_target int not null check (daily_calorie_target between 1000 and 6000),
  daily_protein_target int not null check (daily_protein_target between 20 and 400),
  daily_carbs_target   int check (daily_carbs_target between 0 and 1000),
  daily_fat_target     int check (daily_fat_target between 0 and 500),
  target_source        text not null default 'member' check (target_source in ('member','estimated','coach')),
  activity_level       text,
  goal_type            text check (goal_type in ('fat_loss','maintain','gain')),
  share_with_coach     boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
alter table public.nutrition_profiles enable row level security;
drop trigger if exists nutrition_profiles_updated_at on public.nutrition_profiles;
create trigger nutrition_profiles_updated_at before update on public.nutrition_profiles
  for each row execute function public.set_updated_at();

create table if not exists public.meal_logs (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  meal_date           date not null,
  eaten_at            timestamptz not null default now(),
  meal_type           text not null check (meal_type in ('breakfast','lunch','dinner','snack','other')),
  photo_path          text,
  description         text check (char_length(description) <= 500),
  ai_estimated        boolean not null default false,
  estimated_calories  int,
  estimated_protein_g numeric(7,1),
  estimated_carbs_g   numeric(7,1),
  estimated_fat_g     numeric(7,1),
  final_calories      int not null default 0 check (final_calories between 0 and 10000),
  final_protein_g     numeric(7,1) not null default 0 check (final_protein_g between 0 and 1000),
  final_carbs_g       numeric(7,1) not null default 0 check (final_carbs_g between 0 and 1500),
  final_fat_g         numeric(7,1) not null default 0 check (final_fat_g between 0 and 1000),
  ai_model            text,
  ai_notes            text,
  share_with_coach    boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index if not exists meal_logs_user_day on public.meal_logs (user_id, meal_date, eaten_at);
alter table public.meal_logs enable row level security;
drop trigger if exists meal_logs_updated_at on public.meal_logs;
create trigger meal_logs_updated_at before update on public.meal_logs
  for each row execute function public.set_updated_at();

create table if not exists public.meal_items (
  id               uuid primary key default gen_random_uuid(),
  meal_log_id      uuid not null references public.meal_logs(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 120),
  quantity         numeric(8,2),
  serving_description text check (char_length(serving_description) <= 160),
  ai_calories      int,
  ai_protein_g     numeric(7,1),
  ai_carbs_g       numeric(7,1),
  ai_fat_g         numeric(7,1),
  final_calories   int not null default 0 check (final_calories between 0 and 10000),
  final_protein_g  numeric(7,1) not null default 0 check (final_protein_g between 0 and 1000),
  final_carbs_g    numeric(7,1) not null default 0 check (final_carbs_g between 0 and 1500),
  final_fat_g      numeric(7,1) not null default 0 check (final_fat_g between 0 and 1000),
  confidence       text check (confidence in ('low','medium','high')),
  sort_order       int not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists meal_items_meal on public.meal_items (meal_log_id, sort_order);
alter table public.meal_items enable row level security;
drop trigger if exists meal_items_updated_at on public.meal_items;
create trigger meal_items_updated_at before update on public.meal_items
  for each row execute function public.set_updated_at();

-- One row per AI scan, for the daily limit and the admin counts. Holds no meal content.
create table if not exists public.meal_scans (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  model      text,
  ok         boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists meal_scans_user_day on public.meal_scans (user_id, created_at desc);
alter table public.meal_scans enable row level security;

-- Nutrition reminders switch (default on; the one proactive nudge a day follows it).
alter table public.notification_preferences add column if not exists nutrition boolean not null default true;

-- Who may read a member's nutrition: coach/admin/owner, only if she shares records AND nutrition.
create or replace function public.staff_can_view_nutrition(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_can_view_client(uid)
     and exists (select 1 from public.nutrition_profiles n where n.user_id = uid and n.share_with_coach);
$$;

-- Members: full control of their own rows.
drop policy if exists "nutrition profile: own" on public.nutrition_profiles;
create policy "nutrition profile: own" on public.nutrition_profiles for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "meal logs: own" on public.meal_logs;
create policy "meal logs: own" on public.meal_logs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "meal items: own" on public.meal_items;
create policy "meal items: own" on public.meal_items for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "meal scans: own read" on public.meal_scans;
create policy "meal scans: own read" on public.meal_scans for select using (user_id = auth.uid());
drop policy if exists "meal scans: own insert" on public.meal_scans;
create policy "meal scans: own insert" on public.meal_scans for insert with check (user_id = auth.uid());

-- Staff: read-only, shared records only. Support and content roles are never included.
drop policy if exists "nutrition profile: staff read shared" on public.nutrition_profiles;
create policy "nutrition profile: staff read shared" on public.nutrition_profiles for select
  using (public.staff_can_view_nutrition(user_id));
drop policy if exists "meal logs: staff read shared" on public.meal_logs;
create policy "meal logs: staff read shared" on public.meal_logs for select
  using (share_with_coach and public.staff_can_view_nutrition(user_id));
drop policy if exists "meal items: staff read shared" on public.meal_items;
create policy "meal items: staff read shared" on public.meal_items for select
  using (public.staff_can_view_nutrition(user_id)
     and exists (select 1 from public.meal_logs m where m.id = meal_log_id and m.share_with_coach));

-- Private meal photo bucket (own folder only; staff only where shared).
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping meal photo bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('meal-photos', 'meal-photos', false, 3145728, array['image/jpeg','image/webp'])
    on conflict (id) do nothing;
  execute 'drop policy if exists "meal photos: own folder" on storage.objects';
  execute $p$create policy "meal photos: own folder" on storage.objects for all to authenticated
    using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  execute 'drop policy if exists "meal photos: staff read shared" on storage.objects';
  execute $p$create policy "meal photos: staff read shared" on storage.objects for select
    using (bucket_id = 'meal-photos'
      and public.staff_can_view_nutrition(((storage.foldername(name))[1])::uuid)
      and exists (select 1 from public.meal_logs m where m.photo_path = name and m.share_with_coach))$p$;
end $$;

-- Owner decision (2026-10-17): owners, admins and coaches can see what a member enters
-- (questionnaire, check-ins, weight, measurements, activity, photos, nutrition) as part of running the
-- coaching service. Members no longer choose per category. Support and content staff are still excluded.
-- Every staff view is still audit-logged. Idempotent.
--
-- Old opt-in timestamps (coach_access_at etc.) are NOT rewritten: they stay as a true record of what the
-- member once chose. The rules below simply no longer depend on them.

-- Tell members who had switched sharing off, before their records become visible to staff (once each).
insert into public.notifications (user_id, kind, title, body, link, dedupe_key)
select p.user_id, 'announcement',
       'An update to how your CK coach supports you',
       'Your CK coach and team can now see what you enter in the app so they can support you properly. Please read the updated Privacy Policy.',
       '/privacy', 'coach_visibility_20261017'
  from public.profiles p
 where p.onboarding_complete and p.coach_access_at is null
on conflict (user_id, dedupe_key) do nothing;

create or replace function public.staff_can_view_client(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  -- staff_see_all: owners, admins and coaches read every member's records.
  select public.has_staff_role(array['owner','admin','coach'])
     and exists (select 1 from public.profiles p where p.user_id = uid);
$$;

create or replace function public.staff_can_view_photos(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_can_view_client(uid);
$$;

create or replace function public.staff_can_view_nutrition(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.staff_can_view_client(uid);
$$;

drop policy if exists "meal logs: staff read shared" on public.meal_logs;
create policy "meal logs: staff read shared" on public.meal_logs for select
  using (public.staff_can_view_nutrition(user_id));
drop policy if exists "meal items: staff read shared" on public.meal_items;
create policy "meal items: staff read shared" on public.meal_items for select
  using (public.staff_can_view_nutrition(user_id));

do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping meal photo staff policy';
    return;
  end if;
  execute 'drop policy if exists "meal photos: staff read shared" on storage.objects';
  execute $p$create policy "meal photos: staff read shared" on storage.objects for select
    using (bucket_id = 'meal-photos'
      and public.staff_can_view_nutrition(((storage.foldername(name))[1])::uuid))$p$;
end $$;

-- Members agree once before their meal photos are sent to the AI service (OpenAI) for an estimate.
alter table public.nutrition_profiles add column if not exists ai_consent_at timestamptz;

-- Streaming versions (HLS: several qualities, small pieces) of each lesson video, made by the
-- "Video streaming versions" GitHub job and stored in R2 under hls/<video_key>/. Keyed by the video
-- file, so lessons that share a file (clones) share its streaming versions. Server only: no member access.
create table if not exists public.video_renditions (
  video_key text primary key,
  status text not null check (status in ('queued', 'processing', 'ready', 'failed')),
  error text,
  updated_at timestamptz not null default now()
);
alter table public.video_renditions enable row level security;

-- ===== 20261110000030_food_scan.sql =====
-- CK Food Scan (part of CK Nutrition): packaged-food barcode lookups.
-- food_products = a shared cache of product facts from Open Food Facts (public data, ODbL). Server only:
-- no member or staff policies, the app reads and writes it with the service key.
-- food_scans = each member's own scan history ("Recent scans"). Same rules as the other nutrition
-- records: the member owns her rows; owner/admin/coach can read; support and content staff never.
-- Idempotent: safe to run more than once.

create table if not exists public.food_products (
  barcode            text primary key check (barcode ~ '^[0-9]{8,14}$'),
  found              boolean not null default true,
  name               text check (char_length(name) <= 200),
  brand              text check (char_length(brand) <= 200),
  image_url          text check (char_length(image_url) <= 500),
  quantity           text check (char_length(quantity) <= 80),
  serving_size       text check (char_length(serving_size) <= 80),
  serving_g          numeric(8,1),
  kcal_100g          numeric(8,1),
  protein_100g       numeric(8,1),
  carbs_100g         numeric(8,1),
  fat_100g           numeric(8,1),
  sugar_100g         numeric(8,1),
  fibre_100g         numeric(8,1),
  sodium_mg_100g     numeric(9,1),
  kcal_serving       numeric(8,1),
  protein_serving    numeric(8,1),
  carbs_serving      numeric(8,1),
  fat_serving        numeric(8,1),
  sugar_serving      numeric(8,1),
  fibre_serving      numeric(8,1),
  sodium_mg_serving  numeric(9,1),
  nutriscore_grade   text check (nutriscore_grade in ('a','b','c','d','e')),
  nova_group         int check (nova_group between 1 and 4),
  additives          text[] not null default '{}',
  categories         text[] not null default '{}',
  source             text not null default 'openfoodfacts',
  fetched_at         timestamptz not null default now()
);
create index if not exists food_products_categories on public.food_products using gin (categories);
alter table public.food_products enable row level security;

create table if not exists public.food_scans (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  barcode    text not null check (barcode ~ '^[0-9]{8,14}$'),
  found      boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists food_scans_user_time on public.food_scans (user_id, created_at desc);
alter table public.food_scans enable row level security;

drop policy if exists "food scans: own read" on public.food_scans;
create policy "food scans: own read" on public.food_scans for select using (user_id = auth.uid());
drop policy if exists "food scans: own insert" on public.food_scans;
create policy "food scans: own insert" on public.food_scans for insert with check (user_id = auth.uid());
drop policy if exists "food scans: own delete" on public.food_scans;
create policy "food scans: own delete" on public.food_scans for delete using (user_id = auth.uid());
drop policy if exists "food scans: staff read" on public.food_scans;
create policy "food scans: staff read" on public.food_scans for select
  using (public.staff_can_view_nutrition(user_id));

-- ===== 20261121000031_sms.sql =====
-- Text messages (SMS) through Twilio: a welcome text when a new member finishes signing up.
-- Numbered 0031 on purpose: 0030 (CK Food Scan) lives on its own branch and is pasted separately.
-- sms_settings = the owners' Twilio keys and switches, typed in Admin -> Text messages.
--   SERVER ONLY: row-level security is on and there are NO policies, so members and staff can never
--   read it through the browser. The Auth Token is stored encrypted and is never shown again.
-- sms_messages = a log of every text (masked number only), also server only. One welcome per member.
-- Idempotent: safe to run more than once.

create table if not exists public.sms_settings (
  id                    int primary key default 1 check (id = 1),
  enabled               boolean not null default false,
  account_sid           text check (account_sid ~ '^AC[0-9a-fA-F]{32}$'),
  auth_token_enc        text check (char_length(auth_token_enc) <= 400),
  auth_token_hint       text check (char_length(auth_token_hint) <= 8),
  from_number           text check (from_number ~ '^\+[1-9][0-9]{6,14}$'),
  messaging_service_sid text check (messaging_service_sid ~ '^MG[0-9a-fA-F]{32}$'),
  welcome_body          text not null default 'Hi {{first_name}}, welcome to Chardikala Fitness! Your account is ready. Open your trainings any time at app.chardikalafitness.com'
                        check (char_length(welcome_body) between 1 and 480),
  allowed_country_codes text[] not null default '{1}',
  daily_limit           int not null default 100 check (daily_limit between 1 and 5000),
  updated_at            timestamptz not null default now(),
  updated_by            uuid references auth.users(id) on delete set null
);
alter table public.sms_settings enable row level security;
insert into public.sms_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.sms_messages (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references auth.users(id) on delete cascade,
  kind         text not null check (kind in ('welcome', 'test')),
  to_masked    text not null check (char_length(to_masked) <= 40),
  status       text not null check (status in ('sending', 'sent', 'failed')),
  provider_sid text check (char_length(provider_sid) <= 64),
  error        text check (char_length(error) <= 300),
  created_at   timestamptz not null default now()
);
-- At most one welcome text per member, ever (also stops two sends racing each other).
create unique index if not exists sms_messages_one_welcome
  on public.sms_messages (user_id) where kind = 'welcome';
create index if not exists sms_messages_recent on public.sms_messages (created_at desc);
alter table public.sms_messages enable row level security;

-- ===== 20261121000032_calls_and_nudge_texts.sql =====
-- Follow-up for members who stop working out: a staff call log and an automatic missed-workout text.
-- member_calls = one row per call a coach makes (outcome + short note). Owners, admins and coaches
--   read and add (as themselves); members never see it; deleted with the member's account.
-- sms_settings gets the missed-workout text switches. The text only goes to members who turned ON
--   "Text message" in Profile (notification_preferences.sms): consent for these texts (CASL).
-- Idempotent: safe to run more than once.

create table if not exists public.member_calls (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  called_by  uuid references auth.users(id) on delete set null,
  outcome    text not null check (outcome in ('talked', 'voicemail', 'no_answer', 'wrong_number')),
  note       text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists member_calls_user_time on public.member_calls (user_id, created_at desc);
alter table public.member_calls enable row level security;
drop policy if exists "calls: coaching staff read" on public.member_calls;
create policy "calls: coaching staff read" on public.member_calls for select
  using (public.has_staff_role(array['owner','admin','coach']));
drop policy if exists "calls: coaching staff add as self" on public.member_calls;
create policy "calls: coaching staff add as self" on public.member_calls for insert
  with check (called_by = auth.uid() and public.has_staff_role(array['owner','admin','coach']));

alter table public.sms_settings add column if not exists nudge_enabled boolean not null default false;
alter table public.sms_settings add column if not exists nudge_body text not null
  default 'Hi {{first_name}}, we missed you at your workouts! Your next CK session is ready whenever you are: app.chardikalafitness.com';
alter table public.sms_settings add column if not exists nudge_after_days int not null default 3;
alter table public.sms_settings add column if not exists nudge_every_days int not null default 7;
alter table public.sms_settings drop constraint if exists sms_settings_nudge_body_check;
alter table public.sms_settings add constraint sms_settings_nudge_body_check
  check (char_length(nudge_body) between 1 and 480);
alter table public.sms_settings drop constraint if exists sms_settings_nudge_days_check;
alter table public.sms_settings add constraint sms_settings_nudge_days_check
  check (nudge_after_days between 2 and 30 and nudge_every_days between 3 and 60);

alter table public.sms_messages drop constraint if exists sms_messages_kind_check;
alter table public.sms_messages add constraint sms_messages_kind_check
  check (kind in ('welcome', 'test', 'nudge'));
create index if not exists sms_messages_user_kind on public.sms_messages (user_id, kind, created_at desc);

-- ===== 20261123000033_program_grants.sql =====
-- 0033: one-training access ("program grants"), separate from CK Membership.
-- Before this, Admin -> Give access on a paid training gave the member a full manual CK Membership,
-- which opened EVERY member training. A grant now opens only the training it names (all of its
-- lessons except hidden ones); CK Membership is still given separately on the member's page.
-- Idempotent: safe to run more than once.

create table if not exists public.program_grants (
  user_id    uuid not null references auth.users(id) on delete cascade,
  program_id uuid not null references public.programs(id) on delete cascade,
  granted_by uuid references auth.users(id) on delete set null,
  note       text check (note is null or char_length(note) <= 200),
  created_at timestamptz not null default now(),
  primary key (user_id, program_id)
);
create index if not exists program_grants_program_idx on public.program_grants (program_id);

alter table public.program_grants enable row level security;

-- Members see their own grants (so the app can unlock the training); staff can see everyone's.
-- No insert/update/delete policies: only the server (Admin -> Give access) writes grants.
drop policy if exists "program grants: read own" on public.program_grants;
create policy "program grants: read own" on public.program_grants for select
  using (user_id = auth.uid());
drop policy if exists "program grants: staff read" on public.program_grants;
create policy "program grants: staff read" on public.program_grants for select
  using (public.has_staff_role(array['owner','admin','coach','support']));

-- True when the signed-in member was given this one training by hand.
create or replace function public.program_granted(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.program_grants g where g.user_id = auth.uid() and g.program_id = pid
  )
$$;

-- Lesson content: as before (membership level), OR a grant for that lesson's training.
drop policy if exists "lessons: read when allowed" on public.lessons;
create policy "lessons: read when allowed" on public.lessons for select
  using (
    public.has_staff_role(array['owner','admin','coach','content_manager'])
    or (published and exists (
      select 1 from public.program_sections s join public.programs p on p.id = s.program_id
      where s.id = section_id and s.published and p.published
        and (public.access_allowed(coalesce(lessons.access_override, p.access_level))
             or (coalesce(lessons.access_override, p.access_level) <> 'hidden'
                 and public.program_granted(p.id)))))
  );

-- Starting a training: allowed by membership level OR a grant for it.
drop policy if exists "enrollments: insert own when allowed" on public.program_enrollments;
create policy "enrollments: insert own when allowed" on public.program_enrollments for insert
  with check (user_id = auth.uid() and exists (
    select 1 from public.programs p where p.id = program_id
      and (public.access_allowed(p.access_level)
           or (p.access_level <> 'hidden' and public.program_granted(p.id)))));

-- ===== 20261123000034_program_members_included.sql =====
-- 0034: "Visible to all members" switch per training (programs.members_included).
-- Ticked (default, every existing training): works as before; the training's Access level decides
-- who may open it (Free = everyone, Member = CK Members, ...).
-- Unticked: a training sold on its own (for example a one-off $100 program). Nobody sees it in the
-- app, not even CK Members, except staff and the people given it on their page
-- (Admin -> Give access -> This training only, table program_grants from 0033).
-- Needs 0033 (program_granted). Idempotent: safe to run more than once.

alter table public.programs
  add column if not exists members_included boolean not null default true;

-- Listing: hidden trainings stay hidden; unticked ones only for people given them.
drop policy if exists "programs: read published" on public.programs;
create policy "programs: read published" on public.programs for select
  using ((published and access_level <> 'hidden'
          and (members_included or public.program_granted(id)))
         or public.has_staff_role(array['owner','admin','coach','content_manager']));

drop policy if exists "sections: read published" on public.program_sections;
create policy "sections: read published" on public.program_sections for select
  using ((published and exists (
            select 1 from public.programs p where p.id = program_id and p.published
              and p.access_level <> 'hidden'
              and (p.members_included or public.program_granted(p.id))))
         or public.has_staff_role(array['owner','admin','coach','content_manager']));

-- Lesson content: membership level counts only when the training is visible to all members;
-- a grant always counts (except hidden lessons).
drop policy if exists "lessons: read when allowed" on public.lessons;
create policy "lessons: read when allowed" on public.lessons for select
  using (
    public.has_staff_role(array['owner','admin','coach','content_manager'])
    or (published and exists (
      select 1 from public.program_sections s join public.programs p on p.id = s.program_id
      where s.id = section_id and s.published and p.published
        and ((p.members_included
              and public.access_allowed(coalesce(lessons.access_override, p.access_level)))
             or (coalesce(lessons.access_override, p.access_level) <> 'hidden'
                 and public.program_granted(p.id)))))
  );

drop policy if exists "enrollments: insert own when allowed" on public.program_enrollments;
create policy "enrollments: insert own when allowed" on public.program_enrollments for insert
  with check (user_id = auth.uid() and exists (
    select 1 from public.programs p where p.id = program_id
      and ((p.members_included and public.access_allowed(p.access_level))
           or (p.access_level <> 'hidden' and public.program_granted(p.id)))));

-- ===== 20261123000035_training_emails.sql =====
-- 0035: per-training emails. A welcome email for people given a training (Admin -> training ->
-- Emails), sent by hand or automatically when someone is added, and a log of who got it.
-- Announcements ("<training> is here") reuse email_campaigns (0023) with audience.training set.
-- Server only: no policies, so only the server (service role) reads and writes. Idempotent.

create table if not exists public.program_emails (
  program_id      uuid primary key references public.programs(id) on delete cascade,
  welcome_subject text not null default '',
  welcome_heading text not null default '',
  welcome_body    text not null default '',
  auto_welcome    boolean not null default false,
  updated_by      uuid references auth.users(id) on delete set null,
  updated_at      timestamptz not null default now()
);

create table if not exists public.program_email_log (
  program_id uuid not null references public.programs(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  kind       text not null default 'welcome' check (kind in ('welcome')),
  sent_at    timestamptz not null default now(),
  sent_by    uuid references auth.users(id) on delete set null,
  primary key (program_id, user_id, kind)
);

alter table public.program_emails enable row level security;
alter table public.program_email_log enable row level security;

-- ===== 20261128000036_crm_and_bookings.sql =====
-- 0036: our own CRM (contacts, pipeline stages, tags, notes, tasks) and consultation booking calendar
-- (weekly hours, days off, bookings). Admin -> Leads and Admin -> Calendar; public booking on
-- chardikalafitness.com/consult. Server only: every read and write goes through the server after a
-- staff check (or the public booking API), so no row-level policies are needed. Idempotent.

create table if not exists public.crm_contacts (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid unique references auth.users(id) on delete set null,
  first_name       text not null default '' check (char_length(first_name) <= 80),
  last_name        text not null default '' check (char_length(last_name) <= 80),
  email            text check (email is null or char_length(email) <= 200),
  phone            text check (phone is null or char_length(phone) <= 40),
  source           text not null default 'other',
  stage            text not null default 'new'
                   check (stage in ('new','contacted','consult_booked','consult_done','client','lost')),
  stage_changed_at timestamptz not null default now(),
  goal             text check (goal is null or char_length(goal) <= 1000),
  utm              jsonb not null default '{}'::jsonb,
  -- When they ticked "send me tips and offers" (CASL express consent); null = never asked or said no.
  email_consent_at timestamptz,
  assigned_to      uuid references auth.users(id) on delete set null,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  last_activity_at timestamptz not null default now()
);
create unique index if not exists crm_contacts_email_key on public.crm_contacts (lower(email)) where email is not null;
create index if not exists crm_contacts_stage_idx on public.crm_contacts (stage, last_activity_at desc);

-- Tags are the same list as member tags (Admin -> Users), so one tag means the same thing everywhere.
create table if not exists public.crm_contact_tags (
  contact_id uuid not null references public.crm_contacts(id) on delete cascade,
  tag_id     uuid not null references public.member_tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (contact_id, tag_id)
);

create table if not exists public.crm_activities (
  id         uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.crm_contacts(id) on delete cascade,
  kind       text not null default 'note',
  body       text not null default '' check (char_length(body) <= 4000),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists crm_activities_contact_idx on public.crm_activities (contact_id, created_at desc);

create table if not exists public.crm_tasks (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid not null references public.crm_contacts(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  due_at      timestamptz,
  done_at     timestamptz,
  assigned_to uuid references auth.users(id) on delete set null,
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists crm_tasks_open_idx on public.crm_tasks (due_at) where done_at is null;

-- One row of booking settings (id = 1).
create table if not exists public.booking_settings (
  id                 int primary key default 1 check (id = 1),
  enabled            boolean not null default false,
  slot_minutes       int not null default 15 check (slot_minutes between 5 and 240),
  buffer_minutes     int not null default 0 check (buffer_minutes between 0 and 120),
  min_notice_minutes int not null default 120 check (min_notice_minutes between 0 and 10080),
  max_days_ahead     int not null default 21 check (max_days_ahead between 1 and 120),
  timezone           text not null default 'America/Vancouver',
  title              text not null default 'Free consultation with Chanveer',
  location           text not null default 'Phone call (we call the number you give us)',
  notify_emails      text not null default '',
  updated_at         timestamptz not null default now()
);
insert into public.booking_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.booking_availability (
  id      uuid primary key default gen_random_uuid(),
  weekday int not null check (weekday between 0 and 6),
  start_time text not null check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time   text not null check (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  check (end_time > start_time)
);

create table if not exists public.booking_blocks (
  id        uuid primary key default gen_random_uuid(),
  starts_at timestamptz not null,
  ends_at   timestamptz not null check (ends_at > starts_at),
  reason    text not null default '' check (char_length(reason) <= 200),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id               uuid primary key default gen_random_uuid(),
  contact_id       uuid references public.crm_contacts(id) on delete set null,
  starts_at        timestamptz not null,
  ends_at          timestamptz not null check (ends_at > starts_at),
  status           text not null default 'booked' check (status in ('booked','cancelled','completed','no_show')),
  first_name       text not null default '' check (char_length(first_name) <= 80),
  last_name        text not null default '' check (char_length(last_name) <= 80),
  email            text not null check (char_length(email) <= 200),
  phone            text not null default '' check (char_length(phone) <= 40),
  goal             text not null default '' check (char_length(goal) <= 1000),
  notes            text not null default '' check (char_length(notes) <= 2000),
  source           text not null default 'website',
  utm              jsonb not null default '{}'::jsonb,
  manage_token     text not null unique,
  created_by       uuid references auth.users(id) on delete set null,
  created_at       timestamptz not null default now(),
  cancelled_at     timestamptz,
  reminder_day_at  timestamptz,
  reminder_hour_at timestamptz,
  google_event_id  text
);
-- One coach: a time can only be booked once.
create unique index if not exists bookings_one_per_time on public.bookings (starts_at) where status = 'booked';
create index if not exists bookings_starts_idx on public.bookings (starts_at);

alter table public.crm_contacts enable row level security;
alter table public.crm_contact_tags enable row level security;
alter table public.crm_activities enable row level security;
alter table public.crm_tasks enable row level security;
alter table public.booking_settings enable row level security;
alter table public.booking_availability enable row level security;
alter table public.booking_blocks enable row level security;
alter table public.bookings enable row level security;

-- ===== 20261128000037_crm_email_import_google.sql =====
-- 0037: leads import and email (permission, unsubscribe), email automations, Google Calendar link.
-- Server only (no row-level policies: every read and write goes through the server after a staff
-- check). Idempotent, safe to run twice.

-- CASL: express consent is email_consent_at (0036); implied consent ends at implied_consent_until.
alter table public.crm_contacts add column if not exists implied_consent_until timestamptz;
alter table public.crm_contacts add column if not exists unsubscribed_at timestamptz;
-- How we got permission, e.g. "Import gohighlevel.csv: they agreed to our emails".
alter table public.crm_contacts add column if not exists consent_note text check (consent_note is null or char_length(consent_note) <= 300);
-- The contact's id in the system it was imported from (Go High Level).
alter table public.crm_contacts add column if not exists external_id text check (external_id is null or char_length(external_id) <= 80);
create index if not exists crm_contacts_phone_idx on public.crm_contacts (phone) where phone is not null;
create index if not exists crm_contacts_external_idx on public.crm_contacts (external_id) where external_id is not null;
create index if not exists crm_contact_tags_tag_idx on public.crm_contact_tags (tag_id);

-- Campaign emails to leads (Admin -> Emails, "Send to: Leads").
create table if not exists public.crm_campaign_sends (
  campaign_id uuid not null references public.email_campaigns(id) on delete cascade,
  contact_id  uuid not null references public.crm_contacts(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending','sent','failed','skipped')),
  error       text,
  sent_at     timestamptz,
  primary key (campaign_id, contact_id)
);
create index if not exists crm_campaign_sends_status on public.crm_campaign_sends (campaign_id, status);

-- Email automations: when something happens to a lead, send a series of emails.
create table if not exists public.crm_automations (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 100),
  active        boolean not null default false,
  trigger_type  text not null check (trigger_type in ('tag_added','stage','new_lead','booked')),
  -- tag id for tag_added, stage key for stage, source key (or '') for new_lead.
  trigger_value text not null default '',
  -- Stop the series when the lead reaches one of these stages (e.g. client).
  stop_stages   text[] not null default '{client,lost}',
  steps         jsonb not null default '[]'::jsonb,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table if not exists public.crm_automation_runs (
  automation_id uuid not null references public.crm_automations(id) on delete cascade,
  contact_id    uuid not null references public.crm_contacts(id) on delete cascade,
  step          int not null default 0,
  next_at       timestamptz,
  status        text not null default 'active' check (status in ('active','done','stopped')),
  stop_reason   text,
  started_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (automation_id, contact_id)
);
create index if not exists crm_automation_runs_due on public.crm_automation_runs (next_at) where status = 'active';

-- Two-way Google Calendar sync for consultations (one connected calendar, row id = 1).
create table if not exists public.google_calendar_link (
  id               int primary key default 1 check (id = 1),
  email            text not null default '',
  refresh_token    text not null,           -- encrypted on the server (secret box), never readable in the database
  calendar_id      text not null default 'primary',
  block_busy       boolean not null default true,
  connected_by     uuid references auth.users(id) on delete set null,
  connected_at     timestamptz not null default now(),
  last_error       text,
  last_ok_at       timestamptz
);

alter table public.crm_campaign_sends enable row level security;
alter table public.crm_automations enable row level security;
alter table public.crm_automation_runs enable row level security;
alter table public.google_calendar_link enable row level security;

-- ===== 20261129000038_native_push.sql =====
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

-- ===== 20261130000039_email_tracking.sql =====
-- 0039: lead email tracking (clicks, opens, delivery, bounces), daily sending with a pause, and which
-- members have used the iPhone app. Server only. Idempotent, safe to run twice.

alter table public.crm_campaign_sends add column if not exists message_id text;
alter table public.crm_campaign_sends add column if not exists delivered_at timestamptz;
alter table public.crm_campaign_sends add column if not exists opened_at timestamptz;
alter table public.crm_campaign_sends add column if not exists clicked_at timestamptz;
alter table public.crm_campaign_sends add column if not exists click_count int not null default 0;
alter table public.crm_campaign_sends add column if not exists bounced_at timestamptz;
alter table public.crm_campaign_sends add column if not exists complained_at timestamptz;
create index if not exists crm_campaign_sends_message on public.crm_campaign_sends (message_id) where message_id is not null;

alter table public.email_campaigns add column if not exists paused_at timestamptz;
alter table public.email_campaigns add column if not exists paused_reason text;
-- Bounces and complaints before this moment are ignored by the automatic pause (set when resumed).
alter table public.email_campaigns add column if not exists resumed_at timestamptz;

create table if not exists public.native_app_seen (
  user_id       uuid primary key references auth.users(id) on delete cascade,
  first_seen_at timestamptz not null default now()
);
alter table public.native_app_seen enable row level security;

-- ===== 20261130000040_email_gifs.sql =====
-- 0040: pictures in emails may be animated GIFs. Storage setting only; safe to run twice.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping';
    return;
  end if;
  update storage.buckets
     set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif']
   where id = 'program-thumbnails';
end $$;

-- ===== 20261201000041_meal_item_grams.sql =====
-- CK Nutrition: the weight in grams of each food in a meal (estimated by the AI, changeable by the member).
-- Idempotent: safe to run more than once.
alter table public.meal_items add column if not exists grams numeric(7,1) check (grams between 0 and 5000);

-- ===== 20261201000042_scan_limits.sql =====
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

-- ===== 20261202000043_app_status.sql =====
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

-- ===== 20261203000044_ask_coach.sql =====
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

-- ===== 20261202000045_coach_checkins.sql =====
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

-- ===== 20261203000046_help_videos.sql =====
-- Public storage for the short how-to videos on the in-app Help page (/help).
-- Anyone can watch; only owners, admins and content managers upload. Idempotent.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping bucket setup';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('help-videos', 'help-videos', true, 20971520, array['video/mp4'])
  on conflict (id) do update set public = true, file_size_limit = 20971520, allowed_mime_types = array['video/mp4'];
  execute 'drop policy if exists "help videos: editors write" on storage.objects';
  execute $p$create policy "help videos: editors write" on storage.objects for all
    using (bucket_id = 'help-videos' and public.has_staff_role(array['owner','admin','content_manager']))
    with check (bucket_id = 'help-videos' and public.has_staff_role(array['owner','admin','content_manager']))$p$;
end $$;

-- ===== 20261204000047_billing_texts.sql =====
-- Text message when a membership payment is declined (kind 'billing'). Idempotent.
alter table public.sms_messages drop constraint if exists sms_messages_kind_check;
alter table public.sms_messages add constraint sms_messages_kind_check
  check (kind in ('welcome', 'test', 'nudge', 'billing'));

-- Meal plans are for CK Members only (owner decision 2026-12-04). Free accounts can no longer read
-- diet_plans; staff keep full access through the "meal plans: staff all" policy. Safe to repeat.
drop policy if exists "meal plans: members read published" on public.diet_plans;
create policy "meal plans: members read published" on public.diet_plans for select
  using (auth.uid() is not null and published and public.current_entitlement() <> 'free');

-- 0049 (owner decision 2026-12-04): Start Here is the only training free accounts can open.
-- Every other published training is shown to everyone in the app, locked, with
-- "Ask about member access" (including trainings for selected members only, such as the
-- Winter Challenge). Lesson content stays protected by "lessons: read when allowed".
-- Safe to repeat.

-- 1) Every training except Start Here becomes a member training.
update public.programs
   set access_level = 'member'
 where access_level = 'free'
   and title not ilike 'start here%';

-- 2) Show every published, non-hidden training and its weeks (locked), even when it is
--    for selected members only. Opening lessons still needs membership or a grant.
drop policy if exists "programs: read published" on public.programs;
create policy "programs: read published" on public.programs for select
  using ((published and access_level <> 'hidden')
         or public.has_staff_role(array['owner','admin','coach','content_manager']));

drop policy if exists "sections: read published" on public.program_sections;
create policy "sections: read published" on public.program_sections for select
  using ((published and exists (
            select 1 from public.programs p where p.id = program_id and p.published
              and p.access_level <> 'hidden'))
         or public.has_staff_role(array['owner','admin','coach','content_manager']));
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

-- ===== 20261205000051_email_studio.sql =====
-- 0051 (owner request 2026-12-05): the new Email section. Campaigns can be scheduled for a set time
-- (a draft with scheduled_for is sent by the campaigns job when the time comes), and owners can save
-- their own email templates. Server only for templates (owners and admins). Safe to repeat.
alter table public.email_campaigns add column if not exists scheduled_for timestamptz;
create index if not exists email_campaigns_scheduled on public.email_campaigns (scheduled_for)
  where status = 'draft' and scheduled_for is not null;

create table if not exists public.email_templates (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  subject     text not null default '',
  preheader   text not null default '',
  heading     text not null default '',
  body        text not null default '',
  image_path  text,
  cta_label   text not null default '',
  cta_url     text not null default '',
  created_by  uuid references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
alter table public.email_templates enable row level security;
drop policy if exists "email templates: owners all" on public.email_templates;
create policy "email templates: owners all" on public.email_templates for all
  using (public.has_staff_role(array['owner','admin']))
  with check (public.has_staff_role(array['owner','admin']));

-- ===== 20261206000052_member_kind.sql =====
-- Hand-given memberships say why they are free, so Admin can split members into paying (Stripe),
-- complimentary (studio clients, gifts: counted as members, never as revenue) and test or internal
-- accounts (not counted at all). Stripe rows leave it empty. Safe to run more than once.
alter table public.memberships
  add column if not exists manual_kind text
  check (manual_kind in ('complimentary', 'test'));

update public.memberships
  set manual_kind = 'complimentary'
  where provider = 'manual' and manual_kind is null;

-- ===== 20261206000053_cash_members.sql =====
-- Members who pay in cash or by e-transfer: given by hand, but counted as paying, with the monthly
-- amount they pay (before GST) so Admin revenue includes them. Safe to run more than once.
alter table public.memberships drop constraint if exists memberships_manual_kind_check;
alter table public.memberships
  add constraint memberships_manual_kind_check
  check (manual_kind in ('complimentary', 'paid', 'test'));
alter table public.memberships
  add column if not exists manual_monthly numeric(8, 2)
  check (manual_monthly is null or manual_monthly >= 0);

-- ===== 20261216000054_whatsapp.sql =====
-- WhatsApp Business inside Admin: the connection to Meta's WhatsApp Cloud API (one row), one
-- conversation per phone number, and every message in and out. Server only: no member or staff
-- browser session can read or write these tables (Admin reads them with the service key after
-- checking the staff role). Idempotent: safe to run more than once.

create table if not exists public.whatsapp_settings (
  id               int primary key default 1 check (id = 1),
  enabled          boolean not null default false,
  phone_number_id  text check (phone_number_id is null or phone_number_id ~ '^[0-9]{5,30}$'),
  waba_id          text check (waba_id is null or waba_id ~ '^[0-9]{5,30}$'),
  display_number   text,
  token_enc        text,
  token_hint       text,
  app_secret_enc   text,
  verify_token     text not null default replace(gen_random_uuid()::text, '-', ''),
  meta_app_id      text check (meta_app_id is null or meta_app_id ~ '^[0-9]{5,30}$'),
  signup_config_id text check (signup_config_id is null or signup_config_id ~ '^[0-9]{5,30}$'),
  coexistence      boolean not null default false,
  connected_at     timestamptz,
  last_webhook_at  timestamptz,
  last_error       text,
  updated_at       timestamptz not null default now(),
  updated_by       uuid references auth.users(id) on delete set null
);
alter table public.whatsapp_settings enable row level security;
insert into public.whatsapp_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.whatsapp_threads (
  id               uuid primary key default gen_random_uuid(),
  wa_id            text not null unique check (wa_id ~ '^[0-9]{6,20}$'),
  name             text,
  contact_id       uuid references public.crm_contacts(id) on delete set null,
  user_id          uuid references auth.users(id) on delete set null,
  status           text not null default 'open' check (status in ('open', 'done')),
  unread           int not null default 0,
  last_message_at  timestamptz not null default now(),
  last_inbound_at  timestamptz,
  last_preview     text,
  created_at       timestamptz not null default now()
);
alter table public.whatsapp_threads enable row level security;
create index if not exists whatsapp_threads_recent on public.whatsapp_threads (last_message_at desc);

create table if not exists public.whatsapp_messages (
  id              uuid primary key default gen_random_uuid(),
  thread_id       uuid not null references public.whatsapp_threads(id) on delete cascade,
  wa_message_id   text unique,
  direction       text not null check (direction in ('in', 'out')),
  -- in: the person; out: admin (typed in Admin), phone (sent from the WhatsApp Business app),
  -- template (an approved template sent from Admin).
  source          text not null default 'customer' check (source in ('customer', 'admin', 'phone', 'template')),
  kind            text not null default 'text',
  body            text not null default '',
  media_id        text,
  status          text not null default 'received'
                  check (status in ('received', 'sending', 'sent', 'delivered', 'read', 'failed')),
  error           text,
  sent_by         uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now()
);
alter table public.whatsapp_messages enable row level security;
create index if not exists whatsapp_messages_thread on public.whatsapp_messages (thread_id, created_at);

-- ===== 20261216000055_knowledge_base.sql =====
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

-- A short description and a picture for each phase, week or module of a training.
-- Shown to members above the lessons. Safe to run more than once.
alter table public.program_sections add column if not exists description text not null default '';
alter table public.program_sections add column if not exists image_path text;

-- ===== 20261221000057_profile_guard.sql =====
-- Members may edit their own profile (name, phone, units...), but not the fields CK relies on:
-- the email (it links Stripe payments and leads to the account and is where emails go) and the
-- community ban and mute. Those change only through the server or staff. A time zone must be one
-- Postgres knows, so a bad value cannot break the reminder jobs. Safe to run more than once.
create or replace function public.profiles_guard_locked() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.timezone is distinct from old.timezone
     and not exists (select 1 from pg_timezone_names where name = new.timezone) then
    raise exception 'unknown time zone';
  end if;
  if auth.uid() is not null
     and coalesce(current_setting('ck.internal', true), '') <> '1'
     and not public.has_staff_role(array['owner','admin','support','coach'])
     and (new.email is distinct from old.email
          or new.community_banned is distinct from old.community_banned
          or new.community_muted_until is distinct from old.community_muted_until) then
    raise exception 'these profile fields are managed by CK';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_locked on public.profiles;
create trigger profiles_guard_locked before update on public.profiles
  for each row execute function public.profiles_guard_locked();
