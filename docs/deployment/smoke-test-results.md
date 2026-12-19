# Migration review & post-migration smoke test (todo step 4)

Status: **analysis only — nothing has been pushed.** Prepared 2026-12-19 against
`main` @ `a65b9e0`. The production DB has not been touched. Apply the migrations
only after the owner approves (see "Approval needed" at the end).

> **Update 2026-12-19 (branch `fix/supabase-auth-hardening`)** — the findings
> below were addressed:
> - 017/018/019 were renamed to `20261219000100_rls_hardening.sql`,
>   `20261219000200_delete_user_account.sql`, `20261219000300_hat_trick_no_speed.sql`
>   (sort after the live `20260215194500`; `--include-all` is no longer needed and a
>   fresh DB applies cleanly).
> - New: `20261219000400_profile_ownership.sql`, `20261219000500_rpc_caller_verification.sql`,
>   `20261219000600_rls_owner_policies.sql` — Supabase Anonymous Sign-Ins, profile
>   ownership via `users.owner_auth_id`, every RPC checks `auth.uid()`, no RPC is
>   executable by `anon`, `grant_event_credits` is service_role only, `notifications`
>   is locked, clients cannot change `is_admin`/`subscription_tier`/credits.
>   Design: `docs/architecture/adr-0001-anonymous-auth-profile-ownership.md`.
> - The guard trigger from 017 was SECURITY DEFINER, so `current_user` was never a
>   client role and it guarded nothing; replaced in `…0400`.
> - Verified locally (no Docker): `app/scripts/verify-migrations-local.sh` applies all
>   migrations to a fresh Postgres 15, re-applies the 2026-12 set, and runs
>   `app/supabase/tests/database/*.test.sql` (60 assertions, all passing).
> - **Before pushing:** enable Anonymous Sign-Ins in the dashboard, rotate the DB
>   password, then follow the updated checklist in (b). Sections (a), (c), (d) below
>   are the original review and still describe 017–019 by their old numbers.

Scope: `app/supabase/migrations/20261219000100_rls_hardening.sql`,
`20261219000200_delete_user_account.sql`, `20261219000300_hat_trick_no_speed.sql`, the earlier
migrations they depend on, and `app/scripts/push-migrations.sh`.

---

## (a) Migration review

### 20261219000100_rls_hardening.sql

What it changes:

| Area | Change |
|---|---|
| `device_tokens` | `ENABLE ROW LEVEL SECURITY`; drops policies `"Public Access"`, `"Allow all"`, `"device_tokens_public"` (all `IF EXISTS`); `REVOKE ALL` from `anon`, `authenticated`. Adds `UNIQUE (user_id, token)` as `device_tokens_user_token_unique` if that constraint name is missing — **first deletes duplicate `(user_id, token)` rows** (keeps the physically last one). |
| Push RPCs | New `SECURITY DEFINER` fns `register_device_token(uuid,text,text)`, `unregister_device_token(uuid,text)`; `EXECUTE` granted to `anon`, `authenticated`. |
| Codes | Drops `"Public Access"` on `lifetime_pass_codes` and `promo_codes`; `REVOKE ALL` from `anon`, `authenticated`. New `SECURITY DEFINER` RPCs: `redeem_lifetime_pass_code`, `redeem_promo_code`, `create_lifetime_pass_code`, `create_promo_code`, `list_lifetime_pass_codes`, `list_promo_codes` (create/list require `p_created_by` to be an admin). |
| `users` | New trigger fn `guard_user_privilege_columns()` + `BEFORE INSERT OR UPDATE` trigger `guard_user_privilege_columns_trg`. For `anon`/`authenticated` only: on INSERT forces `is_admin` (true only if `users` is empty), resets lifetime/paid-credit columns, blocks `subscription_tier = 'lifetime'`; on UPDATE copies `is_admin`, `lifetime_pass*`, `paid_event_credits_*` from `OLD` (silently ignores client changes). |
| Credits | New RPCs `consume_event_credit(uuid,text)`, `grant_event_credits(uuid,text,int)`. |
| `api.*` views | If schema `api` exists: `ALTER VIEW api.<each> SET (security_invoker = on)` (needs PG ≥ 15; project is on PG 17.6 per `app/supabase/.temp/postgres-version`). |

