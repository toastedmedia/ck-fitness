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
