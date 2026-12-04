-- Text message when a membership payment is declined (kind 'billing'). Idempotent.
alter table public.sms_messages drop constraint if exists sms_messages_kind_check;
alter table public.sms_messages add constraint sms_messages_kind_check
  check (kind in ('welcome', 'test', 'nudge', 'billing'));