Columns/tables it relies on (all from earlier migrations): `users.is_admin`,
`subscription_tier` (`001`), `lifetime_pass`, `lifetime_pass_granted_at`,
`lifetime_pass_code` + table `lifetime_pass_codes` (`20260213090000`),
`free_event_credits`, `paid_event_credits_day/_weekend` + table `promo_codes`
(`20260215194500`), `device_tokens` (`008` and/or `20260211235830`).

Failure risks on existing production data:

1. **Ordering vs. timestamped migrations (most likely failure).** The CLI orders
   migrations by filename version. `017`/`018`/`019` sort *before*
   `20260211235830 … 20260215194500`. If production's history already records
   those timestamped migrations (expected, since `promo_codes` etc. are live),
   `supabase db push` refuses with "Found local migration files to be inserted
   before the last migration on remote database" and needs `--include-all`.
   On a **fresh** DB (local `supabase db reset`, preview branch) `017` runs
   before `lifetime_pass_codes`/`promo_codes` exist and fails:
   `DROP POLICY IF EXISTS … ON public.lifetime_pass_codes` raises
   `relation "public.lifetime_pass_codes" does not exist` (the `IF EXISTS` only
   covers the policy, not the table), and `RETURNS SETOF public.lifetime_pass_codes`
   cannot be created. Fix option: rename to timestamps after `20260215194500`
   (e.g. `20261219000100_rls_hardening.sql`, `…0200_delete_user_account.sql`,
   `…0300_hat_trick_no_speed.sql`) — not done here, needs a decision.
2. **`--include-all` re-runs anything missing from remote history.** If any of
   `000`–`016` or the timestamped files were applied by hand (SQL editor) and are
   not in `supabase_migrations.schema_migrations`, `--include-all` replays them.
   Dangerous ones: `001_init.sql` ends with
   `INSERT INTO users (name,is_admin,…) VALUES ('Admin',true,'craft') ON CONFLICT (name) DO UPDATE SET is_admin = true …`
   (re-creates/re-promotes an "Admin" user) and `20260212001334_create_comments.sql`
   starts with `DROP TABLE IF EXISTS comments CASCADE` (**wipes all comments**).
   → Run `supabase migration list` first; only proceed if the "Remote" column
   is filled for everything except 017/018/019. Otherwise mark those as applied
   with `supabase migration repair --status applied <version>` (this writes to
   the history table — needs approval too).
3. **Function name clashes.** No earlier repo migration defines any of the new
   function names, so `CREATE OR REPLACE` is safe *unless* someone created a
   function with the same name and a different return type by hand
   (`cannot change return type of existing function`). Pre-check query Q0 below.
4. **Unique constraint on `device_tokens`.** Only destructive step: duplicates are
   deleted before `ADD CONSTRAINT`. If the table came from `20260211235830` it
   already has `UNIQUE (user_id, token)` (auto-named `device_tokens_user_id_token_key`),
   so no rows are deleted and a second, redundant unique index is added
   (harmless). `ADD CONSTRAINT` briefly takes an ACCESS EXCLUSIVE lock — small table.
5. **No NOT NULL / CHECK additions on populated tables.** None.
6. **Behaviour change for old clients.** Builds older than the 017-aware client
   (anything reading `promo_codes`/`lifetime_pass_codes`/`device_tokens`
   directly or updating credit columns) will get permission errors or have their
   writes silently ignored. Edge functions use `SUPABASE_SERVICE_ROLE_KEY`, so
   they are unaffected by the `REVOKE`s and the trigger.
