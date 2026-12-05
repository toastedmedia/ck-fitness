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
