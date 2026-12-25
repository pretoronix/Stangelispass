-- Migration: 20261225000500_open_round_start_to_profile_owners.sql
--
-- Allow any authenticated profile owner to start a round with their own
-- profile (using their free credit, purchased Event Pass, or Lifetime Pass).
-- Previously `start_round()` required `users.is_admin` or an active-round
-- admin membership, which prevented every user after the very first profile in
-- the database from starting a round — even after purchasing an Event Pass via
-- Apple In-App Purchase (Guideline 3.1.1).
--
-- Ownership is still enforced strictly via `assert_owns_profile(p_user_id)`,
-- and `ensure_event_owner_membership()` grants the starter the `owner` role
-- for the newly created round.
--
-- Idempotent: safe to re-run.

CREATE OR REPLACE FUNCTION public.start_round(
  p_user_id UUID,
  p_name TEXT,
  p_pass_type TEXT,
  p_request_id UUID,
  p_beer_price NUMERIC DEFAULT NULL,
  p_event_template TEXT DEFAULT 'classic',
  p_drink_mode TEXT DEFAULT 'beer',
  p_accent_theme TEXT DEFAULT 'amber'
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
  v_template TEXT := COALESCE(NULLIF(btrim(COALESCE(p_event_template, '')), ''), 'classic');
  v_drink_mode TEXT := COALESCE(NULLIF(btrim(COALESCE(p_drink_mode, '')), ''), 'beer');
  v_theme TEXT := COALESCE(NULLIF(btrim(COALESCE(p_accent_theme, '')), ''), 'amber');
  v_duration INTERVAL;
  v_booking JSONB;
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'request id is required' USING ERRCODE = '22023';
  END IF;

  -- Parallel starts of one profile wait here for each other.
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;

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

  IF v_name = '' OR char_length(v_name) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_name');
  END IF;
  IF public.contains_objectionable_text(v_name) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'objectionable_name');
  END IF;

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

  IF v_template NOT IN ('classic', 'groom', 'bride', 'couple') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_event_template');
  END IF;
  IF v_drink_mode NOT IN ('beer', 'prosecco', 'cocktails', 'all_drinks') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_drink_mode');
  END IF;
  IF v_theme NOT IN ('amber', 'rose_gold', 'midnight_gold') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_accent_theme');
  END IF;

  IF COALESCE(v_user.lifetime_pass, false) OR v_user.subscription_tier = 'lifetime' THEN
    v_booking := jsonb_build_object('ok', true, 'used', 'lifetime');
  ELSE
    v_booking := public.consume_event_credit(p_user_id, 'day');
    IF NOT (v_booking ->> 'ok')::boolean THEN
      v_booking := public.consume_event_credit(p_user_id, 'weekend');
    END IF;
    IF NOT (v_booking ->> 'ok')::boolean THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'no_credits');
    END IF;
  END IF;

  INSERT INTO public.events (
    name,
    created_by,
    is_active,
    pass_type,
    beer_price,
    expires_at,
    start_request_id,
    event_template,
    drink_mode,
    accent_theme
  )
  VALUES (
    v_name,
    p_user_id,
    true,
    p_pass_type,
    v_price,
    now() + v_duration,
    p_request_id,
    v_template,
    v_drink_mode,
    v_theme
  )
  RETURNING * INTO v_event;

  RETURN jsonb_build_object(
    'ok', true, 'created', true, 'used', v_booking ->> 'used', 'event', to_jsonb(v_event)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.start_round(UUID, TEXT, TEXT, UUID, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_round(UUID, TEXT, TEXT, UUID, NUMERIC, TEXT, TEXT, TEXT) TO authenticated, service_role;
