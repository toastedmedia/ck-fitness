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
