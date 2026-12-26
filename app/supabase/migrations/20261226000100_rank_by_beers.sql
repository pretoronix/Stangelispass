-- Migration: 20261226000100_rank_by_beers.sql
--
-- ADR 0014: the ranking follows the beers, not the points. Taking the lead is
-- worth 3 extra points, so 2 beers could lead 4 beers while the app shows beers.
--
--   Order: beer_count DESC, last_beer_at ASC NULLS LAST, user_id ASC
--
-- The app sorts the same way (src/utils/home/homeEventData.ts).
-- Points and lead_changes stay as they are: a beer is 1 point, taking the lead
-- adds 3. They no longer decide who leads.
--
--   1. refresh_event_leader(UUID): the only place that picks the leader.
--   2. update_event_game_stats(), recompute_event_game_stats(UUID): bodies of
--      20261224000300 with the new order.
--   3. remove_speed_bonus_from_standings(): body of 20261221000900 with the
--      new order, so running it again does not bring the old one back.
--   4. The leader of every existing round is picked once with the new order.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Leader of a round
--
-- Writes event_leader_state and events.current_leader, only when they change,
-- and returns the leader (NULL without beers).
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.refresh_event_leader(
  p_event_id UUID
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_leader_id UUID;
  v_beer_count INT;
BEGIN
  SELECT s.user_id, s.beer_count
    INTO v_leader_id, v_beer_count
    FROM public.event_game_stats s
   WHERE s.event_id = p_event_id
   ORDER BY s.beer_count DESC, s.last_beer_at ASC NULLS LAST, s.user_id ASC
   LIMIT 1;

  IF v_leader_id IS NULL THEN
    DELETE FROM public.event_leader_state
     WHERE event_id = p_event_id;
  ELSE
    INSERT INTO public.event_leader_state AS ls (event_id, user_id, beer_count, updated_at)
    VALUES (p_event_id, v_leader_id, v_beer_count, NOW())
    ON CONFLICT (event_id)
    DO UPDATE SET
      user_id = EXCLUDED.user_id,
      beer_count = EXCLUDED.beer_count,
      updated_at = EXCLUDED.updated_at
    WHERE (ls.user_id, ls.beer_count) IS DISTINCT FROM (EXCLUDED.user_id, EXCLUDED.beer_count);
  END IF;

  UPDATE public.events e
     SET current_leader = v_leader_id
   WHERE e.id = p_event_id
     AND e.current_leader IS DISTINCT FROM v_leader_id;

  RETURN v_leader_id;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_event_leader(UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Beer trigger and replay after a delete
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.recompute_event_game_stats(
  p_event_id UUID
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row RECORD;
  v_stats JSONB := '{}'::jsonb;
  v_key TEXT;
  v_entry JSONB;
  v_prev_ts TIMESTAMPTZ;
  v_beer_count INT;
  v_points INT;
  v_streak INT;
  v_longest INT;
  v_last_at TIMESTAMPTZ;
  v_lead_changes INT;
  v_prev_leader_id UUID := NULL;
  v_leader_id UUID;
BEGIN
  IF p_event_id IS NULL THEN
    RETURN;
  END IF;

  FOR v_row IN
    SELECT user_id, created_at
      FROM public.beers
     WHERE event_id = p_event_id
       AND user_id IS NOT NULL
     ORDER BY log_seq ASC, id ASC
  LOOP
    v_key := v_row.user_id::text;
    v_entry := v_stats -> v_key;

    IF v_entry IS NULL THEN
      v_beer_count := 1;
      v_points := 1;
      v_streak := 1;
      v_longest := 1;
      v_last_at := v_row.created_at;
      v_lead_changes := 0;
    ELSE
      v_prev_ts := (v_entry ->> 'last_beer_at')::timestamptz;
      v_beer_count := (v_entry ->> 'beer_count')::int + 1;
      v_points := (v_entry ->> 'points')::int + 1;
      IF v_prev_ts IS NULL OR v_row.created_at IS NULL THEN
        v_streak := 1;
      ELSIF v_row.created_at - v_prev_ts <= interval '30 minutes' THEN
        v_streak := (v_entry ->> 'streak_count')::int + 1;
      ELSE
        v_streak := 1;
      END IF;
      v_longest := GREATEST((v_entry ->> 'longest_streak')::int, v_streak);
      v_last_at := COALESCE(v_row.created_at, v_prev_ts);
      v_lead_changes := (v_entry ->> 'lead_changes')::int;
    END IF;

    v_stats := jsonb_set(
      v_stats,
      ARRAY[v_key],
      jsonb_build_object(
        'beer_count', v_beer_count,
        'points', v_points,
        'streak_count', v_streak,
        'longest_streak', v_longest,
        'last_beer_at', to_jsonb(v_last_at),
        'lead_changes', v_lead_changes
      ),
      true
    );

    -- Same order as refresh_event_leader().
    SELECT e.key::uuid
      INTO v_leader_id
      FROM jsonb_each(v_stats) e
     ORDER BY (e.value ->> 'beer_count')::int DESC,
              (e.value ->> 'last_beer_at')::timestamptz ASC NULLS LAST,
              e.key::uuid ASC
     LIMIT 1;

    IF v_prev_leader_id IS NOT NULL AND v_prev_leader_id <> v_leader_id THEN
      v_entry := v_stats -> v_leader_id::text;
      v_stats := jsonb_set(
        v_stats,
        ARRAY[v_leader_id::text],
        v_entry || jsonb_build_object(
          'lead_changes', (v_entry ->> 'lead_changes')::int + 1,
          'points', (v_entry ->> 'points')::int + 3
        ),
        true
      );
    END IF;

    v_prev_leader_id := v_leader_id;
  END LOOP;

  DELETE FROM public.event_game_stats
   WHERE event_id = p_event_id;

  IF v_stats <> '{}'::jsonb THEN
    INSERT INTO public.event_game_stats (
      event_id, user_id, beer_count, points, streak_count, longest_streak, last_beer_at, lead_changes
    )
    SELECT p_event_id,
           e.key::uuid,
           (e.value ->> 'beer_count')::int,
           (e.value ->> 'points')::int,
           (e.value ->> 'streak_count')::int,
           (e.value ->> 'longest_streak')::int,
           (e.value ->> 'last_beer_at')::timestamptz,
           (e.value ->> 'lead_changes')::int
      FROM jsonb_each(v_stats) e;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.recompute_event_game_stats(UUID) FROM PUBLIC, anon, authenticated;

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
  v_leader_id UUID;
  v_prev_leader_id UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_event_id := OLD.event_id;
    IF v_event_id IS NULL OR OLD.user_id IS NULL THEN
      RETURN OLD;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_event_id::text, 0));
    PERFORM public.recompute_event_game_stats(v_event_id);
    PERFORM public.refresh_event_leader(v_event_id);
    RETURN OLD;
  END IF;

  v_event_id := NEW.event_id;
  IF v_event_id IS NULL OR NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_event_id::text, 0));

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

  SELECT ls.user_id
    INTO v_prev_leader_id
    FROM public.event_leader_state ls
   WHERE ls.event_id = v_event_id;

  v_leader_id := public.refresh_event_leader(v_event_id);

  -- Award lead-change bonus only when a real takeover happens (not on the very first beer).
  IF v_prev_leader_id IS NOT NULL AND v_prev_leader_id <> v_leader_id THEN
    UPDATE public.event_game_stats
       SET lead_changes = lead_changes + 1,
           points = points + 3
     WHERE event_id = v_event_id
       AND user_id = v_leader_id;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.update_event_game_stats() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Correction of old speed bonuses (ADR 0010)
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

  PERFORM public.refresh_event_leader(id) FROM unnest(v_event_ids) AS id;

  RETURN v_corrected;
END;
$$;

REVOKE ALL ON FUNCTION public.remove_speed_bonus_from_standings() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Existing rounds: pick the leader once
--
-- Points and lead_changes stay, and no takeover bonus is awarded. Running
-- rounds need this too: otherwise the next beer would count as a takeover.
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  -- Beers logged meanwhile wait, so none is ranked with the old rule afterwards.
  LOCK TABLE public.beers IN SHARE ROW EXCLUSIVE MODE;
  PERFORM public.refresh_event_leader(e.id) FROM public.events e;
END$$;
