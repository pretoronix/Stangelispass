# Offline Drinks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** drinks logged with bad or no reception keep their real time and are never lost.

**Architecture:** the offline queue already exists (`useOfflineMutations`, `useOfflineQueueProcessor`). It now sends the
time of each drink, also takes drinks the server did not answer, and the saved query cache lives long enough to pick
the round and its people. One migration lets the server accept a checked time.

**Tech Stack:** Expo / React Native, TanStack Query with AsyncStorage, Supabase Postgres, Jest, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-31-offline-drinks-design.md`

## Global Constraints

- Never edit a migration that has shipped; start from the newest definition of a function (`docs/development/agents.md`).
- Migration and app build must work in any order.
- Texts in the app are English and use the drink word of the round (`drinkWord`, `getDrinkMode`).
- Never weaken an assertion to get green.

## Review Focus

- The clock of the phone runs ahead: the drink gets the server time, not a future one (Task 1).
- A stamp is redeemed with a time in the past: it still is one drink only (Task 1).
- The drink was stored but the answer got lost: sent again under the same id, it counts once (Task 3).
- A queued item without a readable time, e.g. from a damaged store: the drink is sent without a time (Task 2).
- The refresh fails and the app is closed: the round is still there at the next start (Task 4).

---

### Task 1: The server accepts a checked time

**Files:**
- Create: `app/supabase/migrations/20261231000100_drink_time_from_phone.sql`
- Test: `app/supabase/tests/database/23_drink_time_from_phone.test.sql`

**Interfaces:**
- Produces: `INSERT INTO beers (..., created_at)` keeps a time in the past for the owner of the profile and for
  organizers; `event_game_stats.last_beer_at` is the newest `created_at`.

- [x] Write the pgTAP suite with a round that started 3 days ago: own drink 2 days ago is kept; organizer for a member
  is kept; future, missing, no round and by stamp become `now()`; before the start becomes the start; a second drink
  for the same stamp is refused with `42501`; `last_beer_at` stays at the newest after a late drink and after a delete.
- [x] Run `app/scripts/db-test-local.sh`: the new suite fails, the other 16 pass.
- [x] Redefine `beers_server_created_at()` (from `20261224000100`), `update_event_game_stats()` and
  `recompute_event_game_stats(UUID)` (from `20261226000100`, only `last_beer_at` changes to `GREATEST`).
- [x] Run it again: 17 of 17 pass. Commit.

### Task 2: The app sends the time

**Files:**
- Modify: `app/src/services/beers/addBeer.ts`, `app/src/hooks/useOfflineMutations.ts`,
  `app/src/hooks/useOfflineQueueProcessor.ts`, `app/src/hooks/useBacEstimate.ts`
- Test: `app/src/services/__tests__/addBeer.spec.ts`, `app/src/__tests__/useOfflineQueueProcessor.spec.ts`,
  `app/src/hooks/__tests__/useBacEstimate.spec.tsx`

**Interfaces:**
- Produces: `addBeer(userId, addedBy, eventId, beerId?, loggedAt?: string)` inserts `created_at` only when given;
  `loggedAtOf(mutation: OfflineMutation): string | undefined`, ISO time, `undefined` when unreadable.

- [x] Failing tests: `addBeer` inserts the given time; the processor passes the time of the queued drink, and none when
  it is unreadable; a drink queued one hour ago counts 0.09‰ instead of 0.24‰ (80 kg, male).
- [x] Implement, run the three files, commit.

### Task 3: A weak signal keeps the drink

**Files:**
- Modify: `app/src/hooks/add/useAddBeerAction.ts`
- Test: `app/src/hooks/add/__tests__/addHooks.spec.tsx`, `app/src/__tests__/drinkWords.spec.tsx`

**Interfaces:**
- Consumes: `addOfflineMutation({ type: "addBeer", data: { userId, addedBy, eventId, beerId } })`.

- [x] Failing tests: for a lost connection, a timeout, an error page and a missing sign-in the drink is queued under the
  id that was sent, the person is deselected and the alert is titled `Saved on This Phone`. A refusal (`42501`) and
  other errors queue nothing.
- [x] Implement; the ref that remembered an unconfirmed drink for the next tap and the `Already Saved` alert are no
  longer needed. Run, commit.

### Task 4: The phone remembers the round

**Files:**
- Create: `app/src/utils/roundQueryKeys.ts` (list moved from `useAppProviderState.ts`)
- Modify: `app/src/providers/QueryProvider.tsx`, `app/src/providers/useAppProviderState.ts`
- Test: `app/src/__tests__/QueryProvider.spec.tsx`, `app/src/__tests__/rememberedRound.spec.tsx`

- [x] Failing tests with the real cache library: the people are there 3 days later without a connection, and after a
  failed refresh and a restart; 8 days later they are gone. Only the queries for the round and its people are saved
  after a failed refresh: the alcohol estimate relies on knowing that its drinks are not up to date.
- [x] Implement, run, commit.

### Task 5: Check everything

- [x] In parallel: Jest, `npx tsc --noEmit`, `npx eslint .`, coverage ratchet, database tests.
- [ ] Read the whole diff once more against the spec, then push and open a draft pull request.
