# App Store submission — subagent run-book

Each step of `app-store-todo.md` as a self-contained brief for a subagent: agent type, user inputs, prompt to paste (prepend the preamble below), done condition.

## Rules for every agent (put this preamble in each prompt)
> Repo: /Users/ppf/Downloads/Stangelispass (Expo SDK 54 app in `app/`, legal site in
> `web/legal/`, docs in `docs/`). Read `docs/deployment/app-store-todo.md` and
> `docs/deployment/app-store-submission.md` first. Do ONLY your step. Don't touch other
> steps' files. Never print secrets. Before any outward-facing or irreversible action
> (deploy, DB push, EAS build/submit, App Store Connect change), stop and report back.
> Don't do the action. At the end, report: what changed, the commands you ran and their
> output, open questions, and the exact checkbox lines in `app-store-todo.md` to tick.
> Commit only if the prompt says to, with a conventional-commit message.

**Gate legend:** 🟢 the agent can finish the step on its own · 🟡 the agent prepares, the user approves the action · 🔴 the user acts, the agent only produces instructions or copy

**Parallel batches:**
- **A** (start now): S0-doc, S1, S5, S7a, S7b, S7c
- **B** (after S1): S2 → S3
- **C** (independent, needs DB approval): S4
- **D** (after A–C): S6 → S8 → S9

---

## S0: Accounts & agreements 🔴 (agent: general-purpose)
- **Needs from user:** individual or company enrollment, and whether the operator counts as an EU trader.
- **Prompt:** "Produce `docs/deployment/accounts-setup.md`: a click-path checklist for (1) Apple Developer enrollment (D-U-N-S if company), (2) accepting the Free Apps agreement, (3) EU DSA trader status (the values must match `docs/legal/betreiberangaben.md`), (4) creating an App Store Connect API key (role: App Manager) and setting `APP_STORE_CONNECT_APP_ID`, `APP_STORE_CONNECT_ISSUER_ID`, `APP_STORE_CONNECT_API_KEY_PATH` and `ASC_TEAM_ID` (referenced in `app/eas.json` → `submit.production.ios`) as EAS secrets or local env. Check current Apple requirements via WebSearch and cite the source URLs. No account actions."
- **Done when:** the doc exists, every claim cites a source, and it ends with a list of the values the user must supply.

## S1: Fill in legal texts 🟢 (needs data) (agent: general-purpose)
- **Needs from user:** a completed `docs/legal/betreiberangaben.md` (name/company, street, postcode and city, country, email, support email, response time; optional: phone, commercial register, VAT ID). The user fills this in first.
- **Prompt:** "Read the filled-in `docs/legal/betreiberangaben.md`. Replace every placeholder in `web/legal/public/{imprint,privacy,support}.html` (the `class="placeholder"` spans) and in `docs/legal/*.md` (the `einfügen` markers). Drop the lines for empty optional fields entirely. Don't change any other wording. If a field is missing, stop and list it. Verify that `grep -rn 'class=\"placeholder\"' web/legal/public` and `grep -rn 'einfügen' docs/legal` both return nothing. Make sure the operator data is identical across all files. Commit: `docs(legal): fill in operator details`."
- **Done when:** both greps return nothing, the diff only touches placeholder spans, and the commit exists.

## S2: Deploy the legal site 🟡 (agent: vercel:deployment-expert)
- **Depends on:** S1.
- **Prompt:** "In `web/legal`, check the Vercel project link and config. Then STOP and ask for approval to run `npx vercel deploy --prod`. After approval: deploy, then fetch `/privacy`, `/terms`, `/imprint` and `/support` on the production domain. Check each returns HTTP 200 and has no placeholder text or `einfügen`. Report the final domain."
- **Done when:** all 4 URLs return 200 with real data, and the domain is reported.

## S3: Point the app at the legal domain 🟡 (agent: general-purpose)
- **Depends on:** S2's domain.
- **Prompt:** "Compare the domain from S2 with the default in `app/src/config/legal.ts`. If they're equal, report that nothing is needed. Otherwise prepare `eas env:create --environment production --name EXPO_PUBLIC_LEGAL_BASE_URL --value <domain> --visibility plaintext` and ask for approval before running it. Also check where the in-app legal links are built (`legal.ts` and its callers) and confirm that the paths `/privacy`, `/terms`, `/imprint` and `/support` match the deployed routes."
- **Done when:** the env var is set (or not needed) and the paths are confirmed.

## S4: Database migrations + smoke test 🟡 (agent: general-purpose)
- **Prompt:** "Read `app/supabase/migrations/017_*`, `018_*` and `019_*` and `app/scripts/push-migrations.sh`. Note that the script uses an interactive `read -p` and needs `PROJECT_REF` and `DB_PASSWORD` from the environment. (1) Summarize what each migration changes and anything that could fail on existing data (for example policy/function name clashes, NOT NULL changes). (2) Run read-only `supabase migration list` to show which migrations are pending. (3) STOP: ask the user to confirm that a DB backup exists and to approve the push. (4) After approval, run `supabase db push`. (5) Write `docs/deployment/smoke-test-results.md` with the 8 smoke-test cases from todo §4 as a table (case, steps, expected, result) for the user to fill in on a device. Where possible, also verify RLS with read-only SQL against the anon role (anon can't read or write other users' rows, and `device_tokens` has RLS enabled)."
- **Done when:** the migrations are applied, the RLS checks pass, and the smoke-test sheet exists.

