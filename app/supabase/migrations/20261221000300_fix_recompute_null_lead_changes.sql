-- Migration: 20261221000300_fix_recompute_null_lead_changes.sql
--
-- Fixes `recompute_event_game_stats_for_user()` where SELECT ... INTO on a
-- missing row overwrote `v_lead_changes` with NULL, causing `points` and
-- `lead_changes` to be inserted as NULL during backfill/recompute.
--
-- Idempotent: safe to re-run.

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

  -- SELECT ... INTO sets the target to NULL when no row matches.
  v_lead_changes := COALESCE(v_lead_changes, 0);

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

-- Repair existing rows (sets lead_changes = 0 and computes exact points).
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
