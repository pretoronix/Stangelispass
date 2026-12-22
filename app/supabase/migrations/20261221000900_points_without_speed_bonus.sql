-- Migration: 20261221000900_points_without_speed_bonus.sql
--
-- ADR 0010: points do not reward drinking speed. The bonus of +1/+2/+3 for the
-- 3rd, 5th and 7th beer logged at most 30 minutes apart is gone; existing
-- standings are corrected. A beer is 1 point, taking the lead stays +3.
--
-- `streak_count` and `longest_streak` are still maintained because installed app
-- versions read them, but they no longer affect the points.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Recompute helper (body of 20261221000300 without the bonus)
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
    v_beer_count + (v_lead_changes * 3),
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
-- 2. Beer trigger (body of 20261221000700 without the bonus)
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
  leader_rec RECORD;
  v_prev_leader RECORD;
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

    UPDATE public.event_game_stats
       SET beer_count = beer_count + 1,
           points = points + 1,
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
        INTO v_prev_leader
        FROM public.event_leader_state
       WHERE event_id = v_event_id;

      -- Award lead-change bonus only when a real takeover happens (not on the very first beer).
      IF v_prev_leader.user_id IS NOT NULL AND v_prev_leader.user_id <> leader_rec.user_id THEN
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

    UPDATE public.events e
       SET current_leader = leader_rec.user_id
     WHERE e.id = v_event_id
       AND e.current_leader IS DISTINCT FROM leader_rec.user_id;
  ELSE
    DELETE FROM public.event_leader_state
     WHERE event_id = v_event_id;

    UPDATE public.events e
       SET current_leader = NULL
     WHERE e.id = v_event_id
       AND e.current_leader IS NOT NULL;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.update_event_game_stats() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Correct existing standings
--
-- Lowers only rows whose points exceed beers + lead bonus, then moves the
-- leader of the affected events. `lead_changes` stays as it is and no takeover
-- bonus is awarded. Returns the number of corrected rows.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.remove_speed_bonus_from_standings()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_ids UUID[];
  v_corrected INT;
  v_leader RECORD;
BEGIN
  -- Beers logged meanwhile wait, so none is scored with the old rule afterwards.
  LOCK TABLE public.beers IN SHARE ROW EXCLUSIVE MODE;

  WITH corrected AS (
    UPDATE public.event_game_stats
       SET points = COALESCE(beer_count, 0) + COALESCE(lead_changes, 0) * 3
     WHERE points > COALESCE(beer_count, 0) + COALESCE(lead_changes, 0) * 3
    RETURNING event_id
  )
  SELECT COUNT(*)::INT, ARRAY_AGG(DISTINCT event_id)
    INTO v_corrected, v_event_ids
    FROM corrected;

  -- Same order as update_event_game_stats().
  FOR v_leader IN
    SELECT DISTINCT ON (s.event_id) s.event_id, s.user_id, s.beer_count
      FROM public.event_game_stats s
     WHERE s.event_id = ANY (v_event_ids)
     ORDER BY s.event_id, s.points DESC, s.beer_count DESC, s.last_beer_at ASC NULLS LAST
  LOOP
    INSERT INTO public.event_leader_state AS ls (event_id, user_id, beer_count, updated_at)
    VALUES (v_leader.event_id, v_leader.user_id, v_leader.beer_count, NOW())
    ON CONFLICT (event_id)
    DO UPDATE SET
      user_id = EXCLUDED.user_id,
      beer_count = EXCLUDED.beer_count,
      updated_at = EXCLUDED.updated_at
    WHERE ls.user_id IS DISTINCT FROM EXCLUDED.user_id;

    UPDATE public.events e
       SET current_leader = v_leader.user_id
     WHERE e.id = v_leader.event_id
       AND e.current_leader IS DISTINCT FROM v_leader.user_id;
  END LOOP;

  RETURN v_corrected;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_speed_bonus_from_standings() FROM PUBLIC, anon, authenticated;

SELECT public.remove_speed_bonus_from_standings();
