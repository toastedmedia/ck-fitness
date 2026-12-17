-- A short description and a picture for each phase, week or module of a training.
-- Shown to members above the lessons. Safe to run more than once.
alter table public.program_sections add column if not exists description text not null default '';
alter table public.program_sections add column if not exists image_path text;
