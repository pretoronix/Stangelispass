# Staging Supabase project — runbook

Staging is the Supabase project **`stangelispass-review`** (ref
`cdammfuhxdffurhinmft`). Production is `rsduijvlwlyspilrjalm`.

## Purpose

- **App Store screenshots**: a simulator build talks to staging, which holds
  the demo data from `store-listing-copy.md` §7 (5 members, beers 4/3/3/2/2,
  comments, one past round, badges). Nothing fake lands in production.
- **TestFlight / feature testing** of the hardened backend (anonymous auth,
  RLS, IAP ledger, reports/blocks) before or next to production.
- **Not App Review.** The reviewer uses the production build against the
  production backend (decided; see `app-store-todo.md` §7/§8 and
  `store-listing-copy.md` §8). Never submit a build that points at staging.

Files:

| File | What |
| --- | --- |
| `app/scripts/push-staging.sh` | migrations → staging, optional `--seed`, optional `--with-functions` |
| `app/scripts/seed-staging.sql` | screenshot demo data, re-runnable (= reset), refuses unless `app.env=staging` |
| `app/scripts/verify-migrations-local.sh` | local proof: all migrations + DB tests + seed twice + `supabase/tests/seed/` assertions |

## One-time setup

All commands from `app/`. Get the values from the staging dashboard
(Settings → Database / Dashboard → Connect). Don't paste them into files.

```bash
export SUPABASE_STAGING_REF=cdammfuhxdffurhinmft
export SUPABASE_STAGING_DB_PASSWORD='…'          # staging DB password
# Only if the direct host db.<ref>.supabase.co is not reachable (IPv4-only network):
# export SUPABASE_STAGING_DB_HOST=aws-0-<region>.pooler.supabase.com
# export SUPABASE_STAGING_DB_USER=postgres.cdammfuhxdffurhinmft
```

1. **Anonymous Sign-Ins on** — staging dashboard → Authentication → Sign In /
   Providers → "Allow anonymous sign-ins". Without it every client write fails
   after the migrations (reads keep working), and `claim_profile` can't run.
2. **Check the migration history** (read-only):

   ```bash
   ./scripts/push-staging.sh --dry-run
   ```

   It prints `supabase migration list` (Local vs Remote) and what `db push`
   would apply. Expected cases:
   - **Remote column filled up to `20260215194500`** → the push applies
     `20261219000100` … `20261219002100`. Go on.
   - **Remote has `017`/`018`/`019`** (staging got the files before they were
     renamed) → `db push` refuses because of remote-only versions. Mark them as
     reverted, then push; the renamed files are idempotent and re-apply cleanly:
     `supabase migration repair --status reverted 017 018 019 --db-url "postgresql://…"`.
   - **Remote empty but tables exist** (schema made by hand) → do *not* push as
     is: it would replay `001`…`20260215194500`, and
     `20260212001334_create_comments.sql` starts with `DROP TABLE comments`.
     Staging has no data worth keeping, so the cleanest fix is a full reset:
     `supabase db reset --db-url "postgresql://…"` (drops and re-applies all
     migrations — **only ever with the staging URL**). Or mark the old versions
     `--status applied` with `migration repair`.
   - **Remote empty, no tables** → the push applies everything from `000`.
3. **Push migrations + demo data + IAP function**:

   ```bash
   supabase login                                   # once, for --with-functions
   ./scripts/push-staging.sh --yes --seed --with-functions
   ```

4. **IAP function env (sandbox only)** — staging should never credit a real
   purchase:

   ```bash
   supabase secrets set --project-ref "$SUPABASE_STAGING_REF" APPLE_IAP_ALLOWED_ENVIRONMENTS=Sandbox
   ```

   Simulator purchases (StoreKit config / Xcode environment) are signed by
   Xcode, not Apple, and fail verification by design; real sandbox purchases
   need a device with a Sandbox Apple Account (`app-store-todo.md` §8).
