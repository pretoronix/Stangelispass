# Join by QR Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** scanning the invite code with the phone's camera brings a friend into the round.

**Architecture:** the code holds a Universal Link. `+native-intent` keeps an opened link until Home can handle it, and Home
passes it to the existing scan handler. A trigger on the server closes rounds that are over to new people.

**Tech Stack:** Expo Router, React Native, Supabase Postgres, static HTML on Vercel, Jest, pgTAP.

**Spec:** `docs/superpowers/specs/2027-01-02-join-by-qr-code-design.md`

## Global Constraints

- Never edit a migration that has shipped.
- The website stays plain HTML and CSS: no JavaScript, no external files.
- Texts in the app are English.

## Review Focus

- The app is opened by the link while it was closed: the profile is not loaded yet and the age question may be open (Task 3).
- Somebody who is already in the round scans again, also when its time is over: no error, nothing changes (Tasks 1, 3).
- A link with a damaged or foreign address opens the app normally (Task 2).
- The app id in the website's file, the app's entitlement and the link's address belong together (Task 2).

---

### Task 1: Who can join until when

**Files:**
- Create: `app/supabase/migrations/20270102000200_join_running_rounds.sql`
- Test: `app/supabase/tests/database/29_join_running_rounds.test.sql`

**Interfaces:**
- Produces: joining a round that is over fails with code `P0001`, message `round_over`.

- [ ] Failing pgTAP suite, migration, all suites green, commit.

### Task 2: The link and the page

**Files:**
- Create: `app/src/utils/inviteLink.ts`, `web/legal/public/join.html`,
  `web/legal/public/.well-known/apple-app-site-association`
- Modify: `app/src/utils/scanPayload.ts`, `app/src/components/features/InviteModal.tsx`, `app/app.json`,
  `web/legal/vercel.json`, `web/legal/README.md`

**Interfaces:**
- Produces: `buildInviteLink(eventId: string): string`; `parseInviteLink(url: string): { eventId: string } | null`;
  `isInviteUrl(url: string): boolean`; `parseScanPayload(link)` gives `{ type: "join_event", eventId }`.

- [ ] Failing tests for building, reading and the matching ids, implement, commit.

### Task 3: Opening the app with the link

**Files:**
- Create: `app/src/utils/pendingInvite.ts`, `app/src/app/+native-intent.ts`, `app/src/hooks/home/useInviteLink.ts`,
  `app/src/utils/joinFailed.ts`
- Modify: `app/src/app/index.tsx`, `app/src/hooks/home/useScanHandler.ts`, `app/src/hooks/home/useEventActions.ts`

**Interfaces:**
- Consumes: `parseInviteLink`, `isInviteUrl` (Task 2), `round_over` (Task 1).
- Produces: `redirectSystemPath({ path, initial }): string`; `setPendingInvite(link: string | null)`, `usePendingInvite()`;
  `showJoinFailed(error, eventId, userId): Promise<void>`.

- [ ] Failing tests for each, implement, commit.

### Task 4: Check everything

- [ ] In parallel: Jest, `npx tsc --noEmit`, lint, coverage ratchet, database tests; look at the page and the invite on a
  phone-sized screen.
- [ ] Add the release steps to `docs/deployment/app-store-todo.md`, read the whole diff against the spec, push and open a
  draft pull request.
