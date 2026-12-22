-- Migration: 20261221001100_push_audience_and_own_profile.sql
--
--   1. enqueue_event_notifications(): the server decides who gets a push.
--        * new_round       -> people who shared an earlier event with the host
--                             (new_round_audience()). A recipient list in the
--                             call can only narrow that audience; NULL means
--                             the whole audience.
--        * admin_broadcast -> participants of the event. The recipient list in
--                             the call can only narrow them and is required.
--      Members removed from the event and people who opted out of this kind of
--      push are left out in both cases. Signature, checks, errors and the
--      return value (number of queued pushes) are unchanged.
--      Pushes only go to people who joined an event themselves
--      (event_self_joins), not to those somebody else put on the list. The same
--      goes for the push about a new poll.
--   2. get_own_profile_private(): weight, gender and notification settings of a
--      profile the caller owns, so the app does not need them in the user list.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Push recipients
-- ---------------------------------------------------------------------------

-- The other beers index starts with user_id; participants are read per event.
CREATE INDEX IF NOT EXISTS idx_beers_event_user ON public.beers(event_id, user_id);

-- Who joined an event by their own action: by joining, logging a beer or showing
-- their own beer QR code. Written by triggers only. It is a separate table
-- because app versions join with an upsert, and a trigger must not change the
-- row that upsert is about to write.
CREATE TABLE IF NOT EXISTS public.event_self_joins (
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_event_self_joins_user ON public.event_self_joins(user_id);
ALTER TABLE public.event_self_joins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_self_joins FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.event_self_joins TO service_role;

-- Without a user session (service role, migrations) the write is trusted.
CREATE OR REPLACE FUNCTION public.record_event_self_join()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.event_id IS NOT NULL
     AND (auth.uid() IS NULL OR public.owns_profile(NEW.user_id)) THEN
    INSERT INTO public.event_self_joins (event_id, user_id)
    VALUES (NEW.event_id, NEW.user_id)
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

-- Leaving takes it back, so being added again by somebody else does not count.
CREATE OR REPLACE FUNCTION public.forget_event_self_join()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.event_self_joins
   WHERE event_id = OLD.event_id AND user_id = OLD.user_id;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.record_event_self_join() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.forget_event_self_join() FROM PUBLIC, anon, authenticated;

-- BEFORE, so that joining also counts when the membership already exists
-- (INSERT ... ON CONFLICT DO NOTHING).
DROP TRIGGER IF EXISTS record_event_self_join_trg ON public.event_memberships;
CREATE TRIGGER record_event_self_join_trg
  BEFORE INSERT OR UPDATE ON public.event_memberships
  FOR EACH ROW WHEN (NEW.status = 'active')
  EXECUTE FUNCTION public.record_event_self_join();
DROP TRIGGER IF EXISTS forget_event_self_join_trg ON public.event_memberships;
CREATE TRIGGER forget_event_self_join_trg
  AFTER DELETE ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION public.forget_event_self_join();
DROP TRIGGER IF EXISTS record_event_self_join_trg ON public.beer_stamps;
CREATE TRIGGER record_event_self_join_trg
  AFTER INSERT ON public.beer_stamps
  FOR EACH ROW EXECUTE FUNCTION public.record_event_self_join();
DROP TRIGGER IF EXISTS record_event_self_join_trg ON public.beers;
CREATE TRIGGER record_event_self_join_trg
  AFTER INSERT ON public.beers
  FOR EACH ROW EXECUTE FUNCTION public.record_event_self_join();

-- Everybody who already took part keeps getting pushes. Only the first run may
-- do this; later rows are the triggers' job.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.event_self_joins) THEN
    INSERT INTO public.event_self_joins (event_id, user_id)
    SELECT m.event_id, m.user_id FROM public.event_memberships m WHERE m.status = 'active'
    UNION
    SELECT b.event_id, b.user_id FROM public.beers b WHERE b.event_id IS NOT NULL;
  END IF;
END $$;

-- Two people shared an event if both took part in it: as an active member or
-- with a logged beer, by their own action, and not removed from it. p_event_id is the new round and
-- does not count. A block in either direction excludes the pair (user_blocks is
-- per installation, see 20261219002000).
CREATE OR REPLACE FUNCTION public.new_round_audience(p_host_id UUID, p_event_id UUID)
RETURNS TABLE (user_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH host_events AS (
    SELECT m.event_id
      FROM public.event_memberships m
     WHERE m.user_id = p_host_id
       AND m.status = 'active'
    UNION
    SELECT b.event_id
      FROM public.beers b
     WHERE b.user_id = p_host_id
       AND b.event_id IS NOT NULL
  ), participants AS (
    SELECT m.event_id, m.user_id
      FROM host_events h
      JOIN public.event_memberships m ON m.event_id = h.event_id
     WHERE m.status = 'active'
    UNION
    SELECT b.event_id, b.user_id
      FROM host_events h
      JOIN public.beers b ON b.event_id = h.event_id
  ), present AS (
    SELECT p.event_id, p.user_id
      FROM participants p
      JOIN public.event_self_joins j ON j.event_id = p.event_id AND j.user_id = p.user_id
     WHERE p.event_id IS DISTINCT FROM p_event_id
       AND NOT EXISTS (
         SELECT 1 FROM public.event_memberships r
          WHERE r.event_id = p.event_id
            AND r.user_id = p.user_id
            AND r.status = 'removed'
       )
  )
  SELECT u.id
    FROM public.users u
    JOIN public.users host ON host.id = p_host_id
   WHERE u.id <> p_host_id
     AND u.id IN (
       SELECT other.user_id
         FROM present me
         JOIN present other ON other.event_id = me.event_id
        WHERE me.user_id = p_host_id
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.user_blocks b
        WHERE (b.owner_auth_id = host.owner_auth_id AND b.blocked_user_id = u.id)
           OR (b.owner_auth_id = u.owner_auth_id AND b.blocked_user_id = host.id)
     );
$$;

REVOKE ALL ON FUNCTION public.new_round_audience(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.new_round_audience(UUID, UUID) TO service_role;

CREATE OR REPLACE FUNCTION public.enqueue_event_notifications(
  p_sender_id UUID,
  p_event_id UUID,
  p_type TEXT,
  p_target_user_ids UUID[],
  p_payload JSONB
) RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_targets UUID[];
  v_pref TEXT := 'admin_broadcasts';
  v_count INTEGER;
BEGIN
  PERFORM public.assert_owns_profile(p_sender_id);

  IF p_type IS NULL OR p_type NOT IN ('admin_broadcast', 'new_round') THEN
    RAISE EXCEPTION 'invalid notification type' USING ERRCODE = '22023';
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR length(p_payload::text) > 4000 THEN
    RAISE EXCEPTION 'invalid payload' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(array_length(p_target_user_ids, 1), 0) > 1000 THEN
    RAISE EXCEPTION 'too many recipients' USING ERRCODE = '22023';
  END IF;

  IF p_type = 'admin_broadcast' THEN
    IF NOT (
      public.is_admin_identity()
      OR EXISTS (
        SELECT 1 FROM public.event_memberships m
         WHERE m.event_id = p_event_id
           AND m.user_id = p_sender_id
           AND m.role IN ('owner', 'admin')
           AND m.status = 'active'
      )
    ) THEN
      RAISE EXCEPTION 'only event admins can broadcast' USING ERRCODE = '42501';
    END IF;
  ELSIF NOT public.can_manage_event(p_event_id) THEN
    RAISE EXCEPTION 'only event managers can announce a new round' USING ERRCODE = '42501';
  END IF;

  IF p_type = 'new_round' THEN
    v_pref := 'new_round';
    SELECT array_agg(a.user_id) INTO v_targets
      FROM public.new_round_audience(p_sender_id, p_event_id) a
     WHERE p_target_user_ids IS NULL
        OR a.user_id = ANY(p_target_user_ids);
  ELSE
    SELECT array_agg(j.user_id) INTO v_targets
      FROM public.event_self_joins j
     WHERE j.event_id = p_event_id
       AND j.user_id = ANY(p_target_user_ids)
       AND (
         EXISTS (SELECT 1 FROM public.event_memberships m
                  WHERE m.event_id = j.event_id AND m.user_id = j.user_id AND m.status = 'active')
         OR EXISTS (SELECT 1 FROM public.beers b
                     WHERE b.event_id = j.event_id AND b.user_id = j.user_id)
       );
  END IF;

  INSERT INTO public.notifications (event_id, target_user, payload)
  SELECT p_event_id,
         u.id,
         p_payload || jsonb_build_object('type', p_type, 'sender_id', p_sender_id)
    FROM public.users u
   WHERE u.id = ANY(COALESCE(v_targets, ARRAY[]::UUID[]))
     AND u.id <> p_sender_id
     AND (u.notification_prefs -> v_pref) IS DISTINCT FROM 'false'::jsonb
     AND NOT public.is_removed_event_member(p_event_id, u.id);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_event_notifications(UUID, UUID, TEXT, UUID[], JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_event_notifications(UUID, UUID, TEXT, UUID[], JSONB) TO authenticated, service_role;

-- As in 20261221000600, with the push limited to people who joined themselves.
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
  JOIN public.event_self_joins j ON j.event_id = em.event_id AND j.user_id = em.user_id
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
-- 2. Private fields of the caller's own profile
-- ---------------------------------------------------------------------------

-- Raises 42501 for a profile the caller does not own.
CREATE OR REPLACE FUNCTION public.get_own_profile_private(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  RETURN (
    SELECT jsonb_build_object(
             'weight_kg', u.weight_kg,
             'gender', u.gender,
             'notification_prefs', u.notification_prefs
           )
      FROM public.users u
     WHERE u.id = p_user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_own_profile_private(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_own_profile_private(UUID) TO authenticated, service_role;
