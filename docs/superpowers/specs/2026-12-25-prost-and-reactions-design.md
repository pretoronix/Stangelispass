# Live "Prost!" Toast & Emoji Reactions: Design

**Why:** Logging a beer in the feed is currently quiet unless someone writes a comment, and there is no playful group ritual for raising a glass together during an active round.

## Design

### 1. 1-Tap "Prost!" Live Toast (ephemeral realtime broadcast)

- **Trigger:** A `Prost!` button in `HomeHeader` (active online round only, signed-in profile).
- **Delivery:** Broadcasts `{ senderId, senderName, sentAt }` on a dedicated Supabase Realtime broadcast channel (`round_prost_${eventId}`), owned by a single root-level hook in `_layout.tsx` so it is visible across every tab and never collides with `home_beers_changes_${eventId}`.
- **Feedback:**
  - Plays a short bundled glass-clink sound (`assets/audio/clink.m4a`) via `audioService.playClink()`, respecting the existing mute toggle, plus a double-tap haptic even when muted.
  - Displays a top slide-down `ProstBanner` (`"🍻 Anna raised a glass — Prost!"`) for 3.5 seconds, dismissible on tap.
  - Includes a quick **"Prost back!"** action right on the banner when the recipient is not on cooldown.
  - Multiple toasts arriving within 3 seconds coalesce into one banner (`"🍻 Anna & Bob — Prost!"` / `"🍻 Anna + 2 others — Prost!"`) instead of spamming sounds.
- **Anti-spam & Safety:**
  - Sender cooldown: 15 seconds (button displays remaining seconds).
  - Receiver audio/haptic throttle: at most once every 3 seconds; stale payloads (>30s) ignored.
  - Respects `blockedUserIds` from `moderation.ts` (silently ignores broadcasts from blocked users).
  - No free-text payload: zero UGC moderation risk.
  - No DB writes: purely ephemeral realtime broadcast.

### 2. 1-Tap Emoji Reactions on Feed Entries

- **Preset set:** Four fixed keys stored in Postgres and rendered in the feed footer of `BeerLogItemWithComments`:
  - `prost` (`🍻`), `laugh` (`😂`), `fire` (`🔥`), `clap` (`👏`).
- **Interaction:** Tapping a pill toggles the user's own reaction with an optimistic UI update and a light haptic tap. Users can add multiple distinct emojis to the same beer; tapping an active pill removes it.
- **Data & Realtime:**
  - New table `public.beer_reactions` with `UNIQUE (beer_id, user_id, emoji)` and `CHECK (emoji IN ('prost', 'laugh', 'fire', 'clap'))`.
  - Denormalized `event_id` auto-populated by a `BEFORE INSERT` trigger from `public.beers` so clients cannot spoof `event_id`, enabling a single `getReactionsByEvent(eventId)` query (no N+1 per card) and event-scoped realtime invalidation on `beers_history_changes:${eventId}`.
  - RLS mirrors `public.comments`: `owns_profile(user_id)` on `INSERT`/`DELETE`, blocks removed event members on `INSERT`, `ON DELETE CASCADE` on both `beers` and `users`.
  - Reactions from `blockedUserIds` are filtered out in the UI helper.

## App Store & ADR Compliance

- **No drinking pace or quantity incentives** (ADR 0005, ADR 0010): neither "Prost!" nor reactions grant points, streaks, or badges tied to consumption volume/speed.
- **Zero UGC risk** (Guideline 1.2): preset emojis and fixed toast phrasing only; blocked users remain hidden.
- **Offline / unconfigured resilience** (ADR 0006): missing table or offline state degrades gracefully (empty reactions, disabled `Prost!` on local-only rounds).
- **English UI** (ADR 0008): all labels, banner text, and accessibility labels are English (with `"Prost!"` as the brand/cultural cheers term).

## Non-Goals

- Push notifications for "Prost!" or reactions (live in-app toast only; avoids notification fatigue and Guideline 1.4.3 issues).
- Custom / free-form emoji picker or custom toast messages.
- Reactions on comments or Wall of Fame cards (Wall of Fame already has `toasts`).
- Persisting "Prost!" history in the database.

## Coordination Note (PR #7 `fix/independent-groups`)

- Migration timestamp `20261225000100` intentionally sorts after PR #7's `20261224000500_independent_groups.sql`.
- If PR #7 merges first or later, `beer_reactions` SELECT policy can be tightened from `USING (true)` to the same event-membership predicate used for `comments`.
