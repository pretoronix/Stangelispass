# Weekend Rounds Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a round lasts the whole weekend, also when nobody thought of it at the start.

**Architecture:** a default for the pass type when a start dialog opens, and one server function that turns a one-day round
into a 3-day round, called from Home.

**Tech Stack:** Expo / React Native, TanStack Query, Supabase Postgres, Jest, pgTAP.

**Spec:** `docs/superpowers/specs/2027-01-02-weekend-rounds-design.md`

## Global Constraints

- Never edit a migration that has shipped. The migration must be live before the app build.
- Texts in the app are English and use the drink word of the round.
- Tests pass on every day of the week.

## Review Focus

- "Extend" is tapped twice or the answer got lost: the round is extended once (Task 1).
- The round was ended or the third day is over: nothing changes and the organizer is told (Tasks 1, 3).
- The app stays open from Thursday to Friday: the dialog preselects by the day it is opened (Task 2).
- The placeholder round without a connection cannot be extended (Task 3).

---

### Task 1: `extend_round`

**Files:**
- Create: `app/supabase/migrations/20270102000100_extend_round.sql`
- Test: `app/supabase/tests/database/24_extend_round.test.sql`

**Interfaces:**
- Produces: `extend_round(p_event_id UUID) RETURNS JSONB`: `{ok: true, event}` or `{ok: false, reason: 'not_extendable'}`;
  `42501` for everybody who may not manage the round.

- [ ] Failing pgTAP suite, migration, all suites green, commit.

### Task 2: Preselect "Weekend"

**Files:**
- Modify: `app/src/utils/startRound.ts`, `app/src/hooks/home/useEventActions.ts`,
  `app/src/hooks/settings/useEventManagement.ts`

**Interfaces:**
- Produces: `getDefaultPassType(date = new Date()): PassType`, "week" from Friday to Sunday, else "day".

- [ ] Failing tests for both dialogs on a Thursday and a Friday, implement, commit.

### Task 3: "Extend" on Home

**Files:**
- Modify: `app/src/utils/roundExpiry.ts`, `app/src/services/events/lifecycle.ts`, `app/src/components/home/HomeHeader.tsx`,
  `app/src/app/index.tsx`, `app/src/hooks/home/useHomeStats.ts`, `app/src/ui/labels.ts`
- Create: `app/src/hooks/home/useExtendRound.ts`

**Interfaces:**
- Produces: `getExtendedEnd(event, now?): Date | null`, null when it cannot be extended;
  `extendRoundInSupabase(eventId: string): Promise<void>`; `showRoundExpired(event, canCloseEvent)`.

- [ ] Failing tests for the rule, the request, the button and the messages, implement, commit.

### Task 4: Check everything

- [ ] In parallel: Jest (also with the date moved to a weekday), `npx tsc --noEmit`, `npx eslint .`, coverage ratchet,
  database tests.
- [ ] Read the whole diff once more against the spec, then push and open a draft pull request.
