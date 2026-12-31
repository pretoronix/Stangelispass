-- Migration: 20261231001100_close_round.sql
--
-- The Wall of Fame shows who leads the round (order of ADR 0014), also when a
-- round is ended with another app version or a drink arrives afterwards.
--
--   1. refresh_event_leader(UUID): body of 20261226000100. If the round has a
--      Wall of Fame entry, its winner and total follow the leader. Toasts and
--      picture stay. Without any drink left there is no winner and no entry.
--   2. wall_of_fame: a new entry gets winner and total from the server, whatever
--      the app sent. A round without drinks keeps what was sent.
--   3. close_round(UUID): stores the winner and ends the round in one transaction.
--   4. beers: a new drink waits for its round before anything else, so that all
--      writers take the round first and the profiles second.
--   5. toasts: one per person and entry, as the app expects.
--
-- Existing entries stay as they are until a drink of their round is added or
-- removed. Installed apps keep ending rounds with INSERT wall_of_fame and
-- UPDATE events. Must be there before the app version that calls close_round().
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Leader of a round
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
    DELETE FROM public.wall_of_fame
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

    UPDATE public.wall_of_fame w
       SET winner_id = v_leader_id,
           "total_stängeli" = v_beer_count
     WHERE w.event_id = p_event_id
       AND (w.winner_id, w."total_stängeli") IS DISTINCT FROM (v_leader_id, v_beer_count);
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
-- 2. New Wall of Fame entries
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.wall_of_fame_server_winner()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_leader public.event_leader_state%ROWTYPE;
BEGIN
  IF NEW.event_id IS NULL THEN
    RETURN NEW;
  END IF;
  -- A drink that is being saved is counted, here or by refresh_event_leader().
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.event_id::text, 0));

  SELECT * INTO v_leader
    FROM public.event_leader_state
   WHERE event_id = NEW.event_id;
  IF v_leader.user_id IS NOT NULL THEN
    NEW.winner_id := v_leader.user_id;
    NEW."total_stängeli" := v_leader.beer_count;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.wall_of_fame_server_winner() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS wall_of_fame_server_winner_trg ON public.wall_of_fame;
CREATE TRIGGER wall_of_fame_server_winner_trg
  BEFORE INSERT ON public.wall_of_fame
  FOR EACH ROW EXECUTE FUNCTION public.wall_of_fame_server_winner();

-- ---------------------------------------------------------------------------
-- 3. End a round
--
-- {"ok": true, "closed": true}, or "closed": false if it had already ended.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.close_round(
  p_event_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_is_active BOOLEAN;
  v_leader_id UUID;
BEGIN
  IF p_event_id IS NULL OR NOT public.can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'only organizers can end a round' USING ERRCODE = '42501';
  END IF;

  -- Drinks being saved come first; later ones correct the entry themselves.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));

  SELECT is_active INTO v_is_active
    FROM public.events
   WHERE id = p_event_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;
  IF NOT COALESCE(v_is_active, false) THEN
    RETURN jsonb_build_object('ok', true, 'closed', false);
  END IF;

  -- Corrects an entry that is already there.
  v_leader_id := public.refresh_event_leader(p_event_id);
  IF v_leader_id IS NOT NULL THEN
    -- wall_of_fame_server_winner() adds the total.
    INSERT INTO public.wall_of_fame (event_id, winner_id)
    VALUES (p_event_id, v_leader_id)
    ON CONFLICT (event_id) DO NOTHING;
  END IF;

  UPDATE public.events SET is_active = false WHERE id = p_event_id;
  RETURN jsonb_build_object('ok', true, 'closed', true);
END;
$$;

REVOKE ALL ON FUNCTION public.close_round(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_round(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Order of locks
--
-- Saving a drink locks the profiles it names (foreign keys). Taking the round
-- first keeps it from holding a profile while it waits for the round.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.beers_lock_round()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.event_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.event_id::text, 0));
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.beers_lock_round() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS beers_lock_round_trg ON public.beers;
CREATE TRIGGER beers_lock_round_trg
  BEFORE INSERT ON public.beers
  FOR EACH ROW EXECUTE FUNCTION public.beers_lock_round();

-- ---------------------------------------------------------------------------
-- 5. One toast per person and entry
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.toasts'::regclass
       AND conname = 'toasts_wall_id_user_id_key'
  ) THEN
    RETURN;
  END IF;

  -- No toast may arrive between the two steps.
  LOCK TABLE public.toasts IN SHARE ROW EXCLUSIVE MODE;

  -- The oldest one stays.
  DELETE FROM public.toasts t
   USING (
     SELECT id, row_number() OVER (
              PARTITION BY wall_id, user_id ORDER BY created_at ASC NULLS LAST, id ASC
            ) AS nr
       FROM public.toasts
      WHERE wall_id IS NOT NULL AND user_id IS NOT NULL
   ) d
   WHERE t.id = d.id
     AND d.nr > 1;

  ALTER TABLE public.toasts
    ADD CONSTRAINT toasts_wall_id_user_id_key UNIQUE (wall_id, user_id);
END$$;