7. **Idempotency:** safe to re-run. All drops are `IF EXISTS`, constraint add is
   guarded, functions are `CREATE OR REPLACE`, trigger is drop+create, `ALTER VIEW`
   is repeatable. (Constraint guard checks `pg_constraint.conname` without schema —
   fine for this project.)

### 20261219000200_delete_user_account.sql

What it changes: one new `SECURITY DEFINER` fn `delete_user_account(uuid)`,
`EXECUTE` to `anon`, `authenticated`. Deletes device tokens and notifications for
the user, nulls `beers.added_by`, `events.created_by`, `events.current_leader`,
`beer_stamps.issued_by/consumed_by`, `event_memberships.invited_by`,
`lifetime_pass_codes/promo_codes.redeemed_by/created_by`; deletes
`event_leader_state` / `event_leader_snapshots` rows; then deletes the `users`
row (cascades: beers, achievements, wall_of_fame, toasts, beer_stamps, comments,
event_game_stats, event_memberships). Optional tables/columns are guarded with
`EXISTS` checks.

Failure risks: no schema change, nothing touches existing data at migration
time. Runtime dependency on `notifications.target_user` (`011`/`015`) — the
column is referenced unguarded, so the fn fails at call time if it is missing
(check Q5). **Idempotent** (`CREATE OR REPLACE`; fn itself also idempotent).
Depends on 017 only logically (nothing in 018 requires 017 objects).

### 20261219000300_hat_trick_no_speed.sql

What it changes: `CREATE OR REPLACE FUNCTION public.award_achievements()`
(same signature, `RETURNS trigger`, so it rebinds transparently to trigger
`award_achievements_on_insert` from `005`). Hat Trick now = ≥ 3 beers by the user
in the same event, no time window. Other badges unchanged. Existing
`achievements` rows untouched.

Failure risks: none known. Requires `achievements` table and `005`'s trigger.
**Idempotent.** (Minor: fn is `SECURITY DEFINER` without `SET search_path`, same
as `005`/`006`.)

### app/scripts/push-migrations.sh — do not use as-is

- **It hardcodes `PROJECT_REF` and the production `DB_PASSWORD` in plain text,
  and the file is tracked in git (2 commits).** Treat the DB password as leaked:
  rotate it in the Supabase dashboard (Settings → Database) and remove the
  literal from the script (read from env instead). Value intentionally not
  reproduced here.
- Step 3 uses interactive `read -p` → not usable from an agent/CI.
- Step 2/4 run `supabase db diff --linked`, which needs Docker (shadow DB) and
  is slow; step 4 greps for `beer_price` (stale check from migration `014`).
- It runs `supabase db push --linked` **without `--include-all`**, so it will
  hit the ordering error from risk 1 above.

### Supabase CLI status (read-only check, this run)

- `/opt/homebrew/bin/supabase` → Homebrew `supabase 2.105.0` (from the symlink;
  `app/supabase/.temp/cli-latest` says `v2.75.0`).
- `supabase --version` was **killed by the OS (`Killed: 9`, exit 137)** both
  inside and outside the sandbox, so `supabase migration list` could not be run.
  Likely a broken/quarantined binary → `brew reinstall supabase` (or
  `npx supabase@latest …`).
- Project appears linked (`app/supabase/.temp/project-ref` present). No
  `~/.supabase` dir (access token may be in the keychain, or not logged in).
- Pending migrations: **unknown** until the user runs the list command below.

---

## (b) Pre-push checklist

Run from `app/`. Do not use `./scripts/push-migrations.sh`.

- [ ] **Backup confirmed:** Supabase dashboard → Database → Backups → a backup
      newer than today exists (or take one / download `supabase db dump`).
      Note timestamp here: `__________`
- [ ] Supabase CLI works: `supabase --version` prints a version (fix with
      `brew reinstall supabase` if it is killed).
