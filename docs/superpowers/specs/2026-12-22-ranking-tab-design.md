# Ranking Tab: Design and Steps

**Why:** the ranking sat at the bottom of Home, below buttons, totals and cards. It should be one tap away.

## Design (approved)

- New bottom tab "Ranking" (trophy) between Add and History; six tabs in total.
- It lists the active round: own row highlighted, pull to refresh, long press on others to report or block.
- "Share Leaderboard" moves from Home to this tab, labelled "Share" so the round name fits on small phones.
- Home loses the list and its title; it keeps the "Leader: ..." line and the totals.
- Without an active round the tab says so.
- The responsible-drinking notice is shown on both screens.

**Non-goals:** shared leaderboard links (`leaderboard/[eventId]`), QR scanning, database.

## Approaches

- *Sixth bottom tab (chosen):* always one tap away; the bar is tighter on small phones.
- *Overview / Ranking switch on Home:* no extra tab, but easier to miss.

## Decisions

- Route is `ranking`, so it cannot be confused with the public `leaderboard/[eventId]`.
- Realtime stays subscribed on Home only. Both screens read the same query cache, and Supabase channels are shared by name, so a second subscription would conflict.
- Sharing moves from `useHomeActions` to its own hook, `useShareLeaderboard(eventId)`.

## Steps

- [x] Tests: `rankingScreen.spec.tsx`, `useShareLeaderboard.spec.ts`, tab order, Home without the list
- [x] `app/ranking.tsx`, tab registration, `useShareLeaderboard`
- [x] Remove list, title, share button and report sheet from Home
- [x] Full test suite, types, lint, look at it in a browser
