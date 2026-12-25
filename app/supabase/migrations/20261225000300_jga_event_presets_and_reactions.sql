-- Migration: 20261225000300_jga_event_presets_and_reactions.sql
--
-- Phase 1 JGA optimizations for men's, women's, and mixed bachelor/bachelorette
-- parties:
--   1. Add optional event customization columns to `public.events`:
--      - `event_template`: 'classic' | 'groom' | 'bride' | 'couple'
--      - `drink_mode`: 'beer' | 'prosecco' | 'cocktails' | 'all_drinks'
--      - `accent_theme`: 'amber' | 'rose_gold' | 'midnight_gold'
--   2. Extend `public.start_round(...)` with defaulted parameters so earlier
--      5-argument callers continue working identically while newer clients can
--      persist template, drink mode, and accent theme atomically (ADR 0011).
--   3. Expand `public.beer_reactions.emoji` allow-list with `cheers`, `ring`,
--      and `crown` (fixed preset list, zero free-text UGC risk; Guideline 1.2).
--   4. Make `public.set_event_vip(...)` default to gender-neutral `'VIP'`
--      instead of hardcoding `'Groom'`.
--
-- Idempotent and additive: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Events columns for templates, drink profiles, and accent themes
-- ---------------------------------------------------------------------------

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS event_template TEXT NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS drink_mode TEXT NOT NULL DEFAULT 'beer',
  ADD COLUMN IF NOT EXISTS accent_theme TEXT NOT NULL DEFAULT 'amber';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.events'::regclass
       AND conname = 'events_event_template_check'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_event_template_check
      CHECK (event_template IN ('classic', 'groom', 'bride', 'couple'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.events'::regclass
       AND conname = 'events_drink_mode_check'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_drink_mode_check
      CHECK (drink_mode IN ('beer', 'prosecco', 'cocktails', 'all_drinks'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.events'::regclass
       AND conname = 'events_accent_theme_check'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_accent_theme_check
      CHECK (accent_theme IN ('amber', 'rose_gold', 'midnight_gold'));
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 2. Extend start_round() with defaulted template/drink/theme parameters
-- ---------------------------------------------------------------------------

-- Drop the 5-argument overload before defining the 8-argument function with
-- defaults so calls with 5 arguments resolve unambiguously.
DROP FUNCTION IF EXISTS public.start_round(UUID, TEXT, TEXT, UUID, NUMERIC);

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

-- ---------------------------------------------------------------------------
-- 3. Expand preset emoji reactions allow-list (cheers, ring, crown)
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_conname TEXT;
BEGIN
  IF to_regclass('public.beer_reactions') IS NOT NULL THEN
    FOR v_conname IN
      SELECT c.conname
        FROM pg_constraint c
       WHERE c.conrelid = 'public.beer_reactions'::regclass
         AND c.contype = 'c'
         AND pg_get_constraintdef(c.oid) ILIKE '%emoji%'
    LOOP
      EXECUTE format('ALTER TABLE public.beer_reactions DROP CONSTRAINT IF EXISTS %I', v_conname);
    END LOOP;

    ALTER TABLE public.beer_reactions
      ADD CONSTRAINT beer_reactions_emoji_check
      CHECK (emoji IN ('prost', 'cheers', 'ring', 'crown', 'laugh', 'fire', 'clap'));
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 4. Gender-neutral default VIP title in set_event_vip()
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_event_vip(
  p_event_id UUID,
  p_caller_id UUID,
  p_vip_user_id UUID,
  p_vip_title TEXT DEFAULT 'VIP'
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
    vip_title = CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'VIP') END
  WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'vip_user_id', p_vip_user_id,
    'vip_title', CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'VIP') END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) TO authenticated;
