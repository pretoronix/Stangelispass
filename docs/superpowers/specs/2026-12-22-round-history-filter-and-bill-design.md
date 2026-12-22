# Round history filter and shareable round bill: design

**Date:** 2026-12-22
**Status:** Built overnight on request, open for review. The choices below were made without a conversation; each one is a proposal.

## Why

- **History filter:** the roadmap lists "Wall of Fame filters (by month, by user, by event type)". After a season of rounds the list is long and there is no way to find one.
- **Round bill:** the app knows the price per beer and who logged what, but only shows the total. At the end of the night someone still works out by hand who owes how much.

## Goals

1. Find a past round by name and by year on the "Round History" screen.
2. Share a plain-text bill of the active round, with one amount per person, from the home screen.

## Non-goals and limits

- No filter by winner and no beer counts in either feature. The history deliberately hides who drank most (App Store Guideline 1.4.3, see `WallOfFame.tsx`).
- The bill lists people alphabetically, never by amount, and shows amounts only.
- The app does not handle payments. The bill is text for the share sheet.
- No database change, no new package, no new native module.

## Approaches

**History filter**
- *Filter the loaded list on the phone (chosen).* The screen already loads all rounds. Works offline and needs no server change.
- *Filter in the database query.* Only pays off with thousands of rounds.

**Round bill**
- *Plain text in the system share sheet (chosen).* Works in every messenger, can be edited before sending, and matches "Share Leaderboard".
- *Image card.* Looks nicer, but amounts cannot be copied or corrected.
- *Settle-up with "A pays B".* Needs to know who paid what, which the app does not record.

## Behaviour

**History filter**
- A search field ("Search rounds") and one chip per year that has rounds, newest first, after an "All" chip.
- Search ignores case, accents and surrounding spaces ("zurich" finds "Zürich").
- The controls appear only when there are at least 2 rounds. Year chips appear only when the rounds span at least 2 years.
- No match: "No rounds match your search." with a "Clear filters" button. An empty history keeps "No past rounds yet."
- If the selected year disappears after a refresh, the filter falls back to "All".

**Round bill**
- "Share Bill" button in the round actions, next to "Who Pays?".
- Text:

  ```text
  Night Out: round bill

  Alice: 10.00 CHF
  Bob: 5.00 CHF

  Total: 15.00 CHF
  Based on the beers logged in Stängelispass at 5.00 CHF each.
  ```

- People without beers are left out. Two people with the same name stay two lines.
- The total is the sum of the lines shown.
- Nothing logged yet: an alert "No Bill Yet", nothing is shared.
- Web: copy to the clipboard, or show the text if that fails, as "Share Leaderboard" does.

## Undo

Each feature is one commit and can be reverted on its own.
