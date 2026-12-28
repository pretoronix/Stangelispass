# Test Report, 2026-12-28

Test of the newest version before the next App Store submission: every function on the iOS simulator, the server
with real logins, other devices, and the store texts. How to run the simulator tests:
[simulator-tests.md](simulator-tests.md). Plan: [2026-12-28-pre-submission-test.md](../superpowers/plans/2026-12-28-pre-submission-test.md).

> **Result:** every check passes after the fixes, except two known minor points on the server. The whole simulator suite passed in one run, 88 of 88.
> Not ready to submit yet: the fixes are not released, and the check on a real iPhone is open, see
> [Before the submission](#before-the-submission).

## Setup

| | |
|---|---|
| Code tested | `main` at `60039b6` plus PR #9 (`29f6bd0`), then the fixes below |
| Main device | Simulator `SP-QA-1`, iPhone 17 Pro, iOS 26.5 |
| Other devices | iPhone 17e, iPhone 17 Pro Max, iPad Air 11-inch (iPhone app on iPad), all iOS 26.5 |
| Backend | Local Supabase in Docker with the demo data, never the hosted project |

## Checks

| Check | Before the fixes | After the fixes |
|---|---|---|
| Types, lint, coverage of changed files | Pass | Pass |
| Unit and component tests | 2284 passed, 17 skipped, 1 todo | 2292 passed, 17 skipped, 1 todo |
| Database tests (pgTAP) | 15 of 15 suites | 16 of 16 suites |
| Server with real anonymous logins | 41 of 47 | 44 of 47 (1) |
| Simulator tests | 51 of 51 (the old suite) | 88 of 88 in one run |
| 50 app starts in a row | | 50 of 50, tab bar after 2.0 to 2.8 s, no crash |
| iPhone 17e and 17 Pro Max: tabs, start dialog, paywall, bill, comment with keyboard | | Nothing cut off |
| iPad: age question, round, beer, purchase options, comment, legal link, account deletion | | Pass, by hand (2) |
| Light appearance, English (US) settings | | Pass |
| Maps, taxi search, Uber website, legal links, badges, window at the end of a round | | Pass, by hand |
| Admin reset: Cancel changes nothing, confirming deletes all rounds and keeps the profiles | | Pass, by hand |

1. The three that fail are two known minor points, left for after the release and reported to the owner.
2. AXe cannot read inside an app window on the iPad, so this path is not automated.

## Bugs found and fixed

| # | Bug | Found by | Fix |
|---|---|---|---|
| 1 | Photo files, polls and VIP quotes stayed on the server after the account was deleted | Server test | Migration `20261228000100`, and the app names them before deleting |
| 2 | A second organizer could remove or demote the owner of a round | Server test | Same migration |
| 3 | With a server that does not answer, the round disappeared 15 s after the start: only a spinner, then a "Local Round" | Simulator | The round loaded last stays visible |
| 4 | Home still said "Active for 1 day" after the time of the round was over | Simulator | Home changes by itself at that moment |
| 5 | For a removed member the app offered "Add Beer", which the server always refuses | Simulator | The app explains it and says how to add the person again |
| 6 | At the largest text size nobody could be picked on Add, and the bill on Home was cut off | Pro Max | Text on Add grows up to 1.4 times, the totals on Home wrap |
| 7 | "Share" on Ranking sent the same link twice | Screenshot | One link |
| 8 | Permission texts named a function that does not exist any more; the privacy manifest did not list purchases | Review of the store package | Corrected |
| 9 | Store description, review notes, privacy answers and legal pages described an older version | Review of the store package | Corrected in `docs/deployment/store-listing-copy.md` and `web/legal` |

The review notes were wrong at one step: a reviewer who followed them could not comment as the second person.
`reviewer_can_follow_the_review_notes` now runs them word for word.

## Left as it is (minor)

- Right after an installation, very fast typing can lose the last letters of "Your name". Not seen at normal speed.
- The menu for a photo says "Report this member" instead of the name.
- German words in the English app: "Groom JGA", "Bride JGA", "Joint JGA". The legal pages exist in German only.
- At the largest text size the initials in the round pictures of people are cut off.
- After the admin reset, Settings says "No user selected" until the app is started again. Admins only.
- "I am under 18" locks the app for good, also after a new installation. Intended; the review notes warn about it.

## Not tested

| What | Why | Where instead |
|---|---|---|
| Purchases, Restore | No sandbox account in the simulator | iPhone, TestFlight |
| Scanning a QR code, taking a photo | No camera | iPhone |
| Push banners with the app closed or in the background | The app asks for the permission on real devices only | iPhone |
| Airplane mode | The simulator uses the network of the Mac | iPhone |
| Sound, vibration, Uber app | Not in the simulator | iPhone |
| iOS older than 26, Android | No such simulator here | Open |

## Before the submission

1. Merge PR #9 and the fixes, then run the open migrations on production (backup first).
2. Deploy the legal pages.
3. Build for TestFlight and go through the iPhone list (Task 11 of the plan).
4. App Store Connect: new texts, "Photos" in App Privacy, the 5 new screenshots and 2 new pictures for the purchases (`docs/deployment/screenshots`, captions still to be added).
5. Submit the version together with both purchases.
