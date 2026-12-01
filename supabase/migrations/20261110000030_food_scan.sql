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
