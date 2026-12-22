-- Migration: 20261221001000_start_round.sql
--
-- ADR 0011: a round starts in one server transaction. start_round() checks the
-- caller, the permission and the input, spends one pass unless the profile has
-- lifetime access, and creates the event. Any failure leaves both the passes
-- and the events untouched.
--
-- The app sends a request id with every start. A repeated call (lost response,
-- double tap) with the same id returns the round that already exists.
--
-- Compatible with earlier app versions.
--
-- Idempotent: safe to re-run.

ALTER TABLE public.events ADD COLUMN IF NOT EXISTS start_request_id UUID;

COMMENT ON COLUMN public.events.start_request_id IS
  'Client-generated id of the start_round() call that created the event; NULL for direct inserts.';

CREATE UNIQUE INDEX IF NOT EXISTS events_start_request_key
  ON public.events (created_by, start_request_id)
  WHERE start_request_id IS NOT NULL;

-- Returns {ok: true, created, used, event}; `used` is 'lifetime', 'free',
-- 'day' or 'weekend' and missing when the round already existed.
-- Otherwise {ok: false, reason}:
--   not_allowed          the profile may not start a round
--   invalid_name         empty or longer than 120 characters
--   objectionable_name   blocked by the content filter
--   invalid_pass_type    not 'day' (1 day) or 'week' (3 days)
--   invalid_price        not between 0.01 and 1000
--   no_credits           no lifetime access and no pass left
--   request_used         the round of this request id is closed or expired
-- Raises 42501 for a profile the caller does not own, 22023 without request id.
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

  -- Same rule as in the app: admins, and owners/admins of an active round.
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
