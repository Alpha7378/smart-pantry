# Smart Pantry: architecture

## 1. Overview

```
Browser (Netlify, static)                    Supabase
┌──────────────────────────────┐   HTTPS    ┌──────────────────────────────────────┐
│ index.html + modules         │──────────▶│ Auth (email/password, magic link)    │
│  data.js     constants, art  │  PostgREST │ Postgres + RLS (17 tables)            │
│  store.js    state + sync    │──────────▶│                                       │
│  runtime.js  Supabase + AI   │   SSE      │ Edge Function `ai` ──▶ Anthropic API │
│  ai.js       prompts         │──────────▶│   (key held server-side, per-user cap)│
│  views*.js   screens         │            └──────────────────────────────────────┘
│  auth.js     sign-in         │──────────▶ Open Food Facts (barcode lookups)
└──────────────────────────────┘
```

**Why it's built this way.** The front end is the same tested app as the hosted Claude version, with a thin runtime swapped in. `store.js` mirrors in-memory state to Postgres tables. `runtime.js` gives the AI layer the same `sample()` / `sample.json()` interface, backed by the edge function. With no build step, deploying is just publishing a folder.

## 2. Modules

| Module | Responsibility |
|---|---|
| `store.js` | State, Supabase sync (sends only changed rows, one write at a time per area), and the domain services: inventory, expiry, pricing, allergy guard, nutrition, plans, shopping-list generation, budget |
| `ai.js` | Prompts and post-processing: recipe generation, meal planning (split into two halves), meal regeneration, substitutions, photo recognition, product reading, assistant tools |
| `runtime.js` | Supabase client; AI client that streams server-sent events, runs page tools in a loop, downsizes photos, parses JSON tolerantly |
| `ui.js` | Modals, toasts, recipe card/detail, "mark as cooked" deduction, inventory forms |
| `views1-3.js` | Dashboard, Kitchen (+ expiry & waste, scanners), Recipes, Planner, Shopping, Budget, Nutrition, Settings, Assistant, Onboarding |
| `auth.js` | Sign in/up, magic link, password reset, session lifecycle |
| `supabase/functions/ai` | Validates request shape, counts usage via `ai_usage_bump()`, calls Claude with streaming, maps errors |

**Pricing service.** `SP.Pricing.providers` is an ordered list. The built-in provider reads `grocery_prices`. Coles, Woolworths and ALDI are registered but not connected, so they return no prices. A retailer integration fills `grocery_prices` with its own `provider` and `is_live=true`, then flips `connected`.

## 3. Database

All user tables carry `user_id`, `created_at`, `updated_at` (trigger-maintained) and an RLS policy limiting every operation to `auth.uid()`. Child tables also check that the parent row belongs to the same user.

| Table | Purpose |
|---|---|
| `users` | Profile mirror of `auth.users`. Users can change `display_name` only; `plan` is server-controlled |
| `user_preferences` | Household, diets, allergies, dislikes, budget and mode, nutrition targets, meals per day, onboarding flag, current plan, remembered barcodes |
| `subscriptions` | Stripe-ready plan state. Read-only to users |
| `inventory_categories` | Reference list (FK for inventory) |
| `inventory_items` | Kitchen stock with location, dates (use-by vs best-before), value, notes, demo flag |
| `inventory_history` | Added / used / discarded / cooked / moved / purchased / kept events. Drives food-waste tracking |
| `recipes`, `recipe_ingredients`, `saved_recipes` | Recipes (AI or assistant), their ingredients, favourites and ratings |
| `meal_plans`, `meal_plan_entries` | Weekly plans; one entry per (day, meal) slot, enforced unique |
| `shopping_lists`, `shopping_list_items` | One active list per user (partial unique index) and its items |
| `grocery_prices` | Price reference by provider; readable by all, written by admins only |
| `grocery_spend` | Actual receipts, compared with estimates |
| `nutrition_logs` | Meals eaten (from cooking, the plan or manual entry) |
| `ai_usage` | Per-user, per-day, per-kind AI call counts for caps and plan limits |

## 4. AI integration

- **Model routing:** tier `default` → Sonnet, `quick` → Haiku, `complex` → Opus. The models are set by secrets, never chosen by the browser.
- **Structured output:** prompts specify exact JSON shapes. `sample.json` asks for JSON only, parses it tolerantly, and rejects truncated replies.
- **Grounding:** every prompt includes the live inventory (soonest expiry first, past-use-by items marked DO NOT USE), preferences, strict allergies, budget and targets.
- **Allergy safety:** allergies are stated as strict in every prompt, and `SP.Guard.check` then filters every recipe, meal and substitution client-side.
- **Assistant tools:** `add_to_shopping_list`, `replace_plan_meal`, `save_recipe`, `set_weekly_budget`. They run in the browser under the user's own permissions, so the AI can't touch anything RLS wouldn't allow.
- **Honesty rules:** costs and nutrition are labelled estimates, and the app never decides food is safe because of its date.

## 5. Security

- The publishable key is in the browser. RLS blocks all cross-user access, which the PGlite test suite verifies.
- The Anthropic key exists only as a Supabase secret. The edge function requires a valid user JWT (`verify_jwt = true`), validates the request shape before spending anything, and enforces a daily cap.
- A strict Content Security Policy (`public/_headers`) allows only the site itself, Supabase, Open Food Facts and Google Fonts.
- The app sets everything from the database or the AI with `textContent`, or escapes it first.

## 6. Roadmap

| Phase | Status |
|---|---|
| 1 Setup, design system, database, auth, dashboard, inventory | Done |
| 2 AI recipes, recipe management, assistant | Done |
| 3 Weekly planner, budget engine, shopping lists | Done |
| 4 Nutrition, expiry management, waste tracking | Done |
| 5 Barcode (Open Food Facts), photo recognition | Done. Retailer price feeds wait on a permitted data source |
| 6 Subscriptions | Schema and plan definitions ready; next: Stripe Checkout + webhook function writing `subscriptions`, then enforce `SP.PLANS` limits |
| Next | Account deletion function, custom SMTP, real food imagery, PWA install/offline, cross-device realtime updates |
