# Pre-Submission Test Plan

> **For agentic workers:** Work task by task, tick the boxes (`- [ ]`). At most **two subagents at the same time**: one in the simulator lane, one in the server lane. The main session checks every finding itself, fixes, and commits.

**Goal:** Know whether the exact build we submit to Apple works in every function, for a new user, an ordinary member and an organizer.

**Approach:** Freeze one candidate, run all automated checks, then extend `app/scripts/sim-test.py` to the functions it does not cover yet. A second lane tests the server with real sessions and reviews the store package. Fix, repeat everything on the final build, then finish on a real iPhone with TestFlight.

**Tools:** `sim-test.py` + AXe 2.3.0, simulator `SP-QA-1` (iPhone 17 Pro, iOS 26.5), local Supabase `sp-simtest` in Docker, Jest, pgTAP.

**Based on:** [test-report-2026-12-26.md](../../testing/test-report-2026-12-26.md), [simulator-tests.md](../../testing/simulator-tests.md), review notes in [store-listing-copy.md §8](../../deployment/store-listing-copy.md).

## Starting point (checked 2026-12-28)

- `main` is `60039b6`, the code of build 20. 51 of 51 simulator tests passed on 2026-12-26, but not in one run on the final build.
- **All 51 tests run as Lena, a global admin who owns every round.** What a new user (and the Apple reviewer) or an ordinary member sees has never been tested on the simulator.
- **PR #9 is open** (52 files, merges cleanly). It changes the offline queue, scans, stamps, live updates and Settings, and adds migration `20261226000300`. Never run on iOS.
- The app on `SP-QA-1` was built 9 minutes before `60039b6` was committed: build again.
- The four legal pages answer with 200.

**Decided by the owner on 2026-12-28:** the newest version is tested, `main` + PR #9 (future build 21).

## Rules for every agent

- One simulator at a time, and only the simulator lane touches it (16 GB Mac, swap is almost full).
- Local backend only: `http://127.0.0.1:54321`. Never read `app/.env*`, never contact `*.supabase.co`. No commit, push, deploy, `db push`, `eas`, `vercel`.
- Do not start subagents. Do not stop containers or simulators you did not start.
- Simulator lane edits only `app/scripts/sim-test.py` and `sim_driver.py`; server lane only `app/scripts/api-test.mjs`. App code is changed only by the main session in Task 10.
- A finding counts when seen twice and checked against the source. First rule out the driver (missed tap, switch needs a drag). Report: steps, expected, actual, screenshot path, `file:line`.
- Never mark something as passed from reading code. Use PASS, FAIL, BLOCKED or NOT TESTED.
- Bash: prefix long or verbose commands with `--no-squeez `; run the suite in the background.

## Order

| Round | Simulator lane (max 1 agent) | Server lane (max 1 agent) |
|---|---|---|
| 1 | Main session: Task 1 | none |
| 2 | Task 2, then Task 3 | Task 8 (API) |
| 3 | Task 4, then Task 5 (pauses the backend) | Task 9 (needs no backend) |
| 4 | Task 6, then Task 7 | none |
| 5 | Main session: Task 10 | none |
| 6 | Owner with iPhone: Task 11, then Task 12 | none |

A fresh agent per task. Round 3 starts only when Task 8 is finished, because Task 5 freezes the server.

## Review Focus: most likely to hurt real people

1. Connection drops right after "Add 1 Beer": exactly one drink, never zero or two (Task 5).
2. Apple reviews iPhone apps on an iPad, in US English: everything must be reachable (Task 7).
3. Camera or notifications refused: the app explains it and stays usable (Task 6).
4. The round expires while the app is open: the drink is refused with a reason (Task 4).
5. Update from an older TestFlight build: same profile, round and queued drinks (Task 11).

---

### Task 1: Candidate, backend, baseline (main session)

- [x] Create the local branch `qa/pre-submission-2026-12-28` from `main` and merge `origin/claude/serene-rubin-ao6p87`. No push.
- [x] In `app/`: `npx tsc --noEmit`, `npx eslint .`, `npm run test:ci`, `node scripts/coverageRatchet.mjs`. Expected: no errors, about 2284 tests passed.
- [x] `bash scripts/db-test-local.sh`. Expected: 15 of 15 suites.
- [x] Apply `20261226000300_organizers_remove_drinks.sql` to `supabase_db_sp-simtest`. Its migration table stops at `20261224000400` although later functions exist, so compare its `public` schema (`pg_dump --schema-only`) with a throwaway database built from all 61 migrations. Expected: no difference. If there is one, ask the owner before replacing the `sp-simtest` containers.
- [x] Build with `scripts/sim-build.sh` for `SP-QA-1` with the local URL and key.
- [x] Run the whole suite once: `AXE=<path> python3 scripts/sim-test.py`. Expected: 51 of 51. Failures go to Task 10 before new tests are written on top.

