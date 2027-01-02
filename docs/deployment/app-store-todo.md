# App Store submission — plan & TODO

Plan for shipping Stängelispass 1.0.0 (Expo SDK 54, bundle id `com.stangelispass.app`)
to the Apple App Store. Full context per step: `docs/deployment/app-store-submission.md`.
Subagent briefs per step: `docs/deployment/app-store-subagent-runbook.md`.

**Status (2026-12-19):** code side is done and pushed (`origin/main` @ `a65b9e0`).
All code blockers from `pre-submission-audit.md` are fixed (account deletion, RLS
hardening `017`, age gate, Safe Ride disclaimer, taxi placeholder removed).
The only remaining blocker is **5.1: legal texts with placeholders**. Everything
below is manual/account work. In-app purchases ship in v1.0 (branch
`feat/iap-event-passes`): steps 0, 4, 4b, 5, 7 and 8 contain the IAP work.

**Status (2026-12-20):** legal site live (`https://legal-nu-fawn.vercel.app`);
production DB migrated (all 12 2026-12 migrations, old `017`–`019` rows marked
reverted; backup in `docs/deployment/backups/`); anonymous sign-ins on;
`verify-iap-purchase` deployed; EAS production env set; build 10 built and
uploaded to App Store Connect. ASC metadata, review notes and both IAPs are
filled ("Prepare for Submission"). Paid Apps agreement accepted, **bank/tax info
still pending**. Open: rotate DB password, TestFlight smoke + sandbox purchase
test, attach build + IAPs to version 1.0, submit for review.

**Newly identified pre-submit actions (2026-12-20):**
- Apply patch migration `20261220000500_patch_polls_vip_moments_rpcs.sql` (`cd app && supabase db push` or `npm run db:push`)
- Redeploy `verify-iap-purchase` (`cd app && supabase functions deploy verify-iap-purchase`) so the `Content-Profile: public` header fix is live before sandbox testing.

**Release blocker (2026-12-21):** with `20261221000200` applied, logging a beer in an
event fails until `20261221000700_fix_ambiguous_current_leader.sql` is pushed. That
migration can go live on its own, before the app build.

**Release order for the 2026-12-21/22 fixes** (ADRs 0010-0012 are accepted):
1. Run `app/scripts/db-test-local.sh`; all suites must pass.
2. Back up, then push the migrations up to `20261221001100`
   in filename order. `20261221000900` corrects existing standings once.
3. Redeploy the edge function `processNotifications`.
4. Only then ship the app build: it needs `start_round` (`20261221001000`) on the server.
   The build must be a new native build (`LSApplicationQueriesSchemes` for Uber).
5. Check on a device: beer with the pour animation off, Uber link with and without the
   app, sandbox lifetime purchase followed by a round start.

