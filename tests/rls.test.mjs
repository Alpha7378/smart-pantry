import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';
const db = new PGlite();
const q = (s, p) => db.query(s, p);
const ex = s => db.exec(s);
// Minimal stand-in for Supabase's auth schema and roles
await ex(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
grant usage on schema public to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated;
-- mimic Supabase's default privileges so the test catches over-broad grants
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
`);
for (const f of fs.readdirSync(new URL('../supabase/migrations', import.meta.url).pathname).sort()) {
  await ex(fs.readFileSync(new URL('../supabase/migrations/'+f, import.meta.url).pathname,'utf8')); console.log('applied', f);
}
const A='11111111-1111-1111-1111-111111111111', B='22222222-2222-2222-2222-222222222222';
await ex(`insert into auth.users values ('${A}','a@x.com'),('${B}','b@x.com')`);
console.log('profiles created:', (await q('select count(*)::int n from public.users')).rows[0].n, (await q('select count(*)::int n from public.user_preferences')).rows[0].n);
const as = async (uid, sql, params) => { await ex(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);`); try { return await q(sql, params); } finally { await ex('reset role'); } };
const tryAs = async (label, uid, sql) => { try { const r = await as(uid, sql); console.log('OK  ', label, r.rows?.length ?? '', JSON.stringify(r.rows?.[0] ?? '')); } catch (e) { console.log('DENY', label, '-', e.message.split('\n')[0]); } };
await tryAs('A inserts item', A, `insert into public.inventory_items (name, category, quantity, unit, location) values ('Milk','Dairy',2,'L','fridge') returning id, user_id`);
await tryAs('B sees A items (expect 0 rows)', B, `select * from public.inventory_items`);
await tryAs('A sees own items', A, `select name from public.inventory_items`);
await tryAs('B inserts row claiming A (expect deny)', B, `insert into public.inventory_items (user_id, name, location) values ('${A}','Hack','fridge')`);
await tryAs('B updates A rows (expect 0 changed)', B, `update public.inventory_items set name='x' returning id`);
await tryAs('bad category (expect FK error)', A, `insert into public.inventory_items (name, category, location) values ('X','Snacks','fridge')`);
await tryAs('A creates recipe', A, `insert into public.recipes (id, name) values ('aaaaaaaa-0000-0000-0000-000000000001','Fried rice') returning id`);
await tryAs('B adds ingredient to A recipe (expect deny)', B, `insert into public.recipe_ingredients (recipe_id, name) values ('aaaaaaaa-0000-0000-0000-000000000001','Peanuts')`);
await tryAs('A adds ingredient', A, `insert into public.recipe_ingredients (recipe_id, name, quantity, unit) values ('aaaaaaaa-0000-0000-0000-000000000001','Rice',200,'g') returning name`);
await tryAs('B saves A recipe (expect deny)', B, `insert into public.saved_recipes (recipe_id) values ('aaaaaaaa-0000-0000-0000-000000000001')`);
await tryAs('A saves + rates', A, `insert into public.saved_recipes (recipe_id, rating) values ('aaaaaaaa-0000-0000-0000-000000000001', 4) returning rating`);
await tryAs('A creates plan', A, `insert into public.meal_plans (id, name, week_start) values ('bbbbbbbb-0000-0000-0000-000000000001','Week','2026-12-07') returning id`);
await tryAs('A plan entry', A, `insert into public.meal_plan_entries (plan_id, day_index, meal_type, name) values ('bbbbbbbb-0000-0000-0000-000000000001',0,'dinner','Stir-fry') returning name`);
await tryAs('duplicate slot (expect unique error)', A, `insert into public.meal_plan_entries (plan_id, day_index, meal_type, name) values ('bbbbbbbb-0000-0000-0000-000000000001',0,'dinner','Again')`);
await tryAs('B points prefs at A plan (expect deny)', B, `update public.user_preferences set current_plan_id='bbbbbbbb-0000-0000-0000-000000000001' returning user_id`);
await tryAs('A sets current plan', A, `update public.user_preferences set current_plan_id='bbbbbbbb-0000-0000-0000-000000000001', weekly_budget=75 returning weekly_budget`);
await tryAs('A shopping list', A, `insert into public.shopping_lists (id) values ('cccccccc-0000-0000-0000-000000000001') returning id`);
await tryAs('A second active list (expect unique error)', A, `insert into public.shopping_lists (is_active) values (true)`);
await tryAs('A list item', A, `insert into public.shopping_list_items (list_id, name, source) values ('cccccccc-0000-0000-0000-000000000001','Garlic','plan') returning name`);
await tryAs('A spend + nutrition + history', A, `with a as (insert into public.grocery_spend (amount_aud, store) values (23.5,'Woolies') returning 1), b as (insert into public.nutrition_logs (name, calories) values ('Toast',350) returning 1) insert into public.inventory_history (item_name, action, quantity) values ('Milk','used',1) returning action`);
await tryAs('A changes own plan tier (expect deny)', A, `update public.users set plan='premium' returning plan`);
await tryAs('A changes display name', A, `update public.users set display_name='Sam' returning display_name`);
await tryAs('A writes subscription (expect deny)', A, `update public.subscriptions set plan='premium' returning plan`);
await tryAs('A bumps AI usage', A, `select public.ai_usage_bump('recipes') n`);
await tryAs('A bumps AI usage again', A, `select public.ai_usage_bump('plan') n`);
await tryAs('B reads A usage (expect 0)', B, `select * from public.ai_usage`);
await tryAs('reads prices', B, `select count(*)::int n from public.grocery_prices`);
await tryAs('B writes prices (expect deny)', B, `insert into public.grocery_prices (keyword, price_aud, basis) values ('x',1,'kg')`);
await ex(`set role anon; select set_config('request.jwt.claim.sub','',false);`);
try { const r = await q('select * from public.inventory_items'); console.log('anon items', r.rows.length); } catch(e) { console.log('DENY anon read items -', e.message.split('\n')[0]); }
await ex('reset role');
// cascade on user delete
await ex(`delete from auth.users where id='${A}'`);
console.log('after deleting A: items', (await q('select count(*)::int n from public.inventory_items')).rows[0].n, 'recipes', (await q('select count(*)::int n from public.recipes')).rows[0].n);
const t0 = (await q(`select updated_at from public.users where id='${B}'`)).rows[0].updated_at; await new Promise(r=>setTimeout(r,20));
await ex(`update public.users set display_name='B' where id='${B}'`); const t1=(await q(`select updated_at from public.users where id='${B}'`)).rows[0].updated_at;
console.log('updated_at trigger works:', +t1 > +t0 || 'same-tx-now');