## S5: Production env + push credentials check 🟢/🔴 (agent: general-purpose)
- **Prompt:** "Read-only: run `eas whoami`, `eas env:list --environment production` (names only, never values) and `eas credentials -p ios` in non-interactive/list mode if available. Report whether `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` and `EXPO_PUBLIC_LEGAL_BASE_URL` exist, and whether an APNs key, distribution certificate and provisioning profile exist for `com.stangelispass.app`. For anything missing, give the exact interactive command the user should run with `! <cmd>`."
- **Done when:** a report of what's present and what's missing, plus commands for the missing pieces.

## S7a: Store listing copy review 🟢 (agent: general-purpose)
- **Prompt:** "Review `docs/deployment/store-listing-copy.md` §1–§6 against App Store limits (name ≤30, subtitle ≤30, keywords ≤100 bytes and comma-separated without spaces, description ≤4000, promo ≤170) and count the characters with a script. Check the copy against Guideline 1.4.3: no wording that encourages heavy, fast or competitive drinking. Flag and rewrite risky phrases (for example 'Rangliste', 'challenge', 'most beers'), favoring social and memory framing. Fill the §6 URLs with the S2 domain if it's known. Produce a final English paste-ready block per App Store Connect field. Commit: `docs(store): finalize listing copy`."
- **Done when:** every field is within its limit, the risky phrases are resolved, and the paste blocks are ready.

## S7b: Review notes, age rating, privacy labels 🟢 (agent: general-purpose)
- **Prompt:** "Using `store-listing-copy.md` §8–§10, `app/PrivacyInfo.xcprivacy`, `web/legal/public/privacy.html` and the code (`app/src/services/ageGate.ts`, `app/src/components/AgeGate.tsx`, `app/src/components/features/SafeRideCard.tsx`, `app/src/components/settings/AccountSection.tsx`, and the badge logic from commit `c73845c`), confirm that every statement in the review notes is true in the code and quote file:line for each. Make the App Privacy answers match the privacy policy and the privacy manifest exactly, and list any mismatches. Make the age-rating answers aim for the top tier (alcohol: frequent). Add a placeholder for the reviewer test promo code, and describe how to create one (read the promo-code tables and RPCs in the migrations). Resolve the §'⚠️ Vor dem Submit prüfen' items. Commit: `docs(store): verify review notes and privacy labels`."
- **Done when:** every claim cites file:line, there are zero mismatches between the privacy label, the policy and the manifest, and the promo-code instructions exist.

## S7c: Screenshots 🟡 (agent: general-purpose)
- **Prompt:** "Follow `store-listing-copy.md` §7 ('Testdaten-Setup', 'Die 5 Screens', 'Aufnahme-Anleitung'). Boot an iOS Simulator matching the 6.9-inch size (iPhone 16/17 Pro Max), run the dev build (`cd app && npx expo run:ios` or start with `xcrun simctl`), seed the test data described there (against a dev/staging DB, NEVER production), and capture the 5 screens with `xcrun simctl io booted screenshot`. Check the pixel size is 1320×2868 or 1290×2796. Save them to `docs/deployment/screenshots/6.9/`. Make sure there's no debug overlay, the status bar is clean (`xcrun simctl status_bar override`) and no real personal data appears. Ask before seeding any shared database."
- **Done when:** 5 PNGs at the correct size, committed.

## S6/S8: Build, TestFlight, submit 🟡 (agent: general-purpose)
- **Depends on:** S1–S5 done and S7 ready.
- **Prompt:** "Pre-flight in `app/`: run `npm run typecheck`, `npm run lint` and `npm run test:ci`. All must pass, otherwise stop and report. Run `npx expo-doctor` and `npx expo config --type public` and confirm: version 1.0.0, bundle id, `ITSAppUsesNonExemptEncryption=false`, English usage strings, privacy manifest included. STOP and ask for approval, then run `eas build -p ios --profile production --non-interactive`. Check the build log for the Xcode/SDK version (it must meet Apple's current minimum; confirm via WebSearch). Ask for approval again, then run `eas submit -p ios --profile production --latest`. Then write the TestFlight on-device checklist (smoke-test sheet from S4, legal links, push, camera/QR, age gate on fresh install, account deletion)."
- **Done when:** the build is uploaded and processed in TestFlight, and the checklist has been handed to the user.

## S9: App Store Connect entry, review & release 🔴 (agent: general-purpose, on demand)
- **Prompt (fill in):** "Produce a field-by-field App Store Connect entry sheet from the outputs of S7a, S7b and S7c (category, price, availability, URLs, age rating, privacy, review notes, contact, manual release)." For a rejection: "Here's the rejection message: <paste>. Map it to the guideline, find the relevant code or docs, propose a fix or a Resolution Center reply that cites concrete safeguards. Don't resubmit." After approval: "Tag `v1.0.0` on the released commit and push the tag (ask first), and update the release notes in docs."
- **Done when:** the entry sheet exists, plus a reply draft for any rejection.

---