- [ ] Logged in & linked:
      `supabase login` (once) and, if needed,
      `supabase link --project-ref "$SUPABASE_PROJECT_REF"`.
- [ ] DB password available in the env, not in a file:
      `export SUPABASE_DB_PASSWORD='…'` (rotated value — see above).
- [ ] Read-only status:
      ```bash
      cd app
      supabase migration list --linked
      ```
      Expected: every version up to `20260215194500` shows both Local and
      Remote; only `20261219000100` … `20261219000600` are Local-only. If anything else is
      Local-only → STOP (see risk 2).
- [ ] Optional pre-check: run query **Q0** (function clashes) in the SQL editor.
- [ ] Dry run (supported by CLI 2.x):
      ```bash
      ./scripts/push-migrations.sh --dry-run   # needs SUPABASE_PROJECT_REF + SUPABASE_DB_PASSWORD
      ```
      Must list exactly the six `20261219000100` … `20261219000600` files, in order.
- [ ] Apply (non-interactive, **requires approval**):
      ```bash
      ./scripts/push-migrations.sh --yes
      ```
      (No `--include-all`: the files now sort after the live migrations.)
- [ ] `supabase migration list --linked` again → all six `20261219…` versions now Remote.
- [ ] Run verification queries Q1–Q5 (section d), then the smoke test (section c).

Rollback: there are no down-migrations. Restore from the backup taken above, or
re-create the dropped `"Public Access"` policies manually.

---

## (c) Smoke test (real build against the migrated DB)

Note on case 1: `001_init.sql` seeds an `Admin` user, and production already has
users, so "first profile becomes admin" can only be tested on an **empty** DB
(local `supabase start` + truncated `users`, or a preview branch). On
production, verify instead that the existing admin is unchanged.

| # | Case | Steps | Expected | Result |
|---|---|---|---|---|
| 1 | First profile becomes admin | On an empty DB: fresh install → create profile. Check `select name, is_admin from users;` | Exactly one user, `is_admin = true` | |
| 2 | Second profile not admin, can't self-promote | Create a second profile on another device/reinstall. Then try a direct client update `update users set is_admin=true where id=<2nd>` via anon key (e.g. supabase-js `.from('users').update({is_admin:true})`) | New user `is_admin = false`; after the update attempt it is still `false` (trigger keeps `OLD` value) | |
| 3 | Redeem promo code | Admin creates a promo code (Settings → codes); second user redeems it; then redeems the same code again | Credits added (`paid_event_credits_day/_weekend` up by `credits`); 2nd attempt shows "already redeemed"; anon `select * from promo_codes` → permission denied | |
| 4 | Redeem lifetime-pass code | Admin creates a lifetime code; another user redeems it | `users.lifetime_pass = true`, `subscription_tier = 'lifetime'`, `lifetime_pass_code` set; code row has `redeemed_by`/`redeemed_at` | |
| 5 | Start event consumes a credit | User with 1 free credit starts an event; note counters before/after | `free_event_credits` −1 (or matching paid counter if free = 0); with 0 credits start is blocked | |
| 6 | Push registration | Allow notifications on a real device | Row in `device_tokens` for the user (check as service role / SQL editor); no client errors; anon `select` on `device_tokens` → permission denied | |
| 7 | Delete account | Settings → Account → delete. Then query by the old user id | `users`, `beers`, `achievements`, `comments`, `device_tokens`, `event_memberships` rows for that id gone; events they created still exist with `created_by = NULL` and still visible to other participants | |
| 8 | Hat Trick, no timing | Log 3 beers in one event spread over > 1 h (or across a day) | `hat_trick` achievement on the 3rd beer, not before | |

---

## (d) Read-only verification SQL (run in the SQL editor after the push)

