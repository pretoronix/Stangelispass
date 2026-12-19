# App Store submission — plan & TODO

Plan for shipping Stängelispass 1.0.0 (Expo SDK 54, bundle id `com.stangelispass.app`)
to the Apple App Store. Full context per step: `docs/deployment/app-store-submission.md`.
Subagent briefs per step: `docs/deployment/app-store-subagent-runbook.md`.

**Status (2026-12-19):** code side is done and pushed (`origin/main` @ `a65b9e0`).
All code blockers from `pre-submission-audit.md` are fixed (account deletion, RLS
hardening `017`, age gate, Safe Ride disclaimer, taxi placeholder removed).
The only remaining blocker is **5.1: legal texts with placeholders**. Everything
below is manual/account work.

**Critical path:** 0 → 1 → 2 → 3 → 4 → 5/6 → 8 (TestFlight) → 7 → 9.
Phases 0 and 7 (account and listing setup) can run in parallel with 1–4.

---

## 0. Accounts & agreements (start first, can take days)

- [ ] Apple Developer Program membership active (individual, or organization →
      needs a D-U-N-S number, which can take 1–2 weeks).
- [ ] App Store Connect → Business: accept the latest Free Apps agreement
      (Paid Apps / banking / tax only needed once IAP ships in v1.1).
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

- [ ] **Rotate the DB password** (Settings → Database). The old one was committed
      in `app/scripts/push-migrations.sh` and is still in git history.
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
      `20261219000600_rls_owner_policies.sql`, `20261219002000_ugc_reports_blocks.sql`,
      `20261219002100_retire_quantity_pushes.sql` (plus any other 2026121900xxxx
      migrations merged in the meantime, in filename order). No `--include-all` needed.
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

## 5. Environment for the production build

- [ ] `eas env:list --environment production` — confirm present:
      `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`,
      `EXPO_PUBLIC_LEGAL_BASE_URL`.

## 6. Push credentials

- [ ] `eas credentials` → add the APNs key for `com.stangelispass.app`.

## 7. App Store Connect setup

- [ ] App record created (bundle id `com.stangelispass.app`), primary language English (U.S.).
- [ ] Add localization German (de-DE) and fill both metadata sets from
      `store-listing-copy.md` (English block + German variant per field).
- [ ] Category: Lifestyle (or Food & Drink); price: Free; availability: target countries.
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
- [ ] Export compliance: `ITSAppUsesNonExemptEncryption = false` already set.
- [ ] Review notes (main rejection risk is **Guideline 1.4.3** — apps that
      encourage excessive alcohol consumption). Point out:
      - 18+ age gate on first launch; responsible-drinking disclaimers; Safe Ride card
        does not claim fitness to drive.
      - Badges don't reward drinking speed (Hat Trick change, `c73845c`).
      - IAP deferred to v1.1, no purchase entry points; passes unlock via promo code.
      - No login by design (explained in the privacy policy); account deletion in
        Settings → Account (Guideline 5.1.1(v)).
      - Provide a test promo code so the reviewer can reach gated features.

## 8. Build, TestFlight & submit

- [ ] `eas build --platform ios --profile production`
      (check the build log uses Xcode 26 / iOS 26 SDK — required for new uploads).
- [ ] `eas submit --platform ios --profile production`
- [ ] TestFlight: install on a real device, run the smoke test from step 4 once
      more against production, check legal links + push notifications + camera/QR.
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
- [ ] v1.1 backlog: IAP (Paid Apps agreement, banking, tax, StoreKit products,
      restore-purchases button).