### Task 2: Test as other people (simulator lane)

**Produces**, used by Tasks 3 to 7:
- `Suite.round(beers, members=…, name=…, owner=SELF)`: round owned by someone else. It must no longer end rounds whose name starts with `API ` (they belong to Task 8).
- `Suite.use(user)`: gives the profile to this app's session and selects it in Settings → Switch Member.
- `Suite.reset_app()`: uninstall, `xcrun simctl keychain SP-QA-1 reset`, install, launch. The age gate appears again.
- `Suite.sign_in()` picks the newest session `WHERE user_agent LIKE 'Stngelispass/%'`, so that Task 8 sessions are never chosen.
- `Suite.server_down()`: context manager around `docker pause` / `docker unpause supabase_kong_sp-simtest`; unpauses on errors too.

- [x] Write the helpers. Test `another_member_can_be_selected`: after `s.use(MIRA)`, Settings shows Mira and no "Admin Tools".
- [x] Run it together with `home_shows_leader_total_and_bill`. Expected: both pass, the second one as Lena again.

### Task 3: New user and Apple reviewer (simulator lane)

- [x] `age_gate_refusal_stays_locked`: "I am under 18" shows "Not available"; after a restart there is still no tab bar.
- [x] `reviewer_can_follow_the_review_notes`: after `reset_app()`, do steps 1 to 5 and the "try it on one device" part of the notes **word for word**. Database: `is_admin = false`, free pass 1 → 0, round owned by the new profile, one drink, one report. Any label that differs from the notes is a finding.
- [x] `second_round_needs_a_pass`: the same new profile sees the paywall, and no round is created.
- [x] `account_is_deleted`: after both confirmations the profile and its drinks are gone, the app says "No user selected", and the round of another person is unchanged.
- [x] `no_code_fields_on_ios`: no "Promo Codes" and no code field in Settings or on the paywall (Guideline 3.1.1).

### Task 4: Member and organizer (simulator lane)

- [x] `member_sees_no_organizer_actions`: Mira in Jonas's round has no Invite, Notify All or Event Administration, and "End" is disabled.
- [x] `member_adds_only_own_drinks`: for Jonas "Not Authorized" and no new row; for herself one new row.
- [x] `member_removes_only_own_drinks` in History.
- [x] `organizer_adds_promotes_and_removes_a_member`: role and status in `event_memberships` follow each step; the owner cannot be removed.
- [x] `removed_member_gets_no_drink_until_added_again`: the server refuses drinks for removed people, so the app explains it instead of offering "Add anyway" (fixed 2026-12-28).
- [x] `expired_round_refuses_drinks`: set `expires_at` to the past while the app is open; "Round Expired" appears, no new row.
- [x] `price_is_checked`: "abc" and "-1" are refused, "5,50" is stored as 5.50.

### Task 5: PR #9 and bad reception (simulator lane)

- [x] `minus_takes_back_the_last_drink`: Settings → Fix Drink Counts asks with name and time; Cancel keeps it, Remove deletes exactly the newest row.
- [x] `member_can_only_correct_own_count`: Mira sees one line, her own.
- [x] `organizer_removes_a_drink_of_someone_else` in History; it stays gone after pull to refresh and a restart.
- [x] `drink_survives_a_silent_server`: add a drink inside `server_down()`, wait 90 s, restore. Exactly one new row. Repeat with an app restart before the server returns.
- [x] `failed_loads_offer_a_retry`: Moments, Polls and Rounds inside `server_down()` show their error; the retry loads the data after the server returns.
- [x] `burst_of_drinks_ends_with_the_right_count`: 20 drinks by others within 2 s; Home, Ranking and the database agree.

### Task 6: Everything else (simulator lane)

- [x] `blocked_member_disappears_and_returns`: comments vanish, survive a restart as blocked, return after Unblock.
- [x] `admin_handles_reports`: Dismiss closes one report, Delete comment removes the other comment for everybody.
- [x] `moment_is_shown_reported_and_deleted`: photo and row uploaded through the local API, because the simulator has no camera.
- [x] `refused_camera_and_notifications_do_no_harm`: `simctl privacy revoke camera`; scanner explains it, Cancel works, the rest of the app too.
- [x] `leaderboard_link_opens`: own round from a closed and an open app; the round of strangers shows "Event not found."
- [x] `push_is_shown_in_the_open_app`: `simctl push` for `new_round` and `admin_broadcast`. Background and closed: only on the iPhone, Task 11.
- [x] `weight_and_gender_change_the_estimate`; an empty and an absurd weight are refused.
- [x] `switches_and_cache`: notifications, live log and sound survive a restart; Clear Cache keeps profile and drinks.
- [x] `rounds_filter_finds_a_past_round` by name, and can be cleared.
- [x] `share_sheets_open`: bill, leaderboard picture, invite, user QR.
- [x] By hand, with screenshots: badges, taxi and Uber fallback, meeting point in Maps, legal links, MVP window.
- [x] Last of all, by hand: "Delete the Rounds of ALL Groups?" as Lena. Cancel changes nothing, confirm empties the local data. Then load `seed-staging.sql` again.

