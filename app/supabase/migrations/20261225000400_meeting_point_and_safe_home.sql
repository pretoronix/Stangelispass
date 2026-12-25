-- Migration: 20261225000400_meeting_point_and_safe_home.sql
--
-- Phase 2 JGA group safety & coordination utilities:
--   1. Pinned meeting point on `public.events` (`meeting_point`,
--      `meeting_point_note`, `meeting_point_updated_at`) managed via
--      `public.set_event_meeting_point(...)` RPC (ADR 0001: server-side
--      authorization + UGC content filter).
--   2. 1-tap "I'm Home Safe" check-in timestamp on `public.event_memberships`
--      (`safe_home_at`) managed via `public.set_member_safe_home(...)` RPC so
--      members can only update their own check-in (ADR 0004: completely
--      independent of BAC estimation, zero driving-fitness signal).
--
-- Idempotent and additive: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Columns & constraints
-- ---------------------------------------------------------------------------

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS meeting_point TEXT,
  ADD COLUMN IF NOT EXISTS meeting_point_note TEXT,
  ADD COLUMN IF NOT EXISTS meeting_point_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.events'::regclass
       AND conname = 'events_meeting_point_length_check'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_meeting_point_length_check
      CHECK (meeting_point IS NULL OR char_length(btrim(meeting_point)) <= 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.events'::regclass
       AND conname = 'events_meeting_point_note_length_check'
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_meeting_point_note_length_check
      CHECK (meeting_point_note IS NULL OR char_length(btrim(meeting_point_note)) <= 120);
  END IF;
END$$;

ALTER TABLE public.event_memberships
  ADD COLUMN IF NOT EXISTS safe_home_at TIMESTAMPTZ;

-- ---------------------------------------------------------------------------
-- 2. set_event_meeting_point() RPC
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_event_meeting_point(
  p_event_id UUID,
  p_caller_id UUID,
  p_location TEXT,
  p_note TEXT DEFAULT NULL
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_location TEXT := NULLIF(btrim(COALESCE(p_location, ''), E' \t\r\n'), '');
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, ''), E' \t\r\n'), '');
  v_is_admin BOOLEAN := false;
  v_updated_at TIMESTAMPTZ;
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
    RAISE EXCEPTION 'Not authorized to update meeting point' USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_location IS NOT NULL AND char_length(v_location) > 120 THEN
    RAISE EXCEPTION 'Meeting point must be 120 characters or fewer' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND char_length(v_note) > 120 THEN
    RAISE EXCEPTION 'Meeting point note must be 120 characters or fewer' USING ERRCODE = '22023';
  END IF;
  IF v_location IS NOT NULL AND public.contains_objectionable_text(v_location) THEN
    RAISE EXCEPTION 'Meeting point contains language that is not allowed' USING ERRCODE = '22023';
  END IF;
  IF v_note IS NOT NULL AND public.contains_objectionable_text(v_note) THEN
    RAISE EXCEPTION 'Meeting point note contains language that is not allowed' USING ERRCODE = '22023';
  END IF;

  v_updated_at := CASE WHEN v_location IS NULL THEN NULL ELSE now() END;

  UPDATE public.events
     SET meeting_point = v_location,
         meeting_point_note = CASE WHEN v_location IS NULL THEN NULL ELSE v_note END,
         meeting_point_updated_at = v_updated_at
   WHERE id = p_event_id;

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'meeting_point', v_location,
    'meeting_point_note', CASE WHEN v_location IS NULL THEN NULL ELSE v_note END,
    'meeting_point_updated_at', v_updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_meeting_point(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_event_meeting_point(UUID, UUID, TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. set_member_safe_home() RPC
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_member_safe_home(
  p_event_id UUID,
  p_user_id UUID,
  p_is_safe_home BOOLEAN DEFAULT true
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_safe_home_at TIMESTAMPTZ := CASE WHEN COALESCE(p_is_safe_home, true) THEN now() ELSE NULL END;
  v_updated_count INTEGER := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_user_id);

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.event_memberships
     SET safe_home_at = v_safe_home_at
   WHERE event_id = p_event_id
     AND user_id = p_user_id
     AND status = 'active';
  GET DIAGNOSTICS v_updated_count = ROW_COUNT;

  IF v_updated_count = 0 THEN
    -- Allow event creator even if membership row was not backfilled yet.
    IF EXISTS (
      SELECT 1 FROM public.events
       WHERE id = p_event_id
         AND created_by = p_user_id
    ) THEN
      INSERT INTO public.event_memberships (event_id, user_id, role, status, safe_home_at)
      VALUES (p_event_id, p_user_id, 'owner', 'active', v_safe_home_at)
      ON CONFLICT (event_id, user_id)
      DO UPDATE SET safe_home_at = EXCLUDED.safe_home_at;
    ELSE
      RAISE EXCEPTION 'You must be an active member of this event to check in' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'user_id', p_user_id,
    'safe_home_at', v_safe_home_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_member_safe_home(UUID, UUID, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_safe_home(UUID, UUID, BOOLEAN) TO authenticated;