5. **Clean member list** — migration `001_init.sql` creates a placeholder
   member `Admin`. It would show up in the member grid. On staging, delete it
   in the SQL editor if you don't need it:
   `DELETE FROM public.users WHERE name = 'Admin';`
   Check that `SELECT name FROM public.users;` returns only the five seeded
   members (plus anything you created on purpose).

### Seed without the script (SQL editor)

Open the **staging** project's SQL editor, paste `SET app.env = 'staging';`
as the first line, then the contents of `app/scripts/seed-staging.sql`, run.
Without that first line it stops with `refusing: set app.env=staging`.

The editor runs as `postgres`. The privilege guard trigger on `users`
(`guard_user_privilege_columns`) only rewrites protected columns for the
client roles `anon`/`authenticated`, so `is_admin`, credits etc. are stored as
seeded. All seeded profiles have `owner_auth_id = NULL` (unclaimed) and are
therefore invisible to the simulator: a device sees only its own profiles and the
people in its rounds. Start the app once so that it signs in, then assign the
members to that newest anonymous identity (**staging only**):

```sql
UPDATE public.users
   SET owner_auth_id = (SELECT id FROM auth.users WHERE is_anonymous ORDER BY created_at DESC LIMIT 1)
 WHERE id::text LIKE '5eed0000-%';
```

Restart the app and select **Lena** in Settings → "Switch Member": she organizes the
round.

## Point a simulator build at staging

`EXPO_PUBLIC_*` values are inlined when the JS bundle is built. Expo reads
`app/.env` (production values) but never overrides variables already set in
the shell, so export the staging ones before building. Anon key: staging
dashboard → Settings → API (publishable/anon key — not the service role key).

```bash
cd app
export EXPO_PUBLIC_SUPABASE_URL=https://cdammfuhxdffurhinmft.supabase.co
export EXPO_PUBLIC_SUPABASE_ANON_KEY='…'          # staging anon key
./scripts/sim-build.sh                            # takes both from the env
# without sim-build.sh: npx expo run:ios --configuration Release
```

Check before shooting: the Home screen shows the round with Lena 4 / Jonas 3 /
Mira 3 / Fabi 2 / Timo 2. If you see production data, the bundle was built
without the env vars (clear the Metro cache and rebuild).

Then follow the screenshot checklist in `store-listing-copy.md` §7
("Aufnahme-Anleitung"). Data timestamps are relative to the moment the seed
ran ("round started ~3 h ago"), so seed right before the session.

TestFlight against staging needs a store-distribution build with the staging
env (e.g. EAS environment `preview` + its own build profile). The repo has no
such profile yet; until there is one, TestFlight builds use production as in
`app-store-todo.md` §8.

## Reset

- **Demo data back to the screenshot state**: re-run the seed
  (`./scripts/push-staging.sh --yes --seed`, or the SQL editor steps). It
  deletes and recreates the two seeded rounds (including beers/comments the
  simulator added to them), resets the five members (unclaimed again; repeat
  the `UPDATE` above), and makes the seeded round the only
  active one.
- **Remove the demo data**: uncomment the cleanup block at the end of
  `seed-staging.sql` (deletes only the `5eed0000-…` rows) and run it with
  `SET app.env = 'staging';` first.
- **Whole database**: `supabase db reset --db-url "postgresql://…staging…"`,
  then `./scripts/push-staging.sh --yes --seed`.

## Warnings

- **Promo codes and lifetime-pass codes created on staging only exist in the
  staging database.** They do not work in the App Store / TestFlight build that
  talks to production (and production codes don't work in a staging build).
  Never hand a staging code to the App Review team or to real users.
- The same applies to purchases: a sandbox purchase made in a staging build
  credits the staging profile only.
- Never run `push-staging.sh` with production values; it refuses the
  production ref, but a wrong password/host is still on you. It never runs
  `supabase link`, so the project `app/supabase` is linked to stays unchanged.
- Never ship a build with the staging URL. Production builds take their env
  from EAS (`app-store-todo.md` §5).
