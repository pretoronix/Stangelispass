-- Migration: 20261221000600_security_and_feature_fixes.sql
--
-- Consolidated security & feature fixes from the database/RLS/RPC audit:
--   1. public.beer_stamps_insert_own: allow admins (owns_admin_profile) and
--      event managers (can_manage_event) owning issued_by to issue stamps for
--      other participants while keeping own-profile issuing intact.
--   2. public.set_event_vip, public.close_event_poll,
--      public.delete_event_vip_quote, public.delete_event_moment: require
--      `em.status = 'active'` in `em.role IN ('owner', 'admin')` checks.
--      (Preserves `IS DISTINCT FROM` patches from 20261220000500.)
--   3. public.create_event_poll, public.vote_event_poll,
--      public.add_event_vip_quote, public.create_event_moment: require
--      `public.can_access_event(...)` while preserving validation,
--      `assert_owns_profile`, notification enqueue logic (from 20261220000500),
--      and grants.
--   4. public.event_memberships INSERT/UPDATE policies: prevent users with
--      `status = 'removed'` from self-reactivating (including via UPSERT);
--      only `public.can_manage_event(event_id)` can modify a removed row.
--   5. storage.objects `event_moments_storage_delete`: allow event managers
--      (`public.can_manage_event(split_part(name, '/', 1)::uuid)` guarded by
--      the UUID regex `CASE`) to delete moment files.
--   6. public.admin_reset_event_data(): explicitly delete `event_poll_votes`
--      (keyed by `poll_id`), `event_polls`, `event_moments`, and
--      `event_vip_quotes` before `events`.
--   7. public.wall_of_fame (event_id): safely create a UNIQUE index when no
--      duplicate non-NULL `event_id` rows exist.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. beer_stamps_insert_own: allow admin / event manager issuing for others
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "beer_stamps_insert_own" ON public.beer_stamps;
CREATE POLICY "beer_stamps_insert_own" ON public.beer_stamps
  FOR INSERT TO authenticated
  WITH CHECK (
    (issued_by IS NULL OR public.owns_profile(issued_by))
    AND (
      public.owns_profile(user_id)
      OR (
        issued_by IS NOT NULL
        AND (
          public.owns_admin_profile(issued_by)
          OR (event_id IS NOT NULL AND public.can_manage_event(event_id))
        )
      )
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Group Polls RPCs (can_access_event + active membership check)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_event_poll(
  p_event_id UUID,
  p_created_by UUID,
  p_question TEXT,
  p_options JSONB
) RETURNS public.event_polls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_question TEXT := trim(COALESCE(p_question, ''));
  v_opt_count INT;
  v_opt TEXT;
  v_creator_name TEXT;
  v_poll public.event_polls;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_created_by);

  IF char_length(v_question) < 1 OR char_length(v_question) > 120 THEN
    RAISE EXCEPTION 'Poll question must be 1 to 120 characters' USING ERRCODE = '22023';
  END IF;

  IF p_options IS NULL OR jsonb_typeof(p_options) <> 'array' THEN
    RAISE EXCEPTION 'Poll options must be a JSON array' USING ERRCODE = '22023';
  END IF;

  v_opt_count := jsonb_array_length(p_options);
  IF v_opt_count < 2 OR v_opt_count > 6 THEN
    RAISE EXCEPTION 'Poll must have between 2 and 6 options' USING ERRCODE = '22023';
  END IF;

  FOR v_opt IN SELECT jsonb_array_elements_text(p_options) LOOP
    IF char_length(trim(COALESCE(v_opt, ''))) < 1 OR char_length(trim(v_opt)) > 60 THEN
      RAISE EXCEPTION 'Each poll option must be 1 to 60 characters' USING ERRCODE = '22023';
    END IF;
  END LOOP;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_access_event(p_event_id) THEN
    RAISE EXCEPTION 'Not authorized to access event' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.event_polls (event_id, created_by, question, options)
  VALUES (p_event_id, p_created_by, v_question, p_options)
  RETURNING * INTO v_poll;

  SELECT name INTO v_creator_name FROM public.users WHERE id = p_created_by;

  -- Enqueue neutral push notification for opted-in event members (excl. creator).
  INSERT INTO public.notifications (target_user, event_id, payload, processed, attempts)
  SELECT
    em.user_id,
    p_event_id,
    jsonb_build_object(
      'type', 'event_poll',
      'event_id', p_event_id,
      'poll_id', v_poll.id,
      'title', format('📊 New Poll from %s', COALESCE(v_creator_name, 'Group')),
      'body', v_question,
      'data', jsonb_build_object(
        'type', 'event_poll',
        'eventId', p_event_id,
        'pollId', v_poll.id
      )
    ),
    false,
    0
  FROM public.event_memberships em
  JOIN public.users u ON u.id = em.user_id
  WHERE em.event_id = p_event_id
    AND em.status = 'active'
    AND em.user_id <> p_created_by
    AND COALESCE((u.notification_prefs ->> 'admin_broadcasts')::boolean, true) = true;

  RETURN v_poll;
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_poll(UUID, UUID, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_event_poll(UUID, UUID, TEXT, JSONB) TO authenticated;

CREATE OR REPLACE FUNCTION public.vote_event_poll(
  p_poll_id UUID,
  p_user_id UUID,
  p_option_index INT
) RETURNS public.event_poll_votes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_poll public.event_polls;
  v_vote public.event_poll_votes;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_user_id);

  SELECT * INTO v_poll FROM public.event_polls WHERE id = p_poll_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_access_event(v_poll.event_id) THEN
    RAISE EXCEPTION 'Not authorized to access event' USING ERRCODE = '42501';
  END IF;

  IF v_poll.is_closed THEN
    RAISE EXCEPTION 'Poll is closed' USING ERRCODE = '22023';
  END IF;
  IF p_option_index < 0 OR p_option_index >= jsonb_array_length(v_poll.options) THEN
    RAISE EXCEPTION 'Invalid option index' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.event_poll_votes (poll_id, user_id, option_index)
  VALUES (p_poll_id, p_user_id, p_option_index)
  ON CONFLICT (poll_id, user_id)
  DO UPDATE SET option_index = EXCLUDED.option_index, created_at = now()
  RETURNING * INTO v_vote;

  RETURN v_vote;
END;
$$;

REVOKE ALL ON FUNCTION public.vote_event_poll(UUID, UUID, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.vote_event_poll(UUID, UUID, INT) TO authenticated;

CREATE OR REPLACE FUNCTION public.close_event_poll(
  p_poll_id UUID,
  p_user_id UUID
) RETURNS public.event_polls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_poll public.event_polls;
  v_is_admin BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_user_id);

  SELECT * INTO v_poll FROM public.event_polls WHERE id = p_poll_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'P0002';
  END IF;

  v_is_admin := public.is_admin_identity() OR EXISTS (
    SELECT 1 FROM public.event_memberships em
    WHERE em.event_id = v_poll.event_id
      AND em.user_id = p_user_id
      AND em.role IN ('owner', 'admin')
      AND em.status = 'active'
  );

  IF v_poll.created_by IS DISTINCT FROM p_user_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized to close poll' USING ERRCODE = '42501';
  END IF;

  UPDATE public.event_polls
  SET is_closed = true, closed_at = COALESCE(closed_at, now())
  WHERE id = p_poll_id
  RETURNING * INTO v_poll;

  RETURN v_poll;
END;
$$;

REVOKE ALL ON FUNCTION public.close_event_poll(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.close_event_poll(UUID, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. VIP Spotlight RPCs (can_access_event + active membership check)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_event_vip(
  p_event_id UUID,
  p_caller_id UUID,
  p_vip_user_id UUID,
  p_vip_title TEXT DEFAULT 'Groom'
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_title TEXT := NULLIF(trim(COALESCE(p_vip_title, '')), '');
  v_is_admin BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_caller_id);

  v_is_admin := public.is_admin_identity() OR EXISTS (
    SELECT 1 FROM public.event_memberships em
    WHERE em.event_id = p_event_id
      AND em.user_id = p_caller_id
      AND em.role IN ('owner', 'admin')
      AND em.status = 'active'
  ) OR EXISTS (
    SELECT 1 FROM public.events e
    WHERE e.id = p_event_id
      AND e.created_by = p_caller_id
  );

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized to update VIP spotlight' USING ERRCODE = '42501';
  END IF;

  IF v_title IS NOT NULL AND char_length(v_title) > 40 THEN
    RAISE EXCEPTION 'VIP title must be 40 characters or fewer' USING ERRCODE = '22023';
  END IF;

  UPDATE public.events
  SET
    vip_user_id = p_vip_user_id,
    vip_title = CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'Groom') END
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'vip_user_id', p_vip_user_id,
    'vip_title', CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'Groom') END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_event_vip_quote(
  p_event_id UUID,
  p_author_id UUID,
  p_quote TEXT
) RETURNS public.event_vip_quotes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_quote TEXT := trim(COALESCE(p_quote, ''));
  v_row public.event_vip_quotes;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_author_id);

  IF char_length(v_quote) < 1 OR char_length(v_quote) > 240 THEN
    RAISE EXCEPTION 'Quote must be 1 to 240 characters' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_access_event(p_event_id) THEN
    RAISE EXCEPTION 'Not authorized to access event' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.event_vip_quotes (event_id, author_id, quote)
  VALUES (p_event_id, p_author_id, v_quote)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.add_event_vip_quote(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_event_vip_quote(UUID, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_event_vip_quote(
  p_quote_id UUID,
  p_caller_id UUID
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.event_vip_quotes;
  v_is_admin BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_caller_id);

  SELECT * INTO v_row FROM public.event_vip_quotes WHERE id = p_quote_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_is_admin := public.is_admin_identity() OR EXISTS (
    SELECT 1 FROM public.event_memberships em
    WHERE em.event_id = v_row.event_id
      AND em.user_id = p_caller_id
      AND em.role IN ('owner', 'admin')
      AND em.status = 'active'
  );

  IF v_row.author_id IS DISTINCT FROM p_caller_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized to delete quote' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_vip_quotes WHERE id = p_quote_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_event_vip_quote(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_event_vip_quote(UUID, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Event Moments RPCs & storage delete policy
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_event_moment(
  p_event_id UUID,
  p_user_id UUID,
  p_storage_path TEXT,
  p_caption TEXT DEFAULT NULL
) RETURNS public.event_moments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caption TEXT := NULLIF(trim(COALESCE(p_caption, '')), '');
  v_row public.event_moments;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_user_id);

  IF v_caption IS NOT NULL AND char_length(v_caption) > 120 THEN
    RAISE EXCEPTION 'Caption must be 120 characters or fewer' USING ERRCODE = '22023';
  END IF;

  IF p_storage_path IS NULL OR char_length(trim(p_storage_path)) = 0 THEN
    RAISE EXCEPTION 'Storage path is required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_access_event(p_event_id) THEN
    RAISE EXCEPTION 'Not authorized to access event' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.event_moments (event_id, user_id, storage_path, caption)
  VALUES (p_event_id, p_user_id, trim(p_storage_path), v_caption)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_moment(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_event_moment(UUID, UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_event_moment(
  p_moment_id UUID,
  p_caller_id UUID
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.event_moments;
  v_is_admin BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_caller_id);

  SELECT * INTO v_row FROM public.event_moments WHERE id = p_moment_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_is_admin := public.is_admin_identity() OR EXISTS (
    SELECT 1 FROM public.event_memberships em
    WHERE em.event_id = v_row.event_id
      AND em.user_id = p_caller_id
      AND em.role IN ('owner', 'admin')
      AND em.status = 'active'
  );

  IF v_row.user_id IS DISTINCT FROM p_caller_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized to delete moment' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_moments WHERE id = p_moment_id;
  RETURN v_row.storage_path;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_event_moment(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_event_moment(UUID, UUID) TO authenticated;

-- Allow event managers (in addition to file owner and global admins) to
-- delete moment files from storage.objects. CASE ensures the ::uuid cast only
-- runs after the UUID-prefix regex matches.
DROP POLICY IF EXISTS "event_moments_storage_delete" ON storage.objects;
CREATE POLICY "event_moments_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'event-moments'
    AND (
      owner = auth.uid()
      OR public.is_admin_identity()
      OR CASE
        WHEN name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
        THEN public.can_manage_event(split_part(name, '/', 1)::uuid)
        ELSE false
      END
    )
  );

-- ---------------------------------------------------------------------------
-- 5. event_memberships INSERT/UPDATE: block self-reactivation of removed rows
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER helper avoids infinite RLS recursion (42P17) when checking
-- whether an existing row for (event_id, user_id) is removed during INSERT /
-- INSERT ... ON CONFLICT DO UPDATE.
CREATE OR REPLACE FUNCTION public.is_removed_event_member(
  p_event_id UUID,
  p_user_id UUID
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.event_memberships m
     WHERE m.event_id = p_event_id
       AND m.user_id = p_user_id
       AND m.status = 'removed'
  );
$$;

REVOKE ALL ON FUNCTION public.is_removed_event_member(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_removed_event_member(UUID, UUID) TO authenticated, service_role;

DROP POLICY IF EXISTS "event_memberships_insert" ON public.event_memberships;
CREATE POLICY "event_memberships_insert" ON public.event_memberships
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_manage_event(event_id)
    OR (
      public.owns_profile(user_id)
      AND role IN ('member', 'viewer')
      AND status <> 'removed'
      AND NOT public.is_removed_event_member(event_id, user_id)
    )
  );

DROP POLICY IF EXISTS "event_memberships_update" ON public.event_memberships;
CREATE POLICY "event_memberships_update" ON public.event_memberships
  FOR UPDATE TO authenticated
  USING (
    public.can_manage_event(event_id)
    OR (public.owns_profile(user_id) AND status <> 'removed')
  )
  WITH CHECK (
    public.can_manage_event(event_id)
    OR (
      public.owns_profile(user_id)
      AND role IN ('member', 'viewer')
      AND status <> 'removed'
    )
  );

-- ---------------------------------------------------------------------------
-- 6. admin_reset_event_data(): include polls, votes, moments, and VIP quotes
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_reset_event_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_table TEXT;
  v_deleted JSONB := '{}'::jsonb;
  v_count INTEGER;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can reset event data' USING ERRCODE = '42501';
  END IF;

  FOREACH v_table IN ARRAY ARRAY[
    'comments', 'beers', 'beer_stamps', 'achievements', 'notifications', 'toasts',
    'wall_of_fame', 'event_leader_snapshots', 'event_game_stats',
    'event_leader_state', 'event_poll_votes', 'event_polls',
    'event_moments', 'event_vip_quotes', 'event_memberships', 'events'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      IF v_table IN ('event_game_stats', 'event_leader_state') THEN
        EXECUTE format('DELETE FROM public.%I WHERE event_id IS NOT NULL', v_table);
      ELSIF v_table = 'event_poll_votes' THEN
        EXECUTE format('DELETE FROM public.%I WHERE poll_id IS NOT NULL', v_table);
      ELSE
        EXECUTE format('DELETE FROM public.%I WHERE id IS NOT NULL', v_table);
      END IF;
      GET DIAGNOSTICS v_count = ROW_COUNT;
      v_deleted := v_deleted || jsonb_build_object(v_table, v_count);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_event_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_event_data() TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. wall_of_fame: safe UNIQUE index on event_id
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regclass('public.wall_of_fame') IS NOT NULL THEN
    IF EXISTS (
      SELECT 1
        FROM public.wall_of_fame
       WHERE event_id IS NOT NULL
       GROUP BY event_id
      HAVING COUNT(*) > 1
    ) THEN
      RAISE NOTICE 'Skipping unique index idx_wall_of_fame_event_id_unique: duplicate event_id rows exist in public.wall_of_fame';
    ELSE
      CREATE UNIQUE INDEX IF NOT EXISTS idx_wall_of_fame_event_id_unique
        ON public.wall_of_fame (event_id);
    END IF;
  END IF;
END$$;
