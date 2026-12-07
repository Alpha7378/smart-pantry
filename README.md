# Smart Pantry: Supabase + Netlify edition

An AI kitchen assistant for Australian households. It tracks your fridge, freezer and pantry, writes recipes from what you have, plans your week within budget, builds the shopping list, tracks nutrition and food waste.

| Piece | Runs on | What it does |
|---|---|---|
| `public/` | **Netlify** (static hosting) | The app people use. Plain HTML/CSS/JS, no build step. |
| `supabase/migrations/` | **Supabase Postgres** | 17 tables with row-level security, so every user only ever sees their own data. |
| `supabase/functions/ai/` | **Supabase Edge Function** | Calls Claude (Anthropic API) with your key, which never reaches the browser. Streams replies and caps daily use per user. |
| Supabase Auth | **Supabase** | Email + password, magic links, password reset. |
| Barcode lookup | **Open Food Facts** | Free product database, queried from each user's browser. |

> **Why Netlify as well as Supabase?** Supabase runs the database, sign-in and functions, but it doesn't host websites (it serves HTML files as plain text). Netlify hosts the front end for free.

---

## What you need

- A **Supabase** account: <https://supabase.com> (free plan works)
- A **Netlify** account: <https://netlify.com> (free plan works)
- An **Anthropic API key**: <https://console.anthropic.com> → API Keys. AI use is billed to this account.
- **Node.js 20+** on your computer, for the Supabase CLI (`npx supabase …` downloads it on demand)

Allow about 20 minutes.

---

## 1. Create the Supabase project

1. In the Supabase dashboard, click **New project**. Pick the **Sydney (ap-southeast-2)** region so data stays in Australia.
2. Save the database password somewhere safe.
3. Find the **project ref**: it's the `abcdefghijklm` part of `https://abcdefghijklm.supabase.co`, also shown under Project Settings → General.

## 2. Create the database

From this folder, in a terminal:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push
```

`db push` runs both files in `supabase/migrations/` in order. They create the tables, security policies, triggers and the reference data (categories and built-in price estimates).

*No terminal?* In the dashboard go to **SQL Editor** → **New query**. Paste `20261207000000_smart_pantry.sql` and click **Run**, then do the same with `20261207000100_reference_data.sql`.

## 3. Deploy the AI function

```bash
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-your-key-here
npx supabase functions deploy ai
```

Optional settings, all with sensible defaults:

| Secret | Default | Purpose |
|---|---|---|
| `AI_DAILY_LIMIT` | `150` | AI requests per user per day (resets at midnight UTC) |
| `CLAUDE_MODEL` | `claude-sonnet-5-5` | Recipes, meal plans, assistant, photo scans |
| `CLAUDE_MODEL_QUICK` | `claude-haiku-5-5` | Quick jobs: ingredient swaps, nutrition estimates |
| `CLAUDE_MODEL_COMPLEX` | `claude-opus-5-5` | Reserved for harder tasks |
| `ALLOWED_ORIGINS` | any | Set to your Netlify URL once you have it (step 6) |

## 4. Connect the front end

Open `public/config.js` and fill in two values from **Project Settings → API Keys**:

```js
window.SP_CONFIG = {
  supabaseUrl: 'https://YOUR_PROJECT_REF.supabase.co',
  supabaseKey: 'sb_publishable_...'   // the publishable key (or the legacy anon key)
};
```

The publishable key is designed to be public. Row-level security decides what it can reach. **Never** put the secret key or your Anthropic key in this file.

## Live deployment (current)

| Piece | Where |
|---|---|
| Website | Vercel project `smart-pantry` (team EVANSCOAPPS), production URL https://smart-pantry-three-wine.vercel.app. It redeploys automatically on every push to `main`. `vercel.json` publishes `public/` with the security headers. |
| Supabase | Project `smart-pantry` (ref `gfcybanyaqtonmvccbir`, Sydney). Migrations applied; `ai` Edge Function deployed |
| Secret to set | `ANTHROPIC_API_KEY` under Supabase → Edge Functions → Secrets |

The Netlify steps below still work if you ever want to move hosts.

## 5. Deploy to Netlify (alternative)

Pick one:

- **Drag and drop:** go to <https://app.netlify.com/drop> and drop the **`public`** folder. Security headers come with it via `public/_headers`.
- **Netlify CLI:** run `npx netlify-cli deploy --prod` from this folder. It reads `netlify.toml` and publishes `public/`.
- **From GitHub:** push this folder to a repo, then **Add new site → Import from Git**. Leave the build command empty and set the publish directory to `public`. It redeploys on every push.

Note your site address, e.g. `https://smart-pantry-abc123.netlify.app`. You can rename it under Site configuration.

