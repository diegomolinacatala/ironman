-- Alimentación (docs/ARCHITECTURE.md §36).
--
-- 1. nutrition_logs: `needs_review` (saved by itself from a photo the AI was not sure about) and
--    `recipe_id` (logged from a recipe of the app's catalogue).
-- 2. nutrition_profiles: weight, diet, allergens and foods the athlete does not eat. A table of its own,
--    apart from profiles, so nothing social can ever select it.
-- 3. meal_plans: the menu of one week and what is already bought.
--
-- Own rows only; friends never see any of it. The edge functions (coach, MCP) read with the service
-- role and answer without this data when the migration is missing.

alter table public.nutrition_logs add column if not exists needs_review boolean not null default false;
alter table public.nutrition_logs add column if not exists recipe_id text
  check (recipe_id is null or recipe_id ~ '^[a-z0-9-]{1,80}$');

create table if not exists public.nutrition_profiles (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  weight_kg numeric(4, 1) check (weight_kg is null or weight_kg between 35 and 200),
  diet text not null default 'omnivore' check (diet in ('omnivore', 'pescatarian', 'vegetarian', 'vegan')),
  allergens text[] not null default '{}' check (
    allergens <@ array[
      'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soy', 'milk',
      'nuts', 'celery', 'mustard', 'sesame', 'sulphites', 'lupin', 'molluscs'
    ]::text[]
  ),
  dislikes text[] not null default '{}' check (cardinality(dislikes) <= 30 and octet_length(array_to_string(dislikes, ',')) <= 4000),
  servings smallint not null default 1 check (servings between 1 and 8),
  updated_at timestamptz not null default now()
);

create table if not exists public.meal_plans (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  week_start date not null check (extract(isodow from week_start) = 1),
  meals jsonb not null default '[]' check (
    jsonb_typeof(meals) = 'array' and jsonb_array_length(meals) <= 28 and octet_length(meals::text) <= 8192
  ),
  levels jsonb not null default '{}' check (jsonb_typeof(levels) = 'object' and octet_length(levels::text) <= 1024),
  bought jsonb not null default '{}' check (jsonb_typeof(bought) = 'object' and octet_length(bought::text) <= 16384),
  updated_at timestamptz not null default now(),
  primary key (user_id, week_start)
);

do $$
declare
  t text;
begin
  foreach t in array array['nutrition_profiles', 'meal_plans'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_set_updated_at', t);
    execute format('create trigger %I before update on public.%I for each row execute function private.set_updated_at()', t || '_set_updated_at', t);
    execute format('drop trigger if exists %I on public.%I', t || '_keep_owner', t);
    execute format('create trigger %I before update of user_id on public.%I for each row execute function private.keep_owner()', t || '_keep_owner', t);

    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);

    execute format('drop policy if exists %I on public.%I', t || '_own', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t || '_own', t
    );
  end loop;
end;
$$;
