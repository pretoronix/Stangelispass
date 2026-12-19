# ADR 0001 (architecture): Anonymous sign-ins and profile ownership

- Status: accepted (2026-12-19), supersedes
  [docs/decisions/0001-keine-supabase-auth-rls-ueber-rpcs.md](../decisions/0001-keine-supabase-auth-rls-ueber-rpcs.md)
- Migrations: `app/supabase/migrations/20261219000400_profile_ownership.sql`,
  `20261219000500_rpc_caller_verification.sql`, `20261219000600_rls_owner_policies.sql`
- Client: `app/src/services/authSession.ts`, `app/src/services/profileOwnership.ts`,
  `app/src/hooks/useAuthBootstrap.ts`

## Context

The app has no login by design: a device picks or creates a profile in
`public.users`, many profiles can live on one device (group phone, admin
"Add Member"), and QR peer logging lets another device log a beer for a
participant. Without a Supabase session `auth.uid()` was always NULL, so the
SECURITY DEFINER RPCs from `20261219000100`–`0200` trusted a client-supplied
`p_user_id` and were granted to `anon`. Anyone with the public anon key could
delete any profile, mint event credits, or create promo/lifetime codes by
passing an admin's UUID. Remaining RLS policies were `USING (true)`.

## Decision

1. **Anonymous sign-in per installation.** On start the app calls
   `supabase.auth.signInAnonymously()` (or reuses the session persisted in
   SecureStore). Every installation gets a stable `auth.uid()` with role
   `authenticated`. No login UI. Failures (offline) are retried with backoff
   and never crash the app; reads keep working as `anon`.
2. **Ownership column, not a mapping table.** `users.owner_auth_id` = the auth
   identity that created (or claimed) the profile. One identity may own many
   profiles. We chose this over a `device_profiles` many-to-many table because
   no current flow needs one profile to be *writable* from several devices:
   - admin "Add Member": members are created on, and owned by, the admin's device;
   - QR peer logging: authorized by the redeemed beer stamp (stamp of user X,
     redeemed by a profile the caller owns, within 10 minutes, one beer per
     stamp), not by ownership of X.
3. **Legacy profiles** (created before this change, `owner_auth_id IS NULL`)
   are claimed by the first device that selects them (`claim_profile`). On
   start the app claims the profile already stored on the device, so existing
   installs keep working after the update.
4. **Admin identity** = an identity owning at least one `is_admin` profile.
   Admin actions (code creation, reset, admin members) check this.
5. **RPCs** derive the caller from `auth.uid()` and verify ownership of the
   profile they act on (`p_user_id` only selects *which of my profiles*).
   EXECUTE is revoked from `anon`; `grant_event_credits` is service_role only
   (future IAP verification edge function).
6. **RLS**: shared reads stay open (follow-up below); every client write is
   restricted to owned profiles / event managers / a just-redeemed stamp.
   `notifications`, `device_tokens` and the code tables are not client
   accessible at all. Privilege columns on `users` (`is_admin`,
   `subscription_tier`, lifetime pass, credits, owner) are protected by a
   SECURITY INVOKER trigger (column privileges would break `select("*")`/full
   object updates).

## Consequences

- Supabase dashboard: **Auth → Sign In / Providers → Anonymous Sign-Ins must be
  enabled**, otherwise every client write fails (reads still work).
- A profile owned by another device can no longer be selected; the app shows
  "Profile In Use". Hand-over exists server-side (`release_profile`, by owner or
  admin identity) but has no UI yet.
- Reinstalling the app on Android (SecureStore is wiped) creates a new identity
  and loses ownership of that device's profiles; iOS keychain usually survives
  reinstalls. Recovery needs the hand-over UI (follow-up).
- `users.owner_auth_id` is readable by everyone (shared profile list). It is
  not a secret (it cannot be used to impersonate), but it links profiles to the
  same device.

## Follow-ups

1. **Per-group data scoping.** All profiles, beers and events are still readable
   by every client (anon included). Needs a group/tenant model.
2. **Unclaimed legacy profiles** can be claimed by whoever selects them first
   after the release. Consider pre-assigning or an admin-driven claim.
3. **Hand-over UI** for `release_profile` (e.g. "Move profile to another phone").
4. **App Review isolation:** reviewers share the production data set; consider
   a seeded demo group once scoping exists.
5. IAP: credit purchases via a verification edge function calling
   `grant_event_credits` with service_role.
6. Beer stamps are world-readable; anyone with a profile can redeem an
   unconsumed stamp of someone else (adds one beer for that person). Low impact,
   fix together with read scoping.
