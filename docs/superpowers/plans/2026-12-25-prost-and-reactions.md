# Live "Prost!" Toast & Emoji Reactions — Implementation Plan

**Goal:** Add an ephemeral 1-tap "Prost!" live toast across the active round (banner + glass-clink sound + haptics, rate-limited) and 1-tap preset emoji reactions (`🍻`, `😂`, `🔥`, `👏`) on beer feed entries in History.

**Architecture:**
- **Prost!** uses a dedicated Supabase Realtime Broadcast channel (`round_prost_${eventId}`) managed by one root-level provider/hook in `app/src/app/_layout.tsx` plus a pure cooldown/coalescing helper in `app/src/utils/liveProst.ts`. Zero DB tables.
- **Emoji Reactions** adds one normalized table (`public.beer_reactions`) with `pgTAP` tests, a single event-scoped query (`useEventReactions`) with optimistic toggle mutation (`useToggleReaction`), a pure summary helper (`app/src/utils/beerReactions.ts`), and a compact `BeerReactionBar` inside `BeerLogItemWithComments`.

**Tech Stack:** Expo 54, React Native, TypeScript, TanStack Query, Supabase Postgres/Realtime, `expo-audio`, `expo-haptics`, Jest, RNTL, pgTAP.

**Spec:** `docs/superpowers/specs/2026-12-25-prost-and-reactions-design.md`

## Global Constraints

- No new npm dependencies or native modules.
- UI copy and accessibility labels in English (ADR 0008); `"Prost!"` kept as the cheers keyword.
- Zero speed/pace/volume rewards (ADR 0005, ADR 0010).
- Graceful degradation when Supabase is unconfigured or offline (ADR 0006).
- Respect `blockedUserIds` from `moderation.ts` in both features.

---

### Task 1: Database migration & pgTAP tests for `beer_reactions`

**Files:**
- Create: `app/supabase/migrations/20261225000100_beer_reactions.sql`
- Create: `app/supabase/tests/database/18_beer_reactions.test.sql`

**Schema & Security Details:**
- Table `public.beer_reactions`:
  - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
  - `beer_id uuid NOT NULL REFERENCES public.beers(id) ON DELETE CASCADE`
  - `event_id uuid REFERENCES public.events(id) ON DELETE CASCADE`
  - `user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE`
  - `emoji text NOT NULL CHECK (emoji IN ('prost', 'laugh', 'fire', 'clap'))`
  - `created_at timestamptz NOT NULL DEFAULT now()`
  - `UNIQUE (beer_id, user_id, emoji)`