## 6. Point Supabase Auth at your site

In Supabase: **Authentication → URL Configuration**

- **Site URL:** your Netlify address
- **Redirect URLs:** add your Netlify address (and `http://localhost:8888` if you test locally)

Then lock the AI function to your site:

```bash
npx supabase secrets set ALLOWED_ORIGINS=https://your-site.netlify.app
```

### Email: read this before inviting anyone

Supabase's built-in email sender is for testing only. It sends about **2 emails an hour** and only to members of your Supabase team. That's fine for trying the app with your own email. Before real people sign up, either:

- connect a real email provider under **Authentication → Emails → SMTP Settings** (Resend, Brevo, Postmark, SendGrid, …), or
- for a private test, turn off **Confirm email** under Authentication → Sign In / Providers → Email.

## 7. Check it works

1. Open your Netlify site, click **Create an account**, then confirm your email.
2. Complete onboarding and choose **Load a sample kitchen**.
3. **Discover Recipes → Generate recipes**: three recipes should appear in 20–60 seconds.
4. **AI Meal Planner → Generate plan**: it plans Monday–Thursday, then Friday–Sunday, in roughly 1–3 minutes.
5. Reload the page. Everything should still be there.

---

## Running it locally

```bash
npx supabase start              # local Postgres, Auth and functions (needs Docker)
npx supabase db reset           # applies the migrations
echo "ANTHROPIC_API_KEY=sk-ant-..." > supabase/functions/.env
npx supabase functions serve ai
# in public/config.js use the local URL and publishable key printed by `supabase start`
npx serve public -l 8888        # or any static server
```

## Tests

```bash
cd tests && npm install && npm run test:db     # schema + row-level security, in an in-memory Postgres
deno test --allow-env supabase/functions/ai/handler_test.ts   # AI function: auth, limits, validation, errors
```

The database test checks that users can't read, change or reference each other's rows. It also checks that users can't upgrade their own plan or write prices, that deleting a user removes their data, and that a slot in a meal plan can't hold two meals.

## Limits and costs

- **AI cost:** each recipe set, meal-plan half or assistant message is one Claude request billed to your Anthropic account. `AI_DAILY_LIMIT` caps each user.
- **Edge Function time limit:** 150 seconds per request on Supabase's free plan, 400 on paid plans. Week plans are split into two requests to stay well inside it.
- **Prices are estimates:** the built-in `grocery_prices` table holds typical Australian shelf prices, never shown as live. Coles, Woolworths and ALDI appear as "Not connected" until a permitted data source exists. Add rows with a new `provider` to plug one in.
- **Open Food Facts** allows about 15 product lookups per minute per person. Products a user confirms are remembered in their account.

## Not built yet

- **Stripe subscriptions:** the `subscriptions` table and plan definitions are in place, but nothing is enforced yet, as the brief asked.
- **Account deletion:** "Delete all my data" in Settings removes all of a user's data. Deleting the sign-in itself needs a small server function using the secret key.
- **Real food photos:** recipes use drawn plate illustrations. An image API could be added later.

See `docs/ARCHITECTURE.md` for the design, schema and roadmap.
