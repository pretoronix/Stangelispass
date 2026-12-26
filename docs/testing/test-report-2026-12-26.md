# Test Report, 2026-12-26

Bug check of the app (`app/`) and the legal site (`web/legal`), with the main features run on the iOS
simulator. How to run the simulator tests: [simulator-tests.md](simulator-tests.md).

> **Result:** 15 bugs found and fixed. All automated checks and all 51 simulator tests pass after the fixes.
> What needs a real iPhone is still open, see [Not tested](#not-tested).

## Setup

| | |
|---|---|
| Code tested before the fixes | `main` at `b747532` |
| Fix branch | `fix/qa-2026-12-26` (local, includes PR #7 "independent groups") |
| Device | Simulator `SP-QA-1`, iPhone 17 Pro, iOS 26.5, German keyboard |
| Tools | Xcode 27.3, Node 26.15.1, Expo 54, React Native 0.81.5, AXe 2.3.0 |
| Backend | Local Supabase in Docker with the demo data, never the hosted project |
| Android | Not tested: no emulator or `adb` on this machine |

## Automated checks

| Check | Command (in `app/`) | Before the fixes | After the fixes |
|---|---|---|---|
| Types | `npx tsc --noEmit` | Pass | Pass |
| Lint | `npx eslint .` | Pass | Pass |
| Unit and component tests | `npx jest --watchAll=false` | 1855 passed, 17 skipped, 1 todo | 2158 passed, 17 skipped, 1 todo |
| Coverage of changed files | `npm run test:ci`, `node scripts/coverageRatchet.mjs` | Not run | Pass |
| Database tests (pgTAP) | `bash scripts/db-test-local.sh` | 8 of 10 suites passed (1) | 14 of 14 suites passed, 734 checks |
| Simulator build | `bash scripts/sim-build.sh` | Pass | Pass |
| Simulator tests | `python3 scripts/sim-test.py` | 34 of 42 passed | 51 of 51 passed (7) |
| Legal site: markup, links, anchors, placeholders | manual script | Pass | Not changed |
| Legal site: live pages | HTTP request to 5 pages | All 200 (2) | Not changed |

1. The two failures were outdated expectations, not app bugs: `12_event_ugc_rpcs` expected the VIP title "Groom"
   (now "VIP"), `16_launch_hardening` expected that only admins may start a round (now every profile with a pass).
2. The live privacy page has the text from PR #7 and is newer than the one on `main`. Deploying the site from
   `main` before PR #7 is merged would bring back the old text.

## Bugs found

| # | Bug | Found by | Cause | Fix |
|---|---|---|---|---|
| 1 | A round started later by an unrelated group replaces your own round on Home | Simulator, twice | The app takes the newest active round of anyone | The app shows the round the profile belongs to (PR #7) |
| 2 | Without an active round, Home offers no way to scan and join one | Code, screenshot | The Scan button exists only in the banner of an active round | "Scan QR to Join" next to the start button |
| 3 | Pull to refresh does not load changes to the round itself (name, meeting point, VIP) | Simulator | Refresh reloads beers and members, not the round | Pull to refresh on Home and Ranking also loads the round |
| 4 | A new VIP does not appear when the live connection is down | Simulator, twice | Same as 3 | Same as 3 |
| 5 | Someone with 2 beers ranks above someone with 4 | Simulator, twice | Order is by points, and taking the lead gives 3 extra; the list shows only beers | Order by beers, then by who reached the number first, in the app and in the database ([ADR 0014](../decisions/0014-rangliste-nach-bieren.md)) |
| 6 | Paywall: titles of the buy buttons are cut off, legal links overlap the card edge | Screenshot | Fixed heights of 40 and 44 on buttons that are at least 50 high | Heights follow the text, long titles wrap |
| 7 | Bill: adding an extra (taxi) makes people without a drink pay for the VIP's drinks (11.66 instead of 10.16 in the test) | Code, simulator | One list of payers is used for drinks and extras | Drinks are split among those who had one, extras among everybody |
| 8 | Alcohol estimate counts a cocktail like a beer, so it is too low | Code | Fixed 13 g per drink, whatever the round serves | 20 g for rounds that serve cocktails, 13 g for the others |
| 9 | Alcohol estimate shows values like "183.45‰ / 1223.1h" with extreme data | Screenshot | No upper limit in the display | "> 5‰" is the highest value shown; no hours above it on Home |
| 10 | Shared leaderboard shows points large and beers small, which contradicts the order after fix 5 | Review of fix 5 | Row was built for an order by points | Beers large, points small |
| 11 | Rounds with Spritz or cocktails still say "beer" when adding a drink, in the ranking and in the history | Screenshot | Only Home, profile and bill use the drink words of the round | Texts use the drink of the round |
| 12 | VoiceOver reads "Total cost" on the profile, but not the amount | Simulator | A fixed label replaces the number | The label contains the amount |
| 13 | Drinks logged in the moment a round opens stay missing (4 of 8 beers shown) until the next change | First run after the fixes | The live connection starts after the data was loaded, and nothing fills the gap | The round is loaded again as soon as the connection reports changes, also after a reconnect |
| 14 | Reopened within seconds, the app stays in the saved round even if it has ended; a comment went to the old round | First run after the fixes | The round was requested before the profile was known. Came in with PR #7, never released | The round is always loaded again once the profile is known |
| 15 | The app can crash about 2 seconds after the start. Seen once | First run after the fixes, crash report | `expo-font` 14.0.12 is not thread-safe on iOS: an icon font was loading while icons asked which fonts are there. Released builds have it, too | Icon fonts are loaded behind the splash screen, before any icon is drawn |

Fixed as well, both cosmetic: in themed rounds the buttons on Home and in the start dialog stayed amber, and the
toast button on Ranking always said "Prost!".

Bug 15 cannot be triggered on purpose. The fix removes the situation in which it happens; the crash did not come
back in the runs after it.

The database now also checks changes to a running round: name, end, VIP and meeting point can only be changed the
way the app does it (migration `20261226000200`, pgTAP suite 20).

Open question, not changed: "Who Pays?" can pick somebody who has not had a drink. The message "Nobody has logged
any beers yet!" suggests it was once limited to people with a drink.

Still "beer" in every round: the messages about offline drinks, the badge descriptions and the pour animation.

## Simulator tests

Each test creates its own round in the local database, uses the app like a person, and compares the screen
with the database. 28 tests existed before; 23 are new. "Before" is the build of `main`.

### Ranking

| Test | What it checks | Before | After |
|---|---|---|---|
| `list_shows_order_leader_and_bars` | Order, leader and bar lengths | Pass | Pass |
| `lead_line_names_leader_since_and_changes` | Text on who leads since when, number of lead changes | Pass | Pass |
| `tie_keeps_the_earlier_leader` | On a tie the earlier one stays ahead | Pass | Pass |
| `long_press_opens_moderation_for_others_only` | Report/block menu for others, not for yourself | Pass | Pass |
| `row_opens_details_and_jumps_to_the_timeline` | Row details and the link to the timeline | Pass | Pass |
| `nobody_gets_a_medal_without_a_beer` | No medal at 0 beers | Pass | Pass |
| `timeline_draws_lines_and_lead_history` | Lines and lead history are drawn | Pass | Pass |
| `timeline_limits_to_five_people` | At most five lines, people can be swapped | Pass | Pass |
| `timeline_shows_dates_for_a_long_round` | Dates instead of times for long rounds | Pass | Pass |
| `more_beers_rank_first` | More beers rank higher, also after a lead change | **Fail** (bug 5) | Pass |
| `split_shows_counts_and_percentages` | Split view | Pass | Pass |
| `hints_below_three_beers` | Hints while there is too little data | Pass | Pass |
| `live_beers_change_chart_and_leader` | Beers of others appear live | Pass | Pass |
| `add_beer_in_the_app_updates_the_ranking` | Adding a beer in the app | Pass | Pass |
| `cold_link_to_ranking_updates_live` | Opening the ranking by link from a closed app | Pass | Pass |
| `another_round_starts_with_the_list` | A new round resets the view | Pass | Pass |
| `thousand_beers_hide_the_lead_but_keep_totals` | 1003 beers: totals stay right | Pass | Pass |
| `largest_text_size_keeps_the_ranking_usable` | Largest accessibility text size | Pass | Pass |

### Home and rounds

| Test | What it checks | Before | After |
|---|---|---|---|
| `home_shows_leader_total_and_bill` | Leader, total and price | Pass | Pass |
| `round_ends_and_a_new_one_starts_with_a_price` | End a round, start one with its own price | Pass | Pass |
| `bride_preset_sets_drinks_price_and_theme` (new) | Preset sets drink, price and colours | Pass (3) | Pass |
| `three_day_round_with_a_typed_name` (new) | Weekend round with its own name | Pass | Pass |
| `without_a_pass_the_prompt_shows_the_paywall` (new) | Without a pass the purchase options appear, nothing is started | Pass (4) | Pass |
| `a_round_of_strangers_does_not_replace_mine` (new) | Rounds of others stay out of my Home | **Fail** (bug 1) | Pass |
| `without_a_round_home_offers_to_start_or_join` (new) | Start and scan buttons, pass hint | Not run (bug 2) | Pass |
| `a_round_i_was_added_to_opens_on_home` (new) | A joined round appears on Home and in the ranking | Not run | Pass |
| `pull_to_refresh_finds_a_changed_round` (new) | Refresh without a live connection | **Fail** (bug 3) | Pass |
| `meeting_point_is_pinned_edited_and_cleared` (new) | Meeting point: save, change, remove | Pass (3) | Pass |
| `home_safe_counts_me_and_the_others` (new) | "Home Safe" for me and others | Pass | Pass |
| `vip_is_pinned_and_gets_a_quote` (new) | VIP and quote wall | Pass | Pass |
| `vip_shows_up_without_the_live_feed` (new) | VIP without a live connection | **Fail** (bug 4) | Pass |
| `bill_splits_the_vip_share_and_a_taxi` (new) | Bill with VIP and an extra, to the cent | **Fail** (bug 7) | Pass (9) |
| `who_pays_names_a_member` (new) | "Who Pays?" picks a member of the round | Pass | Pass |
| `poll_counts_votes_from_two_people` | Votes in a poll | Pass | Pass |
| `poll_from_a_preset_is_stored_and_closed` (new) | Poll from a template, closing it | Pass | Pass |
| `broadcast_reaches_everyone_else_once` (new) | "Notify All" creates one message for each other member | Pass | Pass |
| `prost_is_shown_and_can_be_returned` | Prost banner and reply | Pass | Pass |
| `export_opens_the_share_sheet` (new) | Export as a CSV file | Pass | Pass |

### History, past rounds, profile, settings

| Test | What it checks | Before | After |
|---|---|---|---|
| `history_removes_a_beer_after_confirmation` | Delete with confirmation | Pass | Pass |
| `history_comment_is_sent_with_one_tap` | Comment | Pass | Pass |
| `history_reaction_is_stored_and_taken_back` | Reaction on and off | Pass | Pass |
| `history_pull_shows_reactions_of_others` | Refresh shows reactions of others | Pass on the second try (5) | Pass (8) |
| `history_live_follows_what_others_take_back` | Live removal | Pass | Pass (8) |
| `comment_can_be_reported` (new) | Report a comment | Pass | Pass |
| `past_round_is_listed_and_can_be_toasted` (new) | Ended round is listed without a winner, toast on and off | Not completed (6) | Pass |
| `profile_opens_with_cost_and_estimate` (new) | Profile with cost and estimate | **Fail** (bug 12) | Pass |
| `estimate_counts_cocktails_higher_and_stops_at_five` (new) | Estimate by drink, "> 5‰" as the highest value | Not run (bugs 8, 9) | Pass |
| `settings_start_ends_the_running_round` (new) | Start from Settings asks first, then ends the old round | Pass | Pass |
| `member_is_added_once` (new) | Add a member, refuse the same name twice | Pass | Pass |
| `pour_animation_switch_survives_a_restart` | Setting is kept after a restart | Pass | Pass |
| `every_tab_and_sheet_opens` (new) | All six tabs and the sheets of Home open | Pass | Pass |

3. The first run failed because of the test itself, not the app: label in capitals, ":" typed as "Ö" on the
   German keyboard, scrolling past the button. Corrected and run again on the same build.
4. The behaviour is right, but the screenshot of this test showed bug 6.
5. The test could not scroll to a switch in Settings once; the next test did the same step and passed.
6. The app showed a cached round that an earlier test run had already deleted. The test now refreshes first.
7. The first run after the fixes stopped at bugs 13 to 15 and was repeated with a new build. After that build only
   button colours, the padding of four buttons and the toast text on Ranking changed; the tests of those screens
   ran again on the final build. In `every_tab_and_sheet_opens` the tool that reads the screen hung once for 60 s;
   the test then passed three times in a row.
8. Failed once because the test swiped past a switch in Settings. The scroll helper is now slower near its target.
9. Failed once because the test also read the total on Home behind the bill. The amounts on the bill were right.

## Not tested

- Scanning a QR code with the camera, receiving a push, real purchases and restoring them, haptics, sound:
  not possible in the simulator. They need a real device.
- Android.
- The hosted database. All database results are from local containers. The new migrations were first applied to a
  local copy of its data: no rows lost, no leader changed.
