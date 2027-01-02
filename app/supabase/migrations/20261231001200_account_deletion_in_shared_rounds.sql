-- Migration: 20261231001200_account_deletion_in_shared_rounds.sql
--
-- delete_user_account(UUID): body of 20261228000100. Deleting an account in rounds
-- shared with others:
--
--   1. The result also has "moment_paths": the storage paths of all photos of the
--      account, so that the app can remove the files.
--   2. Saved standings and messages no longer name the person.
--   3. A round whose owner leaves gets a new one: the longest-standing admin,
--      otherwise member. Without anyone left it stays as before.
--   4. The Wall of Fame entry of a round passes to whoever leads without the
--      account; it goes when nobody else has a drink there.
--   5. Rounds are locked first, in a fixed order, so that a drink saved at the same
--      moment waits.
--
-- Needs 20261231001100. Works with every app version; older ones ignore the paths.
-- Changes no existing rows. Idempotent: safe to re-run.

CREATE OR REPLACE FUNCTION public.delete_user_account(
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_events UUID[];
  v_managed UUID[];
  v_event_id UUID;
  v_successor UUID;
  v_moment_paths JSONB;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
    -- Idempotent: an already deleted account counts as deleted.
    RETURN jsonb_build_object('ok', true, 'reason', 'already_deleted');
  END IF;

  PERFORM public.assert_owns_profile(p_user_id);

  -- Same order of locks as saving or removing a drink: the drink, then its round,
  -- then everything else. Rounds in a fixed order, as two accounts may share some.
  PERFORM 1 FROM public.beers
    WHERE user_id = p_user_id OR added_by = p_user_id
    ORDER BY id
      FOR UPDATE;
  SELECT array_agg(r.event_id ORDER BY r.event_id)
    INTO v_events
    FROM (
      SELECT event_id FROM public.beers
       WHERE (user_id = p_user_id OR added_by = p_user_id) AND event_id IS NOT NULL
      UNION
      SELECT id FROM public.events
       WHERE created_by = p_user_id OR current_leader = p_user_id
      UNION
      SELECT event_id FROM public.event_memberships
       WHERE user_id = p_user_id OR invited_by = p_user_id
      UNION
      SELECT event_id FROM public.event_leader_state WHERE user_id = p_user_id
      UNION
      SELECT event_id FROM public.wall_of_fame
       WHERE winner_id = p_user_id AND event_id IS NOT NULL
    ) r;
  FOREACH v_event_id IN ARRAY COALESCE(v_events, ARRAY[]::UUID[]) LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(v_event_id::text, 0));
  END LOOP;

  -- The app removes these files after the account is gone.
  SELECT COALESCE(jsonb_agg(m.storage_path ORDER BY m.created_at, m.id), '[]'::jsonb)
    INTO v_moment_paths
    FROM public.event_moments m
   WHERE m.user_id = p_user_id;

  DELETE FROM public.device_tokens WHERE user_id = p_user_id;
  -- Also the messages this person caused: they name the person. Poll messages
  -- only name the poll.
  DELETE FROM public.notifications n
   WHERE n.target_user = p_user_id
      OR n.payload ->> 'sender_id' = p_user_id::text
      OR n.payload ->> 'poll_id' IN (
           SELECT p.id::text FROM public.event_polls p WHERE p.created_by = p_user_id
         );

  -- The foreign keys would only clear the author (ON DELETE SET NULL).
  DELETE FROM public.event_polls WHERE created_by = p_user_id;
  DELETE FROM public.event_vip_quotes WHERE author_id = p_user_id;

  UPDATE public.beers SET added_by = NULL WHERE added_by = p_user_id;

  -- Rounds go on with someone who can manage them: the owner is followed by the
  -- longest-standing admin, otherwise member. The same if the last organizer goes.
  SELECT array_agg(e.id)
    INTO v_managed
    FROM public.events e
   WHERE e.created_by = p_user_id
      OR EXISTS (
        SELECT 1 FROM public.event_memberships m
         WHERE m.event_id = e.id
           AND m.user_id = p_user_id
           AND m.role IN ('owner', 'admin')
           AND m.status = 'active'
      );
  UPDATE public.events SET created_by = NULL WHERE created_by = p_user_id;
  FOREACH v_event_id IN ARRAY COALESCE(v_managed, ARRAY[]::UUID[]) LOOP
    -- An owner who stays: nothing to hand over.
    CONTINUE WHEN EXISTS (
      SELECT 1
        FROM public.events e
        JOIN public.users u ON u.id = e.created_by
       WHERE e.id = v_event_id
         AND u.owner_auth_id IS NOT NULL
    );
    -- Only someone with a login can manage a round.
    SELECT m.user_id
      INTO v_successor
      FROM public.event_memberships m
      JOIN public.users u ON u.id = m.user_id
     WHERE m.event_id = v_event_id
       AND m.user_id <> p_user_id
       AND m.role IN ('owner', 'admin', 'member')
       AND m.status = 'active'
       AND u.owner_auth_id IS NOT NULL
     ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END,
              m.joined_at ASC NULLS LAST, m.created_at ASC NULLS LAST, m.user_id ASC
     LIMIT 1;
    CONTINUE WHEN NOT FOUND;

    UPDATE public.event_memberships
       SET role = 'owner'
     WHERE event_id = v_event_id
       AND user_id = v_successor
       AND role <> 'owner';
    UPDATE public.events SET created_by = v_successor WHERE id = v_event_id;
  END LOOP;

  -- Before the profile: standings and Wall of Fame move on to the others, instead
  -- of the entry going with its winner.
  DELETE FROM public.beers WHERE user_id = p_user_id;
  PERFORM public.refresh_event_leader(w.event_id)
     FROM public.wall_of_fame w
    WHERE w.winner_id = p_user_id
      AND w.event_id IS NOT NULL;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'current_leader'
  ) THEN
    UPDATE public.events SET current_leader = NULL WHERE current_leader = p_user_id;
  END IF;

  IF to_regclass('public.beer_stamps') IS NOT NULL THEN
    UPDATE public.beer_stamps SET issued_by = NULL WHERE issued_by = p_user_id;
    UPDATE public.beer_stamps SET consumed_by = NULL WHERE consumed_by = p_user_id;
  END IF;
  IF to_regclass('public.event_memberships') IS NOT NULL THEN
    UPDATE public.event_memberships SET invited_by = NULL WHERE invited_by = p_user_id;
  END IF;
  IF to_regclass('public.event_leader_state') IS NOT NULL THEN
    DELETE FROM public.event_leader_state WHERE user_id = p_user_id;
  END IF;
  IF to_regclass('public.event_leader_snapshots') IS NOT NULL THEN
    DELETE FROM public.event_leader_snapshots WHERE leader_id = p_user_id;
    UPDATE public.event_leader_snapshots s
       SET leaderboard = (
             SELECT COALESCE(jsonb_agg(r.entry ORDER BY r.nr), '[]'::jsonb)
               FROM jsonb_array_elements(s.leaderboard) WITH ORDINALITY AS r(entry, nr)
              WHERE r.entry ->> 'user_id' IS DISTINCT FROM p_user_id::text
           )
     WHERE jsonb_typeof(s.leaderboard) = 'array'
       AND s.leaderboard @> jsonb_build_array(jsonb_build_object('user_id', p_user_id));
  END IF;
  IF to_regclass('public.lifetime_pass_codes') IS NOT NULL THEN
    UPDATE public.lifetime_pass_codes SET redeemed_by = NULL WHERE redeemed_by = p_user_id;
    UPDATE public.lifetime_pass_codes SET created_by = NULL WHERE created_by = p_user_id;
  END IF;
  IF to_regclass('public.promo_codes') IS NOT NULL THEN
    UPDATE public.promo_codes SET redeemed_by = NULL WHERE redeemed_by = p_user_id;
    UPDATE public.promo_codes SET created_by = NULL WHERE created_by = p_user_id;
  END IF;

  DELETE FROM public.users WHERE id = p_user_id;

  RETURN jsonb_build_object('ok', true, 'moment_paths', v_moment_paths);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_account(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_user_account(UUID) TO anon, authenticated;
