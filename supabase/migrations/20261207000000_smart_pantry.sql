-- =====================================================================
-- Smart Pantry — initial schema
-- Every user-owned table carries user_id and is protected by Row Level
-- Security so people can only ever read or change their own rows.
-- =====================================================================


-- ---------- helpers ----------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- reference data (readable by everyone, written only by admins) ----------
create table public.inventory_categories (
  id          smallint primary key,
  name        text not null unique,
  sort_order  smallint not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.grocery_prices (
  id          uuid primary key default gen_random_uuid(),
  keyword     text not null,
  price_aud   numeric(10,2) not null check (price_aud >= 0),
  basis       text not null check (basis in ('kg','L','pcs','pack','can','bunch')),
  provider    text not null default 'builtin',          -- 'builtin' | 'coles' | 'woolworths' | ...
  region      text not null default 'AU',
  is_live     boolean not null default false,           -- true only for prices from a real retailer feed
  observed_at date,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (provider, region, keyword)
);

-- ---------- users ----------
create table public.users (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         text,
  display_name  text not null default '',
  plan          text not null default 'free' check (plan in ('free','premium')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.user_preferences (
  user_id          uuid primary key references public.users (id) on delete cascade,
  household_size   smallint not null default 2 check (household_size between 1 and 20),
  diets            text[] not null default '{}',
  allergies        text[] not null default '{}',
  allergy_other    text not null default '',
  dislikes         text not null default '',
  weekly_budget    numeric(10,2) not null default 100 check (weekly_budget >= 0),
  budget_mode      text not null default 'balanced' check (budget_mode in ('extreme','budget','balanced','flexible','premium')),
  targets          jsonb not null default '{"calories":2000,"protein":100,"carbs":230,"fat":70,"fibre":30}',
  targets_enabled  jsonb not null default '{"calories":true,"protein":true,"carbs":false,"fat":false,"fibre":false}',
  meals_per_day    text[] not null default '{breakfast,lunch,dinner}',
  onboarded        boolean not null default false,
  current_plan_id  uuid,
  known_products   jsonb not null default '{}',   -- barcode -> product details the user confirmed
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Stripe-ready; rows are written by a service-role webhook, never by the browser.
create table public.subscriptions (
  user_id                 uuid primary key references public.users (id) on delete cascade,
  plan                    text not null default 'free' check (plan in ('free','premium')),
  status                  text not null default 'inactive',
  stripe_customer_id      text,
  stripe_subscription_id  text,
  current_period_end      timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- ---------- inventory ----------
create table public.inventory_items (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null default auth.uid() references public.users (id) on delete cascade,
  name             text not null check (length(name) between 1 and 200),
  category         text not null default 'Other' references public.inventory_categories (name) on update cascade,
  quantity         numeric(12,3) not null default 0 check (quantity >= 0),
  unit             text not null default 'pcs',
  location         text not null check (location in ('fridge','freezer','pantry')),
  purchase_date    date,
  expiry_date      date,
  date_type        text not null default 'use-by' check (date_type in ('use-by','best-before')),
  estimated_value  numeric(10,2) not null default 0 check (estimated_value >= 0),
  notes            text not null default '',
  is_demo          boolean not null default false,
  reviewed_on      date,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index inventory_items_user_expiry_idx on public.inventory_items (user_id, expiry_date);

create table public.inventory_history (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.users (id) on delete cascade,
  item_name     text not null,
  category      text,
  action        text not null check (action in ('added','used','discarded','moved','cooked','purchased','kept')),
  quantity      numeric(12,3) not null default 0,
  unit          text,
  value_aud     numeric(10,2) not null default 0,
  before_expiry boolean not null default true,
  is_demo       boolean not null default false,
  details       jsonb not null default '{}',
  occurred_on   date not null default current_date,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index inventory_history_user_date_idx on public.inventory_history (user_id, occurred_on desc);

-- ---------- recipes ----------
create table public.recipes (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references public.users (id) on delete cascade,
  name           text not null,
  description    text not null default '',
  meal_type      text not null default 'dinner',
  prep_minutes   integer not null default 0 check (prep_minutes >= 0),
  cook_minutes   integer not null default 0 check (cook_minutes >= 0),
  difficulty     text not null default 'Easy',
  servings       integer not null default 2 check (servings between 1 and 50),
  steps          jsonb not null default '[]',
  nutrition      jsonb not null default '{}',     -- per serving, estimates
  est_cost_aud   numeric(10,2) not null default 0,
  missing        text[] not null default '{}',
  storage_notes  text not null default '',
  tags           text[] not null default '{}',
  uses_expiring  text[] not null default '{}',
  ai_generated   boolean not null default true,
  cooked_count   integer not null default 0,
  last_cooked    date,
  in_plan        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index recipes_user_idx on public.recipes (user_id);

create table public.recipe_ingredients (
  id              uuid primary key default gen_random_uuid(),
  recipe_id       uuid not null references public.recipes (id) on delete cascade,
  user_id         uuid not null default auth.uid() references public.users (id) on delete cascade,
  position        smallint not null default 0,
  name            text not null,
  quantity        numeric(12,3) not null default 0,
  unit            text not null default 'pcs',
  category        text not null default 'Other',
  from_inventory  boolean not null default false,
  is_basic        boolean not null default false,
  est_cost_aud    numeric(10,2) not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id);

create table public.saved_recipes (
  user_id       uuid not null default auth.uid() references public.users (id) on delete cascade,
  recipe_id     uuid not null references public.recipes (id) on delete cascade,
  is_favourite  boolean not null default true,
  rating        smallint not null default 0 check (rating between 0 and 5),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

-- ---------- meal plans ----------
create table public.meal_plans (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references public.users (id) on delete cascade,
  name            text not null,
  week_start      date not null,
  people          smallint not null default 2 check (people between 1 and 20),
  meals           text[] not null default '{breakfast,lunch,dinner}',
  budget_aud      numeric(10,2) not null default 0,
  budget_mode     text not null default 'balanced',
  request_note    text not null default '',
  planner_notes   text not null default '',
  flagged         text[] not null default '{}',
  ai_generated    boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index meal_plans_user_week_idx on public.meal_plans (user_id, week_start desc);

alter table public.user_preferences
  add constraint user_preferences_current_plan_fk foreign key (current_plan_id) references public.meal_plans (id) on delete set null;

create table public.meal_plan_entries (
  id             uuid primary key default gen_random_uuid(),
  plan_id        uuid not null references public.meal_plans (id) on delete cascade,
  user_id        uuid not null default auth.uid() references public.users (id) on delete cascade,
  day_index      smallint not null check (day_index between 0 and 6),
  meal_type      text not null check (meal_type in ('breakfast','lunch','dinner','snack')),
  name           text not null,
  description    text not null default '',
  servings       smallint not null default 1,
  prep_minutes   integer not null default 0,
  cook_minutes   integer not null default 0,
  is_leftover    boolean not null default false,
  leftover_of    text not null default '',
  ingredients    jsonb not null default '[]',
  nutrition      jsonb not null default '{}',
  est_cost_aud   numeric(10,2) not null default 0,
  uses_expiring  text[] not null default '{}',
  recipe_id      uuid references public.recipes (id) on delete set null,
  is_manual      boolean not null default false,
  cooked         boolean not null default false,
  cooked_at      timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (plan_id, day_index, meal_type)
);

-- ---------- shopping ----------
create table public.shopping_lists (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.users (id) on delete cascade,
  name          text not null default 'Shopping list',
  plan_id       uuid references public.meal_plans (id) on delete set null,
  saved_value   numeric(10,2) not null default 0,   -- value of plan ingredients already in the kitchen
  generated_at  timestamptz,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index shopping_lists_one_active_idx on public.shopping_lists (user_id) where is_active;

create table public.shopping_list_items (
  id                uuid primary key default gen_random_uuid(),
  list_id           uuid not null references public.shopping_lists (id) on delete cascade,
  user_id           uuid not null default auth.uid() references public.users (id) on delete cascade,
  name              text not null,
  quantity          numeric(12,3) not null default 1,
  unit              text not null default 'pcs',
  category          text not null default 'Other',
  est_cost_aud      numeric(10,2) not null default 0,
  price_source      text not null default 'builtin',
  checked           boolean not null default false,
  checked_at        timestamptz,
  source            text not null default 'manual' check (source in ('plan','manual','recipe','assistant')),
  have_quantity     numeric(12,3) not null default 0,
  added_to_kitchen  boolean not null default false,
  spend_recorded    boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index shopping_list_items_list_idx on public.shopping_list_items (list_id);

-- ---------- spending, nutrition, AI usage ----------
create table public.grocery_spend (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references public.users (id) on delete cascade,
  spent_on      date not null default current_date,
  amount_aud    numeric(10,2) not null check (amount_aud >= 0),
  store         text not null default '',
  estimate_aud  numeric(10,2),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index grocery_spend_user_date_idx on public.grocery_spend (user_id, spent_on desc);

create table public.nutrition_logs (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references public.users (id) on delete cascade,
  logged_on   date not null default current_date,
  name        text not null,
  servings    numeric(6,2) not null default 1,
  calories    numeric(8,1) not null default 0,
  protein     numeric(8,1) not null default 0,
  carbs       numeric(8,1) not null default 0,
  fat         numeric(8,1) not null default 0,
  fibre       numeric(8,1) not null default 0,
  source      text not null default 'manual',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index nutrition_logs_user_date_idx on public.nutrition_logs (user_id, logged_on desc);

create table public.ai_usage (
  user_id     uuid not null references public.users (id) on delete cascade,
  usage_date  date not null default current_date,
  kind        text not null,
  calls       integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (user_id, usage_date, kind)
);

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['inventory_categories','grocery_prices','users','user_preferences','subscriptions','inventory_items',
    'inventory_history','recipes','recipe_ingredients','saved_recipes','meal_plans','meal_plan_entries','shopping_lists',
    'shopping_list_items','grocery_spend','nutrition_logs','ai_usage']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ---------- new sign-ups get a profile and preferences ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.users (id, email) values (new.id, new.email) on conflict (id) do nothing;
  insert into public.user_preferences (user_id) values (new.id) on conflict (user_id) do nothing;
  insert into public.subscriptions (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- AI usage counter (called by the ai edge function as the signed-in user) ----------
create or replace function public.ai_usage_bump(p_kind text)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'not signed in'; end if;
  insert into public.ai_usage (user_id, usage_date, kind, calls) values (uid, current_date, left(p_kind, 32), 1)
  on conflict (user_id, usage_date, kind) do update set calls = public.ai_usage.calls + 1
  returning calls into n;
  return (select coalesce(sum(calls), 0) from public.ai_usage where user_id = uid and usage_date = current_date);
end $$;
revoke all on function public.ai_usage_bump(text) from public, anon;
grant execute on function public.ai_usage_bump(text) to authenticated;

-- =====================================================================
-- Row Level Security
-- =====================================================================
alter table public.inventory_categories enable row level security;
alter table public.grocery_prices       enable row level security;
create policy "reference data is readable" on public.inventory_categories for select using (true);
create policy "reference data is readable" on public.grocery_prices       for select using (true);

alter table public.users enable row level security;
create policy "read own user row"   on public.users for select to authenticated using (id = (select auth.uid()));
create policy "update own user row" on public.users for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

alter table public.subscriptions enable row level security;
create policy "read own subscription" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));

alter table public.ai_usage enable row level security;
create policy "read own ai usage" on public.ai_usage for select to authenticated using (user_id = (select auth.uid()));

-- Tables a user fully owns: read, insert, update, delete only their own rows.
do $$
declare t text;
begin
  foreach t in array array['user_preferences','inventory_items','inventory_history','recipes','saved_recipes','meal_plans',
    'shopping_lists','grocery_spend','nutrition_logs']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "own rows" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Child tables: the row and its parent must both belong to the user.
alter table public.recipe_ingredients enable row level security;
create policy "own rows" on public.recipe_ingredients for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = (select auth.uid())));

alter table public.meal_plan_entries enable row level security;
create policy "own rows" on public.meal_plan_entries for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.meal_plans p where p.id = plan_id and p.user_id = (select auth.uid())));

alter table public.shopping_list_items enable row level security;
create policy "own rows" on public.shopping_list_items for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.shopping_lists l where l.id = list_id and l.user_id = (select auth.uid())));

-- saved_recipes must point at the user's own recipe
drop policy "own rows" on public.saved_recipes;
create policy "own rows" on public.saved_recipes for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and exists (select 1 from public.recipes r where r.id = recipe_id and r.user_id = (select auth.uid())));

-- user_preferences.current_plan_id must be the user's own plan
drop policy "own rows" on public.user_preferences;
create policy "own rows" on public.user_preferences for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (current_plan_id is null or exists (select 1 from public.meal_plans p where p.id = current_plan_id and p.user_id = (select auth.uid()))));

-- ---------- privileges ----------
-- Supabase grants every role full access to new tables by default; start from nothing and grant only what the app needs.
revoke all on all tables in schema public from anon, authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
grant select on public.inventory_categories, public.grocery_prices to anon, authenticated;
grant select, insert, update, delete on
  public.user_preferences, public.inventory_items, public.inventory_history, public.recipes, public.recipe_ingredients,
  public.saved_recipes, public.meal_plans, public.meal_plan_entries, public.shopping_lists, public.shopping_list_items,
  public.grocery_spend, public.nutrition_logs to authenticated;
grant select, update (display_name) on public.users to authenticated;
grant select on public.subscriptions, public.ai_usage to authenticated;