**Release actions from 2026-12-31 / 2027-01-02 PRs (#11, #12, #13, #14, #15 + privacy update):**
- [x] Run local pgTAP suite (`cd app && bash scripts/db-test-local.sh`, requires Docker) — all 22 database test suites passed (including `28_extend_round.test.sql`).
- [ ] Push new Supabase migrations (`20261231000100_enable_notification_trigger.sql` through `20270102000100_extend_round.sql`): run `cd app && ./scripts/push-migrations.sh --dry-run` first, then `--yes` (requires `SUPABASE_PROJECT_REF=rsduijvlwlyspilrjalm` and `SUPABASE_DB_PASSWORD`). Ship `20270102000100_extend_round.sql` before releasing the app build (PR #15).
- [ ] Verify live Supabase Vault secrets (`process_notifications_project_ref`, `process_notifications_service_key` as classic `eyJ...` `service_role` JWT) and iOS APNs credentials (PR #12). (`processNotifications` Edge Function v5 is confirmed `ACTIVE`.)
- [x] Redeploy legal site (`cd web/legal && npx vercel deploy --prod`) — deployed to `https://legal-nu-fawn.vercel.app` and `/privacy` verified HTTP 200.
- [ ] Device / TestFlight checks for the merged fixes:
  - [ ] Flight mode: log a drink offline, close & reopen the app, log another, turn flight mode off → timestamps preserved and drinks not lost (PR #11).
  - [ ] Push notifications: verify immediate dispatch on admin broadcast / new round / poll (PR #12).
  - [ ] Ranking share: verify text share on iOS Share Sheet & web clipboard (PR #14). Note App Store Guideline 1.4.3 risk if submitting before first approval.
  - [ ] Round close, comment moderation, concurrent badges, and account deletion in shared rounds (PR #13).
  - [ ] Weekend rounds: Fri–Sun preselects "Weekend" on start, and "Extend" / "Extend to 3 Days" extends a 1-day round without spending a pass (PR #15).

**Joining by QR code (2027-01-02), in this order:**
- [ ] Push the migrations up to `20270102000200_join_running_rounds.sql`.
- [ ] Redeploy the legal site. `https://legal-nu-fawn.vercel.app/join` shows the page, and
      `https://legal-nu-fawn.vercel.app/.well-known/apple-app-site-association` is served as `application/json`.
- [ ] New native build (`associatedDomains`). EAS turns on "Associated Domains" for the App ID; check it in the Apple
      developer account if the build fails with a provisioning error.
- [ ] On an iPhone with the new build: scan the invite with the Camera app, once with the app closed and once open, with and
      without a profile. On a phone without the app the page opens. The store link on it works from the day the app is released.

The migration list in step 4 below is out of date; the `--dry-run` output counts.

**Critical path:** 0 → 1 → 2 → 3 → 4 → 5/6 → 8 (TestFlight) → 7 → 9.
Phases 0 and 7 (account and listing setup) can run in parallel with 1–4.

---

## 0. Accounts & agreements (start first, can take days)

- [ ] Apple Developer Program membership active (individual, or organization →
      needs a D-U-N-S number, which can take 1–2 weeks).
- [ ] App Store Connect → Business: accept the **Paid Apps agreement** (v1.0
      sells event passes via in-app purchase), then complete **banking** and
      **tax forms** (W-8BEN / W-8BEN-E for non-US sellers, plus any local tax
      forms). Products cannot be submitted, and sandbox purchases fail, until the
      agreement shows "Active".
- [ ] EU **DSA trader status** declared (required to distribute in the EU; as a
      trader, address/phone/e-mail are shown publicly on the store page — keep it
      consistent with the imprint in step 1).
- [ ] Create an App Store Connect API key (Users and Access → Integrations) and set
      the `eas.json` submit vars: `APP_STORE_CONNECT_APP_ID`,
      `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_API_KEY_PATH`, `ASC_TEAM_ID`.

## 1. Legal texts — last remaining blocker (audit 5.1)

- [ ] Fill in `docs/legal/betreiberangaben.md` — operator name/company, address,
      contact e-mail, support e-mail, usual response time. Optional fields left
      blank are dropped from the texts.
- [ ] Propagate the values into `web/legal/public/imprint.html`, `privacy.html`,
      `support.html` and `docs/legal/*.md`.
- [ ] Verify no placeholders remain:
      `grep -rn 'class="placeholder"' web/legal/public` → empty (currently 3 files hit)
      `grep -rn 'einfügen' docs/legal` → empty

## 2. Deploy the legal site

- [ ] `cd web/legal && npx vercel deploy --prod`
- [ ] Note the final domain. Open `/privacy`, `/terms`, `/imprint`, `/support` and
      check they render with real operator data.

## 3. Wire the legal domain into the app

- [ ] If the domain is NOT `https://stangelispass.app`, set
      `EXPO_PUBLIC_LEGAL_BASE_URL` as an EAS var for the `production` profile
      (`eas env:create --environment production`). Default is in
      `app/src/config/legal.ts`.

## 4. Database migrations (run in order)

- [ ] **Rotate the DB password** (Settings → Database).
- [ ] **Enable Anonymous Sign-Ins** (dashboard → Authentication → Sign In /
      Providers → "Allow anonymous sign-ins"). Manual step — without it every
      client write fails after the migrations (reads keep working). Consider
      CAPTCHA / keeping the anonymous sign-in rate limit.
- [ ] Back up the production DB first (Supabase dashboard → Database → Backups).
- [ ] `export SUPABASE_PROJECT_REF=… SUPABASE_DB_PASSWORD=…` (rotated value), then
      `cd app && ./scripts/push-migrations.sh --dry-run` — must list exactly, in order:
      `20261219000100_rls_hardening.sql` (was 017), `20261219000200_delete_user_account.sql`
      (was 018), `20261219000300_hat_trick_no_speed.sql` (was 019),
      `20261219000400_profile_ownership.sql`, `20261219000500_rpc_caller_verification.sql`,
      `20261219000600_rls_owner_policies.sql`, `20261219001000_iap_transactions.sql`,
      `20261219002000_ugc_reports_blocks.sql`, `20261219002100_retire_quantity_pushes.sql`
      (in filename order). No `--include-all` needed.
- [ ] `./scripts/push-migrations.sh --yes` — applies them.
- [ ] Release the app build with the anonymous-auth bootstrap together with (or
      right after) the push: older builds have no session and can no longer write.
- [ ] Post-migration smoke test against the migrated DB on a real build:
  - [ ] Fresh install → `auth.users` gets an anonymous user; creating a profile
        sets `users.owner_auth_id` to it.
  - [ ] Existing install after update → the stored profile is claimed
        (`owner_auth_id` filled) and logging beers still works.
  - [ ] Second device selects a profile owned by the first → "Profile In Use".
  - [ ] QR stamp: device B scans A's stamp → beer logged for A.
  - [ ] Create the very first profile → it becomes admin.
  - [ ] Create a second profile → it is NOT admin, and cannot be made admin from the client.
  - [ ] Redeem a promo code → credits land, code can't be redeemed twice.
  - [ ] Redeem a lifetime-pass code → `lifetime_pass` set server-side.
  - [ ] Start an event → an event credit is consumed.
  - [ ] Register for push → token stored via `register_device_token` RPC.
  - [ ] Delete an account (Settings → Account) → profile + attached data gone,
        events the user started still visible to others.
  - [ ] Hat Trick badge unlocks on the 3rd beer at an event regardless of timing.
  - [ ] Fresh install: the age gate shows "By continuing you agree to the Terms of
        Use. No tolerance for objectionable content or abusive users." and the
        link opens the terms page.
  - [ ] Comment "fuck you" / "du Hurensohn" → rejected with "Let's keep it
        friendly…"; a normal comment ("Prost!") posts.
  - [ ] Long-press another member's comment (or tap "…") → Report comment →
        reason + note → "Thanks for reporting", the comment disappears for the
        reporter only (still visible on a second device).
  - [ ] Same menu → "Report <name>" → report shows up as "Member" in the queue.
  - [ ] Same menu → "Block <name>" → all their comments disappear on this
        device; Settings → "Blocked Members" lists them; "Unblock" brings the
        comments back. Kill + relaunch the app → the block persists.
  - [ ] Own comments show no "…" / report menu.
  - [ ] Admin device: Settings → "Admin Tools" → "Reports" shows the open
        reports with text, reason, note and reporter; "Delete comment" removes
        the comment for everyone; "Dismiss" removes the report from the queue.
  - [ ] Non-admin device: no "Reports" entry; calling the admin RPCs directly
        fails with 42501 (covered by `supabase/tests/database/10_ugc_moderation.test.sql`).
  - [ ] Settings → Notifications shows only "Admin Broadcasts" and "New Round
        Alerts"; logging beers / taking the lead sends no push.
  - [ ] Clients cannot read `iap_transactions` (e.g. `select * from iap_transactions`
        with the anon key → permission denied).

## 4b. In-app purchase backend (edge function)

Details: `app/supabase/functions/verify-iap-purchase/README.md`.

- [ ] Migration `20261219001000_iap_transactions.sql` applied (step 4).
- [ ] Secrets — none are required. `SUPABASE_URL`, `SUPABASE_ANON_KEY` and
      `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase. Optional overrides:
      `supabase secrets set APPLE_BUNDLE_ID=com.stangelispass.app` and
      `supabase secrets set APPLE_IAP_ALLOWED_ENVIRONMENTS=Production,Sandbox`
      (keep `Sandbox`: App Review and TestFlight buy with sandbox accounts against
      the production backend). No App Store Connect API key is needed (the
      signed transaction is verified offline against Apple Root CA - G3).
- [ ] `cd app && supabase functions deploy verify-iap-purchase` (`verify_jwt = true`
      from `supabase/config.toml`; needs `supabase link --project-ref …` first).
- [ ] Smoke test: `curl -X POST https://<ref>.supabase.co/functions/v1/verify-iap-purchase`
      without a token → 401; with a user JWT and `{"signedTransaction":"x.y.z","profileId":"<uuid>"}`
      → 422 `invalid_signature`.

## 5. Environment for the production build

- [ ] `eas env:list --environment production` — confirm present:
      `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`,
      `EXPO_PUBLIC_LEGAL_BASE_URL`.
- [ ] `EXPO_PUBLIC_PAYMENTS_MODE` must be **unset** (or `enabled`) in production.
      `ui_only` is a development preview that skips credit consumption, i.e. every
      round would be free.

## 6. Push credentials

- [ ] `eas credentials` → add the APNs key for `com.stangelispass.app`.

## 7. App Store Connect setup

- [ ] App record created (bundle id `com.stangelispass.app`), primary language English (U.S.).
- [ ] Add localization German (de-DE) and fill both metadata sets from
      `store-listing-copy.md` (English block + German variant per field).
- [ ] Category: Lifestyle (or Food & Drink); price: Free; availability: target countries.
- [ ] **In-app purchases** (Monetization → In-App Purchases). IDs must match
      `app/supabase/functions/_shared/iapProducts.ts`:

      | Product ID | Type | Reference name | Price |
      | --- | --- | --- | --- |
      | `com.stangelispass.app.eventpass.1` | Consumable | Event Pass (1 round) | owner decides (old in-app copy: CHF 10 weekday / CHF 15 weekend; now one price for any day) |
      | `com.stangelispass.app.lifetime` | Non-Consumable | Lifetime Pass | owner decides (old in-app copy: CHF 100) |

      For each product:
      - [ ] Price point (StoreKit localizes it; the app never shows a hardcoded price).
      - [ ] Localizations **English (U.S.)** and **German**:
            Event Pass: EN "Event Pass" / "Starts one round with your group. Never
            expires." DE "Event-Pass" / "Startet eine Runde mit deiner Gruppe.
            Verfällt nicht."
            Lifetime Pass: EN "Lifetime Pass" / "Start unlimited rounds with this
            profile." DE "Lifetime-Pass" / "Unbegrenzt Runden starten mit diesem Profil."
      - [ ] Review screenshot (Settings → Current Tier card with the buy buttons) and
            review note ("Bought in Settings → Current Tier, or from the 'Event Pass
            Required' prompt on Home").
      - [ ] Status "Ready to Submit"; on the version page add both products under
            "In-App Purchases and Subscriptions" (first IAPs must be submitted
            together with a binary).
- [ ] In-App Purchase capability: on by default for the App ID; nothing to do in EAS.
- [ ] Age rating questionnaire — answer "Alcohol, Tobacco, or Drug Use or
      References: Frequent" → expect the highest age tier. Matches the in-app age gate.
- [ ] Privacy Policy URL = deployed `/privacy`; Support URL = deployed `/support`.
- [ ] App Privacy "data types" answers match the privacy policy and
      `app/PrivacyInfo.xcprivacy` (health data: alcohol logs + weight/gender;
      linked to the user's profile; no tracking; no ads/analytics/crash SDK).
      Final answers: `store-listing-copy.md` §10.
- [ ] Screenshots: 6.9" iPhone set required (Apple scales it down for smaller
      sizes; iPad not needed, `supportsTablet: false`). Description, keywords,
      promotional text, marketing URL. Draft copy: `docs/deployment/store-listing-copy.md`.
      Demo data for the screenshots: staging project, see [`staging.md`](staging.md).
- [ ] Export compliance: `ITSAppUsesNonExemptEncryption = false` already set.
- [ ] Review notes (main rejection risk is **Guideline 1.4.3** — apps that
      encourage excessive alcohol consumption). Point out:
      - 18+ age gate on first launch; responsible-drinking disclaimers; Safe Ride card
        does not claim fitness to drive.
      - Badges don't reward drinking speed (Hat Trick change, `c73845c`).
      - Event passes and the lifetime pass are sold via in-app purchase only
        (sandbox steps and Restore Purchases location: `store-listing-copy.md` §8).
        Promo codes are free giveaways from organizers, not a payment path.
      - No login by design (explained in the privacy policy); account deletion in
        Settings → Account (Guideline 5.1.1(v)).
      - Optionally add a free promo code as a fallback.

## 8. Build, TestFlight & submit

- [ ] Screenshots: shoot them on a simulator build pointed at the staging
      project with seeded demo data — [`staging.md`](staging.md) (setup, seed,
      simulator env, reset). Never submit a staging build.
- [ ] `eas build --platform ios --profile production`
      (check the build log uses Xcode 26 / iOS 26 SDK — required for new uploads).
- [ ] `eas submit --platform ios --profile production`
- [ ] TestFlight: install on a real device, run the smoke test from step 4 once
      more against production, check legal links + push notifications + camera/QR.
- [ ] **Sandbox purchase test** (TestFlight builds always use the sandbox; no real
      money). Create a Sandbox Apple Account (Users and Access → Sandbox → Test
      Accounts) and sign in on the device under Settings → Developer → Sandbox Apple
      Account (or when StoreKit prompts). Then:
  - [ ] Settings → Current Tier shows "Buy Event Pass (<localized price>)" and
        "Buy Lifetime Pass (…)"; Home "Start a Round" shows the price only when the
        profile has no pass left.
  - [ ] Buy an event pass → "Event Pass Added", counter +1, one row in
        `iap_transactions` (environment `Sandbox`); starting a round consumes it.
  - [ ] Cancel the payment sheet → nothing happens, no row.
  - [ ] Airplane mode right after paying (or kill the app) → on the next start the
        pass is credited exactly once.
  - [ ] Buy the lifetime pass → tier "Lifetime Pass"; delete and reinstall the app,
        select/create a profile, Settings → Restore Purchases → lifetime restored.
  - [ ] Ask to Buy / interrupted purchase (sandbox account settings) → "Purchase
        Pending", credited after approval.
- [ ] Optional: invite a few external testers (needs short beta review).
- [ ] In App Store Connect: attach build, complete "Version Information", choose
      manual release, submit for review (typically 24–48 h).

## 9. Review outcome & after approval

- [ ] If rejected: answer in Resolution Center; fix, bump build via `autoIncrement`,
      resubmit. Don't argue 1.4.3 without pointing at concrete safeguards.
- [ ] Release the version (manual release button).
- [ ] Tag the release: `git tag v1.0.0 && git push --tags`.
- [ ] Replace placeholder icon/splash assets before any marketing push (see
      `app/assets/source/_shared.md`) — cosmetic, not a submission blocker.
- [ ] v1.1 backlog: App Store Server Notifications V2 endpoint so refunds revoke
      credits (`iap_transactions.revoked_at` is prepared); optional OCSP check of
      Apple certificates.
