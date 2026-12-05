-- Meal plans are for CK Members only (owner decision 2026-12-04). Free accounts can no longer read
-- diet_plans; staff keep full access through the "meal plans: staff all" policy. Safe to repeat.
drop policy if exists "meal plans: members read published" on public.diet_plans;
create policy "meal plans: members read published" on public.diet_plans for select
  using (auth.uid() is not null and published and public.current_entitlement() <> 'free');