```sql
-- Q0 (before push): existing functions that 017/018/019 will replace
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_function_result(p.oid) AS returns, p.prosecdef AS security_definer
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('register_device_token','unregister_device_token',
    'redeem_lifetime_pass_code','redeem_promo_code','create_lifetime_pass_code',
    'create_promo_code','list_lifetime_pass_codes','list_promo_codes',
    'guard_user_privilege_columns','consume_event_credit','grant_event_credits',
    'delete_user_account','award_achievements')
ORDER BY 1;

-- Q1: RLS enabled on every public table (expect rls_enabled = true for all,
--     incl. device_tokens)
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled,
       c.relforcerowsecurity AS rls_forced
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
ORDER BY c.relrowsecurity, c.relname;

-- Q2: permissive USING (true) / WITH CHECK (true) policies for anon/authenticated
--     on sensitive tables (expect 0 rows)
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('device_tokens','promo_codes','lifetime_pass_codes')
  AND (qual = 'true' OR with_check = 'true')
  AND (roles && ARRAY['public','anon','authenticated']::name[]);

-- Q2b: same check across ALL tables, for review (shared tables like users/beers/
--      events intentionally keep "Public Access" per 017's design)
SELECT tablename, policyname, cmd, roles
FROM pg_policies
WHERE schemaname = 'public' AND (qual = 'true' OR with_check = 'true')
ORDER BY tablename;

-- Q3: all policies per table
SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- Q4: table privileges of anon/authenticated on the locked tables (expect 0 rows)
SELECT table_name, grantee, privilege_type
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('device_tokens','promo_codes','lifetime_pass_codes')
  AND grantee IN ('anon','authenticated');

-- Q5: new objects present + api views are security_invoker
SELECT tgname FROM pg_trigger
WHERE tgrelid = 'public.users'::regclass AND tgname = 'guard_user_privilege_columns_trg';
SELECT conname FROM pg_constraint
WHERE conrelid = 'public.device_tokens'::regclass AND contype = 'u';
SELECT column_name FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'notifications' AND column_name = 'target_user';
SELECT c.relname, c.reloptions FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'api' AND c.relkind = 'v';
SELECT version FROM supabase_migrations.schema_migrations ORDER BY version;
```

---

## Open questions / security notes (not migration blockers)

1. ~~Rename 017–019 to timestamps after `20260215194500`?~~ Done (see update at the top).
2. **Fixed in `…0400`/`…0500`.** The RPCs trust a caller-supplied `p_user_id`, and `users` stays publicly
   readable (`"Public Access"`), so user and admin UUIDs are enumerable with the
   anon key. Anyone could then call `delete_user_account` for any user,
   `grant_event_credits` for unlimited credits (granted to `anon`, which undoes the
   credit guard), or `create_promo_code` / `create_lifetime_pass_code` by passing
   an admin's UUID. This is a limit of the "no auth session" design. Consider at
   least revoking `grant_event_credits` from `anon` while IAP is deferred.
3. **Fixed in `…0400`.** The guard trigger blocks only `subscription_tier = 'lifetime'`; a client can
   still set `'craft'` (the premium tier per `001`) directly.
4. **Fixed in `…0600`.** `notifications` still has `"Public Access"` `USING (true)` (holds
   `target_user` + `payload`). Should it be locked like `device_tokens`?
5. Rotate the DB password that was committed in `app/scripts/push-migrations.sh`
   (the script now reads it from `SUPABASE_DB_PASSWORD`; the old value remains in
   git history, so rotation is still required).

## Approval needed before the actual push

Explicit owner approval for:
- writing to the production DB with `./scripts/push-migrations.sh --yes`
  (applies `20261219000100` … `20261219000600`); and, only if `migration list` shows gaps,
- `supabase migration repair --status applied <versions>` (writes to the
  migration history table).
Prerequisites: confirmed backup, working CLI, `SUPABASE_DB_PASSWORD` set
(ideally after rotation), Anonymous Sign-Ins enabled, and a `--dry-run` that
lists exactly the six `20261219…` migrations.
