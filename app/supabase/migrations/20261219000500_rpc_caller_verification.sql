-- Migration: 20261219000500_rpc_caller_verification.sql
--
-- Every SECURITY DEFINER RPC now derives the caller from `auth.uid()` (the
-- installation's anonymous sign-in) and verifies that the caller OWNS the
-- profile it acts on (see 20261219000400_profile_ownership.sql and
-- docs/architecture/adr-0001-anonymous-auth-profile-ownership.md).
-- `p_user_id` / `p_created_by` are kept for API compatibility but only mean
-- "which of my profiles"; they are no longer trusted for authorization.
--
-- Grants: EXECUTE is revoked from PUBLIC and `anon` (Supabase grants new
-- functions to anon explicitly via default privileges, so `FROM PUBLIC` alone
-- is not enough) and granted to `authenticated` (anonymous sign-ins have that
-- role). `grant_event_credits` is service_role only: it will be called by the
-- IAP-verification edge function, never by the app.
--
-- Authorization failures raise SQLSTATE 42501.
-- Idempotent: CREATE OR REPLACE with unchanged signatures + re-runnable grants.

-- ---------------------------------------------------------------------------
-- Push tokens
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.register_device_token(
  p_user_id UUID,
  p_token TEXT,
  p_platform TEXT DEFAULT NULL
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  IF p_token IS NULL OR length(trim(p_token)) = 0 THEN
    RAISE EXCEPTION 'token is required' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.device_tokens (user_id, token, platform)
  VALUES (p_user_id, trim(p_token), p_platform)
  ON CONFLICT (user_id, token) DO UPDATE
    SET platform = COALESCE(EXCLUDED.platform, public.device_tokens.platform);
END;
$$;

CREATE OR REPLACE FUNCTION public.unregister_device_token(
  p_user_id UUID,
  p_token TEXT
) RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  DELETE FROM public.device_tokens
   WHERE user_id = p_user_id
     AND token = p_token;
END;
$$;

-- ---------------------------------------------------------------------------
-- Codes
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.redeem_lifetime_pass_code(
  p_code TEXT,
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code TEXT := upper(trim(COALESCE(p_code, '')));
  v_row public.lifetime_pass_codes%ROWTYPE;
  v_now TIMESTAMPTZ := now();
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  IF v_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'empty_code');
  END IF;

  UPDATE public.lifetime_pass_codes
     SET redeemed_by = p_user_id,
         redeemed_at = v_now
   WHERE code = v_code
     AND redeemed_at IS NULL
     AND (expires_at IS NULL OR expires_at > v_now)
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.lifetime_pass_codes WHERE code = v_code;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
    ELSIF v_row.redeemed_at IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_redeemed');
    ELSE
      RETURN jsonb_build_object('ok', false, 'reason', 'expired');
    END IF;
  END IF;

  UPDATE public.users
     SET subscription_tier = 'lifetime',
         lifetime_pass = TRUE,
         lifetime_pass_granted_at = v_now,
         lifetime_pass_code = v_code
   WHERE id = p_user_id;

  RETURN jsonb_build_object(
    'ok', true,
    'user', to_jsonb((SELECT u FROM public.users u WHERE u.id = p_user_id))
  );
END;
$$;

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
     AND redeemed_by IS NULL
     AND (expires_at IS NULL OR expires_at > v_now)
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    SELECT * INTO v_row FROM public.promo_codes WHERE upper(code) = v_code;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
    ELSIF v_row.redeemed_by IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_redeemed');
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

-- Code creation/listing: the caller must own the given profile AND that
-- profile must be an admin. Passing someone else's admin UUID no longer works.
CREATE OR REPLACE FUNCTION public.create_lifetime_pass_code(
  p_created_by UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_alphabet TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code TEXT;
  v_row public.lifetime_pass_codes%ROWTYPE;
  i INTEGER;
BEGIN
  IF NOT public.owns_admin_profile(p_created_by) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;

  FOR attempt IN 1..5 LOOP
    v_code := 'LIFE';
    FOR i IN 1..12 LOOP
      IF i % 4 = 1 THEN
        v_code := v_code || '-';
      END IF;
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::INT, 1);
    END LOOP;

    BEGIN
      INSERT INTO public.lifetime_pass_codes (code, created_by)
      VALUES (v_code, p_created_by)
      RETURNING * INTO v_row;
      RETURN to_jsonb(v_row);
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_promo_code(
  p_type TEXT,
  p_created_by UUID,
  p_credits INTEGER DEFAULT 1
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.promo_codes%ROWTYPE;
BEGIN
  IF NOT public.owns_admin_profile(p_created_by) THEN
    RAISE EXCEPTION 'not authorized' USING ERRCODE = '42501';
  END IF;
  IF p_type NOT IN ('event_day', 'event_weekend', 'lifetime') THEN
    RAISE EXCEPTION 'invalid promo code type' USING ERRCODE = '22023';
  END IF;

  FOR attempt IN 1..5 LOOP
    BEGIN
      INSERT INTO public.promo_codes (code, type, credits, created_by)
      VALUES (
        upper(substr(replace(gen_random_uuid()::TEXT, '-', ''), 1, 8)),
        p_type,
        LEAST(GREATEST(COALESCE(p_credits, 1), 1), 100),
        p_created_by
      )
      RETURNING * INTO v_row;
      RETURN to_jsonb(v_row);
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_lifetime_pass_codes(
  p_created_by UUID
) RETURNS SETOF public.lifetime_pass_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.owns_admin_profile(p_created_by) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT * FROM public.lifetime_pass_codes
     WHERE created_by = p_created_by
     ORDER BY created_at DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.list_promo_codes(
  p_created_by UUID
) RETURNS SETOF public.promo_codes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.owns_admin_profile(p_created_by) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT * FROM public.promo_codes
     WHERE created_by = p_created_by
     ORDER BY created_at DESC;
END;
$$;

-- ---------------------------------------------------------------------------
-- Event credits
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.consume_event_credit(
  p_user_id UUID,
  p_pricing_type TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_used TEXT;
BEGIN
  PERFORM public.assert_owns_profile(p_user_id);
  IF p_pricing_type NOT IN ('day', 'weekend') THEN
    RAISE EXCEPTION 'invalid pricing type' USING ERRCODE = '22023';
  END IF;

  UPDATE public.users
     SET free_event_credits = free_event_credits - 1
   WHERE id = p_user_id
     AND COALESCE(free_event_credits, 0) > 0;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'used', 'free');
  END IF;

  IF p_pricing_type = 'day' THEN
    UPDATE public.users
       SET paid_event_credits_day = paid_event_credits_day - 1
     WHERE id = p_user_id
       AND COALESCE(paid_event_credits_day, 0) > 0;
    v_used := 'day';
  ELSE
    UPDATE public.users
       SET paid_event_credits_weekend = paid_event_credits_weekend - 1
     WHERE id = p_user_id
       AND COALESCE(paid_event_credits_weekend, 0) > 0;
    v_used := 'weekend';
  END IF;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'used', v_used);
  END IF;

  RETURN jsonb_build_object('ok', false, 'reason', 'no_credits');
END;
$$;

-- service_role only (IAP verification edge function). The role check inside
-- is defence in depth in case a future migration re-grants EXECUTE.
CREATE OR REPLACE FUNCTION public.grant_event_credits(
  p_user_id UUID,
  p_pricing_type TEXT,
  p_amount INTEGER DEFAULT 1
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_amount INTEGER := GREATEST(COALESCE(p_amount, 1), 1);
BEGIN
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'grant_event_credits is server-only' USING ERRCODE = '42501';
  END IF;
  IF p_pricing_type NOT IN ('day', 'weekend') THEN
    RAISE EXCEPTION 'invalid pricing type' USING ERRCODE = '22023';
  END IF;

  IF p_pricing_type = 'day' THEN
    UPDATE public.users
       SET paid_event_credits_day = COALESCE(paid_event_credits_day, 0) + v_amount
     WHERE id = p_user_id;
  ELSE
    UPDATE public.users
       SET paid_event_credits_weekend = COALESCE(paid_event_credits_weekend, 0) + v_amount
     WHERE id = p_user_id;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------------
-- Account deletion (body as in 20261219000200, plus the ownership check)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.delete_user_account(
  p_user_id UUID
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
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

  DELETE FROM public.device_tokens WHERE user_id = p_user_id;
  DELETE FROM public.notifications WHERE target_user = p_user_id;

  UPDATE public.beers SET added_by = NULL WHERE added_by = p_user_id;
  UPDATE public.events SET created_by = NULL WHERE created_by = p_user_id;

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

  RETURN jsonb_build_object('ok', true);
END;
$$;

COMMENT ON FUNCTION public.delete_user_account(UUID) IS
  'Deletes a profile the caller owns plus all personal data (Guideline 5.1.1(v)).';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_fn TEXT;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.register_device_token(uuid, text, text)',
    'public.unregister_device_token(uuid, text)',
    'public.redeem_lifetime_pass_code(text, uuid)',
    'public.redeem_promo_code(text, uuid)',
    'public.create_lifetime_pass_code(uuid)',
    'public.create_promo_code(text, uuid, integer)',
    'public.list_lifetime_pass_codes(uuid)',
    'public.list_promo_codes(uuid)',
    'public.consume_event_credit(uuid, text)',
    'public.delete_user_account(uuid)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', v_fn);
  END LOOP;
END$$;

REVOKE ALL ON FUNCTION public.grant_event_credits(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_event_credits(UUID, TEXT, INTEGER) TO service_role;