- `BEFORE INSERT` trigger `set_beer_reaction_event_id()` populates `NEW.event_id` from `public.beers` (cannot be spoofed).
- Indexes on `(event_id)`, `(beer_id)`, `(user_id)`.
- RLS:
  - `SELECT` for `anon, authenticated`: `USING (true)` (matches `comments`; easy to tighten alongside PR #7).
  - `INSERT` for `authenticated`: `public.owns_profile(user_id)` AND not a removed member of the beer's event.
  - `DELETE` for `authenticated`: `public.owns_profile(user_id)`.
- Add `public.beer_reactions` to `supabase_realtime` publication.

**Steps:**
- [ ] **Step 1:** Write migration `20261225000100_beer_reactions.sql`.
- [ ] **Step 2:** Write `18_beer_reactions.test.sql` covering allow-list CHECK, uniqueness, `event_id` auto-fill, `owns_profile` insert/delete enforcement, removed-member denial, and cascade deletes on beer & user removal.
- [ ] **Step 3:** Run `npm run db:check` (or Supabase local test suite if available). Expected: PASS.

---

### Task 2: Audio clink support (`audioService.playClink()`)

**Files:**
- Add: `app/assets/audio/clink.m4a` (short <15 KB bundled glass-clink sound)
- Modify: `app/src/services/audio.ts`
- Test: `app/src/services/__tests__/audio.spec.ts` (update or create)

**Details:**
- Manage a second lazy-loaded `clinkPlayer` inside `AudioService` (same `expo-audio` pattern as `player` for `psst.m4a`, sharing `isMuted` and `ready`).
- `playClink()`:
  - No-op on `Platform.OS === "web"`.
  - Triggers double-tap haptic (`Light` → 80ms → `Medium`) even when muted.
  - Rewinds & plays `clinkPlayer` when unmuted, with single reload fallback on error.

**Steps:**
- [ ] **Step 1:** Add bundled `app/assets/audio/clink.m4a`.
- [ ] **Step 2:** Write failing unit tests for `playClink()` (haptics fire when muted, audio plays when unmuted, web no-ops, reload fallback).
- [ ] **Step 3:** Implement `playClink()` in `app/src/services/audio.ts` and verify tests pass.

---

### Task 3: Pure helpers & state logic for Live "Prost!" (`liveProst.ts`)

**Files:**
- Create: `app/src/utils/liveProst.ts`
- Test: `app/src/utils/__tests__/liveProst.spec.ts`

**Interfaces:**
- Constants: `PROST_COOLDOWN_MS = 15_000`, `PROST_RECEIVE_COOLDOWN_MS = 3_000`, `PROST_BANNER_DURATION_MS = 3_500`, `PROST_MAX_AGE_MS = 30_000`.
- `parseProstPayload(raw: unknown, now?: number): ProstEvent | null` — validates shape, trims/clamps `senderName` (max 40 chars, fallback `"Someone"`), rejects stale timestamps.
- `shouldAcceptProst(event: ProstEvent, opts: { selfId?: string; blockedUserIds: string[] }): boolean`.
- `formatProstBannerText(senders: { id: string; name: string }[]): string` — coalesces 1 (`"Anna raised a glass — Prost!"`), 2 (`"Anna & Bob raised a glass — Prost!"`), or 3+ (`"Anna + 2 others — Prost!"`) deduplicated by sender id.
- `getCooldownRemainingMs(lastSentAt: number | null, now?: number): number`.

**Steps:**
- [ ] **Step 1:** Write failing unit tests for payload validation, stale rejection, blocked-user filtering, sender deduplication & coalescing, and cooldown math.
- [ ] **Step 2:** Implement `app/src/utils/liveProst.ts` and run Jest. Expected: PASS.

---

### Task 4: Root-level `ProstProvider`, `ProstBanner`, and `HomeHeader` button

**Files:**
- Create: `app/src/providers/ProstProvider.tsx` (holds single `round_prost_${eventId}` broadcast channel, exposes `sendProst`, `cooldownSeconds`, `canProst`, and active banner state)
- Create: `app/src/components/ui/ProstBanner.tsx` (animated slide-down toast with `"Prost back!"` button)
- Modify: `app/src/app/_layout.tsx` (wrap tabs with `ProstProvider` and render `<ProstBanner />` alongside `<OfflineBanner />`)
- Modify: `app/src/components/home/HomeHeader.tsx`, `app/src/app/index.tsx`, `app/src/ui/labels.ts`
- Test: `app/src/providers/__tests__/ProstProvider.spec.tsx`, `app/src/__tests__/ProstBanner.spec.tsx`, update `app/src/__tests__/HomeHeader.spec.tsx` & `app/src/__tests__/labels.spec.tsx`

**Details:**
- `sendProst()`:
  - Guards: active online round (`activeEvent && activeEvent.id !== "local"`), `currentUser`, not on cooldown.
  - Immediately sets cooldown, triggers local banner + `audioService.playClink()`, and calls `channel.send({ type: "broadcast", event: "prost", payload })`.
  - Channel uses `config: { broadcast: { self: false } }` to avoid double-triggering on sender.
- Receiving a broadcast:
  - Validates via `parseProstPayload` + `shouldAcceptProst`.
  - Coalesces into active banner (resets 3.5s auto-hide timer).
  - Calls `audioService.playClink()` only if `>= 3s` since last clink.
- `HomeHeader`: adds `Prost!` button (`labels.home.prost`, `testID="home.prost"`), shows countdown when cooling down (`"Prost! (12s)"`), hidden when no active round or offline `"local"` round.

**Steps:**
- [ ] **Step 1:** Add `labels.home.prost` in `app/src/ui/labels.ts`.
- [ ] **Step 2:** Write failing tests for `ProstProvider` (subscribes once per event, sends broadcast, enforces 15s cooldown, coalesces rapid incoming toasts, throttles audio to 3s, filters blocked users, cleans up channel on round switch).
- [ ] **Step 3:** Implement `ProstProvider.tsx` and `ProstBanner.tsx`.
- [ ] **Step 4:** Wire into `_layout.tsx`, `HomeHeader.tsx`, and `index.tsx`.
- [ ] **Step 5:** Run `npx jest liveProst ProstProvider ProstBanner HomeHeader homeScreen labels`. Expected: PASS.

---

### Task 5: Emoji Reactions service, pure summary helper, and React Query hooks

**Files:**
- Create: `app/src/utils/beerReactions.ts`
- Create: `app/src/services/reactions.ts`
- Create: `app/src/hooks/useReactionsQuery.ts`
- Modify: `app/src/services/types.ts`, `app/src/hooks/query.ts`
- Test: `app/src/utils/__tests__/beerReactions.spec.ts`, `app/src/services/__tests__/reactions.spec.ts`, `app/src/hooks/__tests__/useReactionsQuery.spec.tsx`

**Interfaces:**
- `ReactionEmoji = "prost" | "laugh" | "fire" | "clap"`
- `BeerReaction = { id: string; beer_id: string; event_id: string | null; user_id: string; emoji: ReactionEmoji; created_at: string }`
- `getReactionsByEvent(eventId: string): Promise<BeerReaction[]>` (returns `[]` on missing table)
- `addBeerReaction(beerId: string, userId: string, emoji: ReactionEmoji): Promise<BeerReaction>` (handles `23505` duplicate idempotently)
- `removeBeerReaction(beerId: string, userId: string, emoji: ReactionEmoji): Promise<void>`
- `summarizeReactions(reactions: BeerReaction[], beerId: string, currentUserId?: string, blockedUserIds?: string[])`
- `useEventReactions(eventId?: string)` and `useToggleReaction(eventId?: string)` (optimistic add/remove in event cache + rollback on error + light haptic).

**Steps:**
- [ ] **Step 1:** Write failing unit tests for `summarizeReactions`, service CRUD/error handling, and `useToggleReaction` optimistic updates & rollback.
- [ ] **Step 2:** Implement `beerReactions.ts`, `reactions.ts`, and `useReactionsQuery.ts`; export hooks from `hooks/query.ts`.
- [ ] **Step 3:** Run `npx jest beerReactions reactions useReactionsQuery`. Expected: PASS.

---

### Task 6: `BeerReactionBar` UI & History realtime integration

**Files:**
- Create: `app/src/components/features/BeerReactionBar.tsx`
- Modify: `app/src/components/features/BeerLogItemWithComments.tsx`
- Modify: `app/src/app/history.tsx`
- Test: `app/src/__tests__/BeerReactionBar.spec.tsx`, update `app/src/__tests__/historyScreen.spec.tsx` (or `BeerLogItemWithComments` tests)

**Details:**
- `HistoryScreen` fetches `useEventReactions(activeEvent?.id)` once at screen level and passes `reactions` (or beer-scoped slice) + `onToggleReaction` down to `BeerLogItemWithComments` — zero N+1 queries even with 50+ beers in the list.
- Add `postgres_changes` listener for `table: "beer_reactions"` filtered by `event_id=eq.${activeEvent.id}` on the existing `beers_history_changes:${activeEvent.id}` channel in `history.tsx` to invalidate `REACTION_QUERY_KEYS.byEvent(activeEvent.id)`.
- `BeerReactionBar`: renders the 4 emoji pills (`🍻`, `😂`, `🔥`, `👏`) in a single compact row inside the card footer above/next to `CommentButton`; shows count only when `> 0`, highlights active pills in amber tint, disables on optimistic (`temp-`) beers or when no `currentUser`.

**Steps:**
- [ ] **Step 1:** Write failing tests for `BeerReactionBar` (renders all 4 emojis, shows counts, highlights own reactions, calls toggle on press, hides blocked users' reactions, disables on optimistic beers, accessible labels).
- [ ] **Step 2:** Implement `BeerReactionBar.tsx` and integrate into `BeerLogItemWithComments.tsx` and `history.tsx`.
- [ ] **Step 3:** Run full verification: `cd app && npm run typecheck && npm run lint && npm test -- --watchAll=false`. Expected: PASS.

---

## Review Focus & Edge Cases

- **Channel collision:** `round_prost_${eventId}` is separate from `home_beers_changes_${eventId}` and mounted once at `_layout.tsx` so navigating tabs never tears it down.
- **No N+1 queries:** Reactions load once per active event (`useEventReactions`), not once per `FlatList` row.
- **Blocked users:** Filtered out for both live `Prost!` broadcasts and feed reactions.
- **Offline / local round:** `Prost!` button hidden on `activeEvent.id === "local"`; missing `beer_reactions` table degrades to empty array without crashing.
- **Sound mute:** `playClink()` shares `psst_sound_muted`, while haptics still fire for silent bar nights.
