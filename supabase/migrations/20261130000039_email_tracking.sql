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
