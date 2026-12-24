-- Migration: 20261224000100_launch_security_and_integrity.sql
--
-- Launch security and integrity hardening across RPCs, triggers, and RLS:
--   1. claim_profile(): disallow claiming unowned admin profiles.
--   2. beers / beer_stamps: stamp beers.created_at on the server for client
--      roles and keep a redeemed stamp bound once its beer has been logged
--      (rollback remains allowed while no matching beer exists).
--   3. redeem_promo_code(): require redeemed_at IS NULL, redeemed_by IS NULL,
--      and active = true; distinguish 'already_redeemed' and 'inactive'.
--   4. create_event_moment(): validate storage path prefix (event_id/),
--      disallow traversal/double/leading slashes and backslashes, and require
--      an allowed image extension (jpg, jpeg, png, webp). Does not require a
--      pre-existing storage.objects row.
--   5. create_event_poll() & enqueue_event_notifications(): compare boolean
--      notification prefs safely in jsonb and exclude bidirectional
--      user_blocks between sender/creator and recipient.
--   6. beers_insert_own_or_stamp & comments_insert_own: disallow inserts by or
--      targeting members removed from the event while keeping admin/manager
--      logging for non-removed members intact.
--   7. vote_event_poll(): lock poll row FOR SHARE and reject NULL option_index
--      with SQLSTATE 22023.
--   8. start_round(): require active authorizing events not to be expired.
--   9. event_memberships: forget self-join state when status transitions to
--      'removed', and prevent non-managers from changing event_id or user_id.
--  10. close_event_poll() & set_event_vip(): require event access for poll
--      creators closing a poll and active membership (or creator) for the
--      chosen VIP user.
--
-- Compatible with installed app versions.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. claim_profile(): admin profiles cannot be claimed
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.claim_profile(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owner UUID;
  v_is_admin BOOLEAN;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  SELECT owner_auth_id, COALESCE(is_admin, false)
    INTO v_owner, v_is_admin
    FROM public.users
   WHERE id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;
  IF v_owner = v_uid THEN
    RETURN jsonb_build_object('ok', true, 'claimed', false);
  END IF;
  IF v_owner IS NOT NULL THEN
    RAISE EXCEPTION 'profile belongs to another device' USING ERRCODE = '42501';
  END IF;
  IF v_is_admin THEN
    RAISE EXCEPTION 'admin profiles cannot be claimed' USING ERRCODE = '42501';
  END IF;

  UPDATE public.users
     SET owner_auth_id = v_uid
   WHERE id = p_user_id
     AND owner_auth_id IS NULL
     AND NOT COALESCE(is_admin, false);
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'claimed', true);
  END IF;

  RAISE EXCEPTION 'profile belongs to another device' USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.claim_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_profile(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. beers.created_at server clock & beer_stamps rollback guard
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.beers_server_created_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.created_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.beers_server_created_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS beers_server_created_at_trg ON public.beers;
CREATE TRIGGER beers_server_created_at_trg
  BEFORE INSERT ON public.beers
  FOR EACH ROW EXECUTE FUNCTION public.beers_server_created_at();

CREATE OR REPLACE FUNCTION public.beer_stamps_server_consumed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.consumed_by IS NULL THEN
      IF OLD.consumed_by IS NOT NULL
         AND OLD.consumed_at IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM public.beers b
            WHERE b.user_id = OLD.user_id
              AND b.event_id = OLD.event_id
              AND b.added_by = OLD.consumed_by
              AND b.created_at >= OLD.consumed_at
         ) THEN
        RAISE EXCEPTION 'cannot clear stamp redemption after a beer has been logged'
          USING ERRCODE = '42501';
      END IF;
      NEW.consumed_at := NULL;
    ELSIF OLD.consumed_by IS DISTINCT FROM NEW.consumed_by THEN
      NEW.consumed_at := now();
    ELSE
      NEW.consumed_at := OLD.consumed_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.beer_stamps_server_consumed_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS beer_stamps_server_consumed_at_trg ON public.beer_stamps;
CREATE TRIGGER beer_stamps_server_consumed_at_trg
  BEFORE UPDATE ON public.beer_stamps
  FOR EACH ROW EXECUTE FUNCTION public.beer_stamps_server_consumed_at();

