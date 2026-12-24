-- Migration: 20261224000200_ugc_filter_and_events_guards.sql
--
-- Content filtering, event column guards, and report access scoping:
--   1. Apply public.contains_objectionable_text() across polls, VIP quotes,
--      VIP titles, moment captions, notification title/body payloads, and
--      new/updated users.name and events.name rows.
--      Carries forward all rules from 20261224000100 for shared RPCs.
--   2. Prevent client roles from changing events.created_by or
--      events.start_request_id, and add a beer_price <= 1000 CHECK constraint
--      (NOT VALID so existing historical rows cannot block migration).
--   3. report_content(): require event access when reporting moments, polls,
--      or VIP quotes (returning target_not_found otherwise).
--
-- Compatible with installed app versions.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. UGC text filter on RPCs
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
  IF public.contains_objectionable_text(v_question) THEN
    RAISE EXCEPTION 'Poll question contains language that is not allowed' USING ERRCODE = '22023';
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
    IF public.contains_objectionable_text(v_opt) THEN
      RAISE EXCEPTION 'Poll option contains language that is not allowed' USING ERRCODE = '22023';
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

  -- Enqueue neutral push notification for opted-in event members (excl. creator
  -- and any user_blocks pair in either direction).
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
  JOIN public.users creator ON creator.id = p_created_by
  JOIN public.event_self_joins j ON j.event_id = em.event_id AND j.user_id = em.user_id
  WHERE em.event_id = p_event_id
    AND em.status = 'active'
    AND em.user_id <> p_created_by
    AND (u.notification_prefs -> 'admin_broadcasts') IS DISTINCT FROM 'false'::jsonb
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
       WHERE (b.owner_auth_id = creator.owner_auth_id AND b.blocked_user_id = u.id)
          OR (b.owner_auth_id = u.owner_auth_id AND b.blocked_user_id = creator.id)
    );

  RETURN v_poll;
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_poll(UUID, UUID, TEXT, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_event_poll(UUID, UUID, TEXT, JSONB) TO authenticated;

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
  IF public.contains_objectionable_text(v_quote) THEN
    RAISE EXCEPTION 'Quote contains language that is not allowed' USING ERRCODE = '22023';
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
  IF v_title IS NOT NULL AND public.contains_objectionable_text(v_title) THEN
    RAISE EXCEPTION 'VIP title contains language that is not allowed' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_vip_user_id IS NOT NULL AND NOT (
    EXISTS (
      SELECT 1 FROM public.event_memberships em
       WHERE em.event_id = p_event_id
         AND em.user_id = p_vip_user_id
         AND em.status = 'active'
    )
    OR EXISTS (
      SELECT 1 FROM public.events e
       WHERE e.id = p_event_id
         AND e.created_by = p_vip_user_id
    )
  ) THEN
    RAISE EXCEPTION 'VIP user must be an active member of the event' USING ERRCODE = '22023';
  END IF;

  UPDATE public.events
  SET
    vip_user_id = p_vip_user_id,
    vip_title = CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'Groom') END
  WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'vip_user_id', p_vip_user_id,
    'vip_title', CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'Groom') END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) TO authenticated;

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
  v_path TEXT := trim(COALESCE(p_storage_path, ''));
  v_row public.event_moments;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_user_id);

  IF v_caption IS NOT NULL AND char_length(v_caption) > 120 THEN
    RAISE EXCEPTION 'Caption must be 120 characters or fewer' USING ERRCODE = '22023';
  END IF;
  IF v_caption IS NOT NULL AND public.contains_objectionable_text(v_caption) THEN
    RAISE EXCEPTION 'Caption contains language that is not allowed' USING ERRCODE = '22023';
  END IF;

  IF char_length(v_path) = 0 THEN
    RAISE EXCEPTION 'Storage path is required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_access_event(p_event_id) THEN
    RAISE EXCEPTION 'Not authorized to access event' USING ERRCODE = '42501';
  END IF;

  IF NOT starts_with(v_path, p_event_id::text || '/')
     OR left(v_path, 1) = '/'
     OR position('..' IN v_path) > 0
     OR position('//' IN v_path) > 0
     OR position(E'\\' IN v_path) > 0
     OR v_path !~* '\.(jpg|jpeg|png|webp)$' THEN
    RAISE EXCEPTION 'Invalid storage path' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.event_moments (event_id, user_id, storage_path, caption)
  VALUES (p_event_id, p_user_id, v_path, v_caption)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_moment(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_event_moment(UUID, UUID, TEXT, TEXT) TO authenticated;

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
  IF public.contains_objectionable_text(p_payload ->> 'title')
     OR public.contains_objectionable_text(p_payload ->> 'body') THEN
    RAISE EXCEPTION 'notification text contains language that is not allowed' USING ERRCODE = '22023';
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
    JOIN public.users sender ON sender.id = p_sender_id
   WHERE u.id = ANY(COALESCE(v_targets, ARRAY[]::UUID[]))
     AND u.id <> p_sender_id
     AND (u.notification_prefs -> v_pref) IS DISTINCT FROM 'false'::jsonb
     AND NOT public.is_removed_event_member(p_event_id, u.id)
     AND NOT EXISTS (
       SELECT 1 FROM public.user_blocks b
        WHERE (b.owner_auth_id = sender.owner_auth_id AND b.blocked_user_id = u.id)
           OR (b.owner_auth_id = u.owner_auth_id AND b.blocked_user_id = sender.id)
     );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.enqueue_event_notifications(UUID, UUID, TEXT, UUID[], JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_event_notifications(UUID, UUID, TEXT, UUID[], JSONB) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. UGC text filter triggers on users.name and events.name
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.check_user_name_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.contains_objectionable_text(NEW.name) THEN
    RAISE EXCEPTION 'profile name contains language that is not allowed' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_user_name_text() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS check_user_name_text_trg ON public.users;
CREATE TRIGGER check_user_name_text_trg
  BEFORE INSERT OR UPDATE OF name ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.check_user_name_text();

CREATE OR REPLACE FUNCTION public.check_event_name_text()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.contains_objectionable_text(NEW.name) THEN
    RAISE EXCEPTION 'event name contains language that is not allowed' USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.check_event_name_text() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS check_event_name_text_trg ON public.events;
CREATE TRIGGER check_event_name_text_trg
  BEFORE INSERT OR UPDATE OF name ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.check_event_name_text();

-- ---------------------------------------------------------------------------
-- 3. events: immutable columns guard & beer_price upper bound
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.guard_events_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.start_request_id IS DISTINCT FROM OLD.start_request_id THEN
      RAISE EXCEPTION 'cannot modify immutable event columns' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_events_immutable_columns() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_events_immutable_columns_trg ON public.events;
CREATE TRIGGER guard_events_immutable_columns_trg
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.guard_events_immutable_columns();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.events'::regclass
       AND conname = 'events_beer_price_max'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_beer_price_max
      CHECK (beer_price IS NULL OR beer_price <= 1000) NOT VALID;
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 4. report_content(): require event access for event-scoped UGC targets
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.report_content(
  p_reporter_id UUID,
  p_target_type TEXT,
  p_target_id UUID,
  p_reason TEXT,
  p_note TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_user UUID;
  v_target_text TEXT;
  v_found BOOLEAN := false;
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.owns_profile(p_reporter_id) THEN
    RAISE EXCEPTION 'not authorized for this profile' USING ERRCODE = '42501';
  END IF;
  IF p_target_type IS NULL OR p_target_type NOT IN ('comment', 'profile', 'moment', 'poll', 'vip_quote') THEN
    RAISE EXCEPTION 'invalid target type' USING ERRCODE = '22023';
  END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('spam', 'harassment', 'inappropriate', 'other') THEN
    RAISE EXCEPTION 'invalid reason' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 500 THEN
    RAISE EXCEPTION 'note too long' USING ERRCODE = '22023';
  END IF;

  IF p_target_type = 'comment' THEN
    SELECT c.user_id, c.text INTO v_target_user, v_target_text
      FROM public.comments c WHERE c.id = p_target_id;
    v_found := FOUND;
  ELSIF p_target_type = 'profile' THEN
    SELECT u.id, u.name INTO v_target_user, v_target_text
      FROM public.users u WHERE u.id = p_target_id;
    v_found := FOUND;
  ELSIF p_target_type = 'moment' THEN
    SELECT m.user_id, COALESCE(NULLIF(btrim(m.caption), ''), '[photo moment]')
      INTO v_target_user, v_target_text
      FROM public.event_moments m
     WHERE m.id = p_target_id
       AND public.can_access_event(m.event_id);
    v_found := FOUND;
  ELSIF p_target_type = 'poll' THEN
    SELECT p.created_by, p.question INTO v_target_user, v_target_text
      FROM public.event_polls p
     WHERE p.id = p_target_id
       AND public.can_access_event(p.event_id);
    v_found := FOUND;
  ELSIF p_target_type = 'vip_quote' THEN
    SELECT q.author_id, q.quote INTO v_target_user, v_target_text
      FROM public.event_vip_quotes q
     WHERE q.id = p_target_id
       AND public.can_access_event(q.event_id);
    v_found := FOUND;
  END IF;

  IF NOT v_found THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'target_not_found');
  END IF;

  -- Simple abuse brake: at most 30 reports per identity and hour.
  IF (SELECT count(*) FROM public.content_reports
       WHERE reporter_auth_id = v_uid
         AND created_at > now() - interval '1 hour') >= 30 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
  END IF;

  INSERT INTO public.content_reports (
    reporter_id, reporter_auth_id, target_type, target_id,
    target_user_id, target_text, reason, note
  ) VALUES (
    p_reporter_id, v_uid, p_target_type, p_target_id,
    v_target_user, v_target_text, p_reason, v_note
  )
  ON CONFLICT (reporter_auth_id, target_type, target_id) WHERE status = 'open'
  DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.content_reports
     WHERE reporter_auth_id = v_uid
       AND target_type = p_target_type
       AND target_id = p_target_id
       AND status = 'open';
    RETURN jsonb_build_object('ok', true, 'id', v_id, 'duplicate', true);
  END IF;

  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) TO authenticated, service_role;
