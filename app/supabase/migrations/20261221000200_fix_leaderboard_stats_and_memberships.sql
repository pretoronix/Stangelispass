-- Migration: 20261221000200_fix_leaderboard_stats_and_memberships.sql
--
-- Fixes three bugs affecting per-event leaderboards, broadcasts, and event access:
--   1. Logging a beer for a user did not ensure an `event_memberships` row, so
--      participants were excluded from event broadcasts and (under
--      20261221000100_appstore_compliance_hardening.sql) from polls/moments/VIP.
--   2. `update_event_game_stats()` awarded +3 lead-change bonus points on the
--      very first beer (`current_leader.user_id IS NULL`), skewing the leader
--      and disagreeing with `events.current_leader`.
--   3. `trigger_update_event_game_stats` only fired on INSERT, so deleting a
--      beer left stale stats and leader state.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Ensure beer participants have an event_memberships row (never overwrites
--    owner/admin roles or re-activates removed members).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.ensure_beer_user_event_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.event_id IS NOT NULL AND NEW.user_id IS NOT NULL THEN
    INSERT INTO public.event_memberships (
      event_id,
      user_id,
      role,
      status,
      invited_by,
      joined_at
    )
    VALUES (
      NEW.event_id,
      NEW.user_id,
      'member',
      'active',
      NEW.added_by,
      COALESCE(NEW.created_at, now())
    )
    ON CONFLICT (event_id, user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_beer_user_event_membership() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ensure_beer_user_event_membership_trigger ON public.beers;
CREATE TRIGGER ensure_beer_user_event_membership_trigger
  AFTER INSERT ON public.beers
  FOR EACH ROW
  EXECUTE FUNCTION public.ensure_beer_user_event_membership();

-- Backfill memberships for existing beer participants without altering existing rows.
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at)
SELECT b.event_id,
       b.user_id,
       'member',
       'active',
       NULL,
       MIN(b.created_at)
  FROM public.beers b
 WHERE b.event_id IS NOT NULL
   AND b.user_id IS NOT NULL
 GROUP BY b.event_id, b.user_id