-- ---------------------------------------------------------------------------
-- 3. redeem_promo_code(): enforce redeemed_at IS NULL and active = TRUE
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.redeem_promo_code(
  p_code TEXT,
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code TEXT := upper(trim(COALESCE(p_code, '')));
  v_row public.promo_codes%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_credits INTEGER;
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;

  UPDATE public.promo_codes
     SET redeemed_by = p_user_id,
         redeemed_at = v_now,
         active = FALSE
   WHERE upper(code) = v_code
     AND redeemed_at IS NULL
     AND redeemed_by IS NULL
     AND COALESCE(active, TRUE) = TRUE
     AND (expires_at IS NULL OR expires_at > v_now)
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.promo_codes WHERE upper(code) = v_code;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
    ELSIF v_row.redeemed_at IS NOT NULL OR v_row.redeemed_by IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_redeemed');
    ELSIF NOT COALESCE(v_row.active, TRUE) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'inactive');
    ELSE
      RETURN jsonb_build_object('ok', false, 'reason', 'expired');
    END IF;
  END IF;

  v_credits := GREATEST(COALESCE(v_row.credits, 1), 1);

  IF v_row.type = 'event_day' THEN
    UPDATE public.users
       SET paid_event_credits_day = COALESCE(paid_event_credits_day, 0) + v_credits
     WHERE id = p_user_id;
  ELSIF v_row.type = 'event_weekend' THEN
    UPDATE public.users
       SET paid_event_credits_weekend = COALESCE(paid_event_credits_weekend, 0) + v_credits
     WHERE id = p_user_id;
  ELSIF v_row.type = 'lifetime' THEN
    UPDATE public.users
       SET subscription_tier = 'lifetime',
           lifetime_pass = TRUE,
           lifetime_pass_granted_at = v_now,
           lifetime_pass_code = v_row.code
     WHERE id = p_user_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'type', v_row.type,
    'credits', v_credits,
    'user', to_jsonb((SELECT u FROM public.users u WHERE u.id = p_user_id))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_promo_code(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_promo_code(TEXT, UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. create_event_moment(): validate storage path prefix and format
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

-- ---------------------------------------------------------------------------
-- 5. create_event_poll() & enqueue_event_notifications(): safe prefs + blocks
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
-- 6. beers & comments INSERT policies: exclude removed event members
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "beers_insert_own_or_stamp" ON public.beers;
CREATE POLICY "beers_insert_own_or_stamp" ON public.beers
  FOR INSERT TO authenticated
  WITH CHECK (
    (added_by IS NULL OR public.owns_profile(added_by))
    AND (
      event_id IS NULL
      OR (
        NOT public.is_removed_event_member(event_id, user_id)
        AND (added_by IS NULL OR NOT public.is_removed_event_member(event_id, added_by))
      )
    )
    AND (
      public.owns_profile(user_id)
      OR public.can_log_beer_via_stamp(user_id, event_id, added_by)
      OR (
        added_by IS NOT NULL
        AND (
          public.owns_admin_profile(added_by)
          OR (event_id IS NOT NULL AND public.can_manage_event(event_id))
        )
      )
    )
  );

DROP POLICY IF EXISTS "comments_insert_own" ON public.comments;
CREATE POLICY "comments_insert_own" ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.beers b
       WHERE b.id = beer_id
         AND b.event_id IS NOT NULL
         AND public.is_removed_event_member(b.event_id, user_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 7. vote_event_poll(): FOR SHARE lock + explicit NULL option_index check
-- ---------------------------------------------------------------------------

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

  SELECT * INTO v_poll FROM public.event_polls WHERE id = p_poll_id FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Poll not found' USING ERRCODE = 'P0002';
  END IF;

  IF NOT public.can_access_event(v_poll.event_id) THEN
    RAISE EXCEPTION 'Not authorized to access event' USING ERRCODE = '42501';
  END IF;

  IF v_poll.is_closed THEN
    RAISE EXCEPTION 'Poll is closed' USING ERRCODE = '22023';
  END IF;
  IF p_option_index IS NULL
     OR p_option_index < 0
     OR p_option_index >= jsonb_array_length(v_poll.options) THEN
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

-- ---------------------------------------------------------------------------
-- 8. start_round(): require authorizing active events not to be expired
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.start_round(
  p_user_id UUID,
  p_name TEXT,
  p_pass_type TEXT,
  p_request_id UUID,
  p_beer_price NUMERIC DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_event public.events%ROWTYPE;
  v_name TEXT := btrim(COALESCE(p_name, ''), E' \t\r\n');
  v_price NUMERIC := round(COALESCE(p_beer_price, 5.00), 2);
  v_duration INTERVAL;
  v_booking JSONB;
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request id is required' USING ERRCODE = '22023';
  END IF;

  -- Parallel starts of one profile wait here for each other. The statements
  -- below then see the passes and the round of the start that came first.
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id FOR UPDATE;

  SELECT * INTO v_event
    FROM public.events
   WHERE created_by = p_user_id
     AND start_request_id = p_request_id;
  IF FOUND THEN
    IF v_event.is_active AND (v_event.expires_at IS NULL OR v_event.expires_at > now()) THEN
      RETURN jsonb_build_object('ok', true, 'created', false, 'event', to_jsonb(v_event));
    END IF;
    RETURN jsonb_build_object('ok', false, 'reason', 'request_used');
  END IF;

  -- Same rule as in the app: admins, and owners/admins of a non-expired active round.
  IF NOT (
    COALESCE(v_user.is_admin, false)
    OR EXISTS (
      SELECT 1
        FROM public.event_memberships m
        JOIN public.events e ON e.id = m.event_id
       WHERE m.user_id = p_user_id
         AND m.role IN ('owner', 'admin')
         AND m.status = 'active'
         AND e.is_active
         AND (e.expires_at IS NULL OR e.expires_at > now())
    )
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;

  IF v_name = '' OR char_length(v_name) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_name');
  END IF;
  IF public.contains_objectionable_text(v_name) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'objectionable_name');
  END IF;

  -- Keep in step with PASS_TYPE_DURATIONS_DAYS in the app.
  v_duration := CASE p_pass_type
    WHEN 'day' THEN interval '1 day'
    WHEN 'week' THEN interval '3 days'
  END;
  IF v_duration IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_pass_type');
  END IF;

  IF v_price <= 0 OR v_price > 1000 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_price');
  END IF;

  IF COALESCE(v_user.lifetime_pass, false) OR v_user.subscription_tier = 'lifetime' THEN
    v_booking := jsonb_build_object('ok', true, 'used', 'lifetime');
  ELSE
    -- The app shows "uses 1 event pass", whatever the kind of pass and the day:
    -- spend exactly one, in the fixed order free, day, weekend.
    v_booking := public.consume_event_credit(p_user_id, 'day');
    IF NOT (v_booking ->> 'ok')::boolean THEN
      v_booking := public.consume_event_credit(p_user_id, 'weekend');
    END IF;
    IF NOT (v_booking ->> 'ok')::boolean THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'no_credits');
    END IF;
  END IF;

  -- The owner membership is created by ensure_event_owner_membership().
  INSERT INTO public.events
    (name, created_by, is_active, pass_type, beer_price, expires_at, start_request_id)
  VALUES
    (v_name, p_user_id, true, p_pass_type, v_price, now() + v_duration, p_request_id)
  RETURNING * INTO v_event;

  RETURN jsonb_build_object(
    'ok', true, 'created', true, 'used', v_booking ->> 'used', 'event', to_jsonb(v_event)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.start_round(UUID, TEXT, TEXT, UUID, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_round(UUID, TEXT, TEXT, UUID, NUMERIC) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. event_memberships: forget self-join on removal & protect key columns
-- ---------------------------------------------------------------------------

DROP TRIGGER IF EXISTS forget_event_self_join_removed_trg ON public.event_memberships;
CREATE TRIGGER forget_event_self_join_removed_trg
  AFTER UPDATE ON public.event_memberships
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM 'removed' AND NEW.status = 'removed')
  EXECUTE FUNCTION public.forget_event_self_join();

CREATE OR REPLACE FUNCTION public.guard_event_membership_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF public.owns_profile(OLD.user_id) THEN
      RETURN OLD;
    END IF;
    UPDATE public.event_memberships
       SET status = 'removed'
     WHERE id = OLD.id
       AND status <> 'removed';
    RETURN NULL;
  END IF;

  IF NOT public.can_manage_event(OLD.event_id)
     AND (NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    RAISE EXCEPTION 'cannot change membership event or user' USING ERRCODE = '42501';
  END IF;

  IF public.owns_profile(OLD.user_id) AND OLD.status <> 'removed' THEN
    IF NEW.status = 'removed' THEN
      DELETE FROM public.event_memberships WHERE id = OLD.id;
      RETURN NULL;
    END IF;
    -- Joining upserts role 'member' without an inviter; role changes made in
    -- the event settings always name the manager in invited_by.
    IF NEW.role = 'member' AND OLD.role <> 'member' AND NEW.invited_by IS NULL THEN
      NEW.role := OLD.role;
      NEW.invited_by := OLD.invited_by;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_event_membership_changes() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. close_event_poll() & set_event_vip(): event access & VIP membership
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
      AND em.status = 'active'
  );

  IF NOT v_is_admin
     AND (v_poll.created_by IS DISTINCT FROM p_user_id OR NOT public.can_access_event(v_poll.event_id)) THEN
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
