-- Migration: 20261220000100_group_polls.sql
--
-- Group Polls for active events ("Next bar?", "Kebab vs. pizza?") with
-- push notifications via the existing `notifications` queue.
-- Follows the profile-ownership RLS model (auth.uid() / assert_owns_profile).
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. event_polls & event_poll_votes
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.event_polls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  question TEXT NOT NULL CHECK (char_length(trim(question)) BETWEEN 1 AND 120),
  options JSONB NOT NULL CHECK (jsonb_typeof(options) = 'array' AND jsonb_array_length(options) BETWEEN 2 AND 6),
  is_closed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_event_polls_event_created
  ON public.event_polls (event_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.event_poll_votes (
  poll_id UUID NOT NULL REFERENCES public.event_polls(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  option_index INT NOT NULL CHECK (option_index >= 0 AND option_index < 6),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (poll_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_event_poll_votes_poll
  ON public.event_poll_votes (poll_id);

ALTER TABLE public.event_polls ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_polls FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_polls TO authenticated;
GRANT ALL ON public.event_polls TO service_role;

DROP POLICY IF EXISTS "event_polls_select_authenticated" ON public.event_polls;
CREATE POLICY "event_polls_select_authenticated" ON public.event_polls
  FOR SELECT TO authenticated
  USING (true);

ALTER TABLE public.event_poll_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_poll_votes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_poll_votes TO authenticated;
GRANT ALL ON public.event_poll_votes TO service_role;

DROP POLICY IF EXISTS "event_poll_votes_select_authenticated" ON public.event_poll_votes;
CREATE POLICY "event_poll_votes_select_authenticated" ON public.event_poll_votes
  FOR SELECT TO authenticated
  USING (true);

-- ---------------------------------------------------------------------------
-- 2. RPCs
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
  INSERT INTO public.notifications (user_id, event_id, title, body, data, status)
  SELECT
    em.user_id,
    p_event_id,
    format('📊 New Poll from %s', COALESCE(v_creator_name, 'Group')),
    v_question,
    jsonb_build_object(
      'type', 'event_poll',
      'eventId', p_event_id,
      'pollId', v_poll.id
    ),
    'pending'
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
  );

  IF v_poll.created_by <> p_user_id AND NOT v_is_admin THEN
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