ON CONFLICT (event_id, user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Recompute helper for deletes (and backfill).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.recompute_event_game_stats_for_user(
  p_event_id UUID,
  p_user_id UUID
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
  v_prev_ts TIMESTAMPTZ := NULL;
  v_beer_count INT := 0;
  v_streak INT := 0;
  v_longest INT := 0;
  v_streak_bonus INT := 0;
  v_last_at TIMESTAMPTZ := NULL;
  v_lead_changes INT := 0;
BEGIN
  IF p_event_id IS NULL OR p_user_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(lead_changes, 0)
    INTO v_lead_changes
    FROM public.event_game_stats
   WHERE event_id = p_event_id
     AND user_id = p_user_id;

  FOR v_row IN
    SELECT created_at
      FROM public.beers
     WHERE event_id = p_event_id
       AND user_id = p_user_id
     ORDER BY created_at ASC, id ASC
  LOOP
    v_beer_count := v_beer_count + 1;
    IF v_prev_ts IS NULL OR v_row.created_at IS NULL THEN
      v_streak := 1;
    ELSIF v_row.created_at - v_prev_ts <= interval '30 minutes' THEN
      v_streak := v_streak + 1;
    ELSE
      v_streak := 1;
    END IF;

    v_streak_bonus := v_streak_bonus + CASE
      WHEN v_streak = 3 THEN 1
      WHEN v_streak = 5 THEN 2
      WHEN v_streak = 7 THEN 3
      ELSE 0
    END;

    v_longest := GREATEST(v_longest, v_streak);
    v_prev_ts := v_row.created_at;
    v_last_at := COALESCE(v_row.created_at, v_last_at);
  END LOOP;

  IF v_beer_count = 0 THEN
    DELETE FROM public.event_game_stats
     WHERE event_id = p_event_id
       AND user_id = p_user_id;
    RETURN;
  END IF;

  INSERT INTO public.event_game_stats (
    event_id, user_id, beer_count, points, streak_count, longest_streak, last_beer_at, lead_changes
  )
  VALUES (
    p_event_id,
    p_user_id,
    v_beer_count,
    v_beer_count + v_streak_bonus + (v_lead_changes * 3),
    v_streak,
    v_longest,
    v_last_at,
    v_lead_changes
  )
  ON CONFLICT (event_id, user_id)
  DO UPDATE SET
    beer_count = EXCLUDED.beer_count,
    points = EXCLUDED.points,
    streak_count = EXCLUDED.streak_count,
    longest_streak = EXCLUDED.longest_streak,
    last_beer_at = EXCLUDED.last_beer_at,
    lead_changes = EXCLUDED.lead_changes;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_event_game_stats_for_user(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Update `update_event_game_stats()` for INSERT + DELETE and consistent
--    leader tracking (no +3 bonus on the very first beer).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_event_game_stats()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_id UUID;
  prior_last TIMESTAMPTZ;
  prior_streak INT;
  next_streak INT;
  streak_bonus INT;
  leader_rec RECORD;
  current_leader RECORD;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_event_id := OLD.event_id;
    IF v_event_id IS NULL OR OLD.user_id IS NULL THEN
      RETURN OLD;
    END IF;
    PERFORM public.recompute_event_game_stats_for_user(v_event_id, OLD.user_id);
  ELSE
    v_event_id := NEW.event_id;
    IF v_event_id IS NULL OR NEW.user_id IS NULL THEN
      RETURN NEW;
    END IF;

    INSERT INTO public.event_game_stats(event_id, user_id)
    VALUES (v_event_id, NEW.user_id)
    ON CONFLICT (event_id, user_id) DO NOTHING;

    SELECT last_beer_at, streak_count
      INTO prior_last, prior_streak
      FROM public.event_game_stats
     WHERE event_id = v_event_id
       AND user_id = NEW.user_id
       FOR UPDATE;

    IF prior_last IS NULL OR NEW.created_at IS NULL THEN
      next_streak := 1;
    ELSIF NEW.created_at - prior_last <= interval '30 minutes' THEN
      next_streak := COALESCE(prior_streak, 0) + 1;
    ELSE
      next_streak := 1;
    END IF;

    streak_bonus := CASE
      WHEN next_streak = 3 THEN 1
      WHEN next_streak = 5 THEN 2
      WHEN next_streak = 7 THEN 3
      ELSE 0
    END;

    UPDATE public.event_game_stats
       SET beer_count = beer_count + 1,
           points = points + 1 + streak_bonus,
           streak_count = next_streak,
           longest_streak = GREATEST(COALESCE(longest_streak, 0), next_streak),
           last_beer_at = COALESCE(NEW.created_at, NOW())
     WHERE event_id = v_event_id
       AND user_id = NEW.user_id;
  END IF;

  SELECT user_id, points, beer_count, last_beer_at
    INTO leader_rec
    FROM public.event_game_stats
   WHERE event_id = v_event_id
   ORDER BY points DESC, beer_count DESC, last_beer_at ASC NULLS LAST
   LIMIT 1;

  IF leader_rec.user_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      SELECT user_id, beer_count
        INTO current_leader
        FROM public.event_leader_state
       WHERE event_id = v_event_id;

      -- Award lead-change bonus only when a real takeover happens (not on the very first beer).
      IF current_leader.user_id IS NOT NULL AND current_leader.user_id <> leader_rec.user_id THEN
        UPDATE public.event_game_stats
           SET lead_changes = lead_changes + 1,
               points = points + 3
         WHERE event_id = v_event_id
           AND user_id = leader_rec.user_id;
      END IF;
    END IF;

    INSERT INTO public.event_leader_state(event_id, user_id, beer_count, updated_at)
    VALUES (v_event_id, leader_rec.user_id, leader_rec.beer_count, NOW())
    ON CONFLICT (event_id)
    DO UPDATE SET
      user_id = EXCLUDED.user_id,
      beer_count = EXCLUDED.beer_count,
      updated_at = EXCLUDED.updated_at;

    UPDATE public.events
       SET current_leader = leader_rec.user_id
     WHERE id = v_event_id
       AND current_leader IS DISTINCT FROM leader_rec.user_id;
  ELSE
    DELETE FROM public.event_leader_state
     WHERE event_id = v_event_id;

    UPDATE public.events
       SET current_leader = NULL
     WHERE id = v_event_id
       AND current_leader IS NOT NULL;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.update_event_game_stats() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trigger_update_event_game_stats ON public.beers;
CREATE TRIGGER trigger_update_event_game_stats
  AFTER INSERT OR DELETE ON public.beers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_event_game_stats();

-- Keep `update_event_leader()` consistent with `event_leader_state` if anything invokes it directly.
DROP TRIGGER IF EXISTS on_beer_update_leader ON public.beers;

-- ---------------------------------------------------------------------------
-- 4. Recalculate existing stats & leader state cleanly (clears first-beer +3 skew).
-- ---------------------------------------------------------------------------

DELETE FROM public.event_game_stats;
DELETE FROM public.event_leader_state;

DO $$
DECLARE
  v_pair RECORD;
  v_evt RECORD;
  v_leader RECORD;
BEGIN
  FOR v_pair IN
    SELECT DISTINCT event_id, user_id
      FROM public.beers
     WHERE event_id IS NOT NULL
       AND user_id IS NOT NULL
  LOOP
    PERFORM public.recompute_event_game_stats_for_user(v_pair.event_id, v_pair.user_id);
  END LOOP;

  FOR v_evt IN
    SELECT id FROM public.events
  LOOP
    SELECT user_id, beer_count
      INTO v_leader
      FROM public.event_game_stats
     WHERE event_id = v_evt.id
     ORDER BY points DESC, beer_count DESC, last_beer_at ASC NULLS LAST
     LIMIT 1;

    IF v_leader.user_id IS NOT NULL THEN
      INSERT INTO public.event_leader_state(event_id, user_id, beer_count, updated_at)
      VALUES (v_evt.id, v_leader.user_id, v_leader.beer_count, NOW())
      ON CONFLICT (event_id)
      DO UPDATE SET
        user_id = EXCLUDED.user_id,
        beer_count = EXCLUDED.beer_count,
        updated_at = EXCLUDED.updated_at;

      UPDATE public.events
         SET current_leader = v_leader.user_id
       WHERE id = v_evt.id
         AND current_leader IS DISTINCT FROM v_leader.user_id;
    ELSE
      UPDATE public.events
         SET current_leader = NULL
       WHERE id = v_evt.id
         AND current_leader IS NOT NULL;
    END IF;
  END LOOP;
END$$;
