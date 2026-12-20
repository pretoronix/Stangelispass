-- Migration: 20261220000500_patch_polls_vip_moments_rpcs.sql
--
-- Follow-up patch migration for RPCs originally introduced in:
--   - 20261220000100_group_polls.sql
--   - 20261220000200_vip_spotlight.sql
--   - 20261220000300_event_moments.sql
--
-- Those migrations have already been applied to production and will not re-run.
-- This patch applies the fixes idempotently:
--   1. public.create_event_poll: fixes `public.notifications` queue INSERT column
--      mismatch (`target_user, event_id, payload, processed, attempts` instead of
--      `user_id, event_id, title, body, data, status`).
--   2. public.close_event_poll: uses `IS DISTINCT FROM` instead of `<>` to
--      prevent NULL auth bypass when `created_by` is NULL.
--   3. public.delete_event_vip_quote: uses `IS DISTINCT FROM` instead of `<>` to
--      prevent NULL auth bypass when `author_id` is NULL.
--   4. public.delete_event_moment: uses `IS DISTINCT FROM` instead of `<>` to
--      prevent NULL auth bypass when `user_id` is NULL.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. public.create_event_poll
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

-- ---------------------------------------------------------------------------
-- 2. public.close_event_poll
-- ---------------------------------------------------------------------------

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
-- 3. public.delete_event_vip_quote
-- ---------------------------------------------------------------------------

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
-- 4. public.delete_event_moment
-- ---------------------------------------------------------------------------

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
