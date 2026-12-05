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
