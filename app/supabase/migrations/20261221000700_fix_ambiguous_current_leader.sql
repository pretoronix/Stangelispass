-- Migration: 20261221000700_fix_ambiguous_current_leader.sql
--
-- 20261221000200 declared a PL/pgSQL variable `current_leader` in
-- update_event_game_stats() and then referenced the column
-- `events.current_leader` unqualified. Postgres rejects that at run time
-- (42702 "column reference is ambiguous"), so every INSERT/DELETE of a beer
-- with an event failed. Same function body, variable renamed and column
-- qualified; no change in scoring.
--
-- Idempotent: safe to re-run.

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