### Task 7: Devices, appearance, launch (simulator lane)

Shut down `SP-QA-1` before booting another device. `sim-test.py` is written for the size of the iPhone 17 Pro: use screenshots here.

- [x] iPhone 17e and iPhone 17 Pro Max (iOS 26.5): every tab, start dialog, paywall, bill, comment with keyboard. Nothing cut off or unreachable.
- [x] iPad Air 11-inch (iPhone app on iPad): the complete review-notes path from Task 3.
- [x] Light and dark appearance, and the largest text size, on Home, Add, Settings and the paywall.
- [x] Start with `-AppleLocale en_US -AppleLanguages "(en)"`: price with a point, times readable.
- [x] 50 cold starts in a row on `SP-QA-1`, 4 s each. Expected: always the tab bar, no new `Stngelispass-*` file in `~/Library/Logs/DiagnosticReports` (startup crash, bug 15).
- [x] New screenshots on the iPhone 17 Pro Max for Task 9.

### Task 8: Server with real sessions (server lane)

pgTAP replaces storage and login with stand-ins, so photos, live updates and edge functions are untested there. Create `app/scripts/api-test.mjs` (kept local, not in this repository) with `supabase-js` and three anonymous logins: organizer, member, stranger. Rounds are named `API …`.

- [x] A stranger reads no round, drink, comment, photo or profile of the group, cannot upload into it, and gets no live events.
- [x] A member cannot end the round, change its price, make themselves admin, or raise their own passes.
- [x] The same drink id sent twice, also at the same moment, gives one drink. A stamp counts once.
- [x] Two starts at the same moment with one pass left give one round.
- [x] An organizer can delete a drink of someone else, a member and a stranger cannot (migration `20261226000300`).
- [x] `verify-iap-purchase`: 401 without a login, 422 `invalid_signature` for a forged purchase, no pass added.

### Task 9: Store package (server lane, reading only)

- [x] `npx expo-doctor` and `npm audit --omit=dev`: list what matters for a release.
- [x] Resolved config: bundle ID, permission texts, privacy manifest, `supportsTablet: false`; compare with what the app really asks for.
- [x] Every sentence of the description and the review notes against the app. The answers in `store-listing-copy.md` still mention promo codes and "no photos are taken": list everything outdated.
- [x] The five store screenshots against the new ones from Task 7. They must show the app as it is (Guideline 2.3.3), and Ranking changed since. Finish this point after round 4.
- [ ] Live legal pages against the data the app stores: photos, weight, push token, meeting point, "Home Safe".

### Task 10: Fix and repeat (main session)

- [x] Sort the findings. **Blocker:** crash, lost or wrong drink, wrong bill, data of strangers visible, purchase or review path broken. **Major:** a function does not work, but there is a way around it. **Minor:** cosmetic.
- [x] Fix blockers and majors: failing test first, then the fix. Minors only if they carry no risk.
- [x] After the **last** code change: all checks of Task 1, a new build, and the whole simulator suite in one run. Expected: 0 failures. A test that passes only on the second try is a finding.

### Task 11: iPhone with TestFlight (owner)

Each of these steps changes something outside this Mac, so each needs its own OK: merge PR #9 and the fixes to `main`, migrations `20261226000300` and `20261228000100` on production (backup first), build 21 to TestFlight.

- [ ] Update over the installed TestFlight build: same profile, round and settings.
- [ ] Two phones: scan to join, scan a user QR, scan a stamp twice (the second try is refused).
- [ ] Push for a new round and for "Notify All": phone locked, app in the background, app closed; a tap opens Home. With the app open: is it shown once, or as banner and alert? (The simulator cannot show banners: the app does not ask for the permission there.)
- [ ] Sandbox purchases: event pass (+1, used by the next round), cancel, lifetime pass, delete the app and restore.
- [ ] Airplane mode: add 3 drinks, close the app, switch it off, open the app: exactly 3 drinks.
- [ ] Take, post, save and delete a photo. Sound, vibration, Uber with the app installed.

### Task 12: Report and decision

- [x] Write `docs/testing/test-report-<date>.md` in the format of the last report: every test with its result, and an honest "Not tested" (Android, iOS older than 26).
- [ ] **Submit only if:** no open blocker or major, the final suite passed in one run on the submitted code, Task 11 passed on the submitted build, and the review notes and screenshots match it.
- [ ] Submitting to Apple is a separate step and needs the owner's OK.
