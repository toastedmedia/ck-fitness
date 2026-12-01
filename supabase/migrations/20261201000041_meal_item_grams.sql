-- CK Nutrition: the weight in grams of each food in a meal (estimated by the AI, changeable by the member).
-- Idempotent: safe to run more than once.
alter table public.meal_items add column if not exists grams numeric(7,1) check (grams between 0 and 5000);
