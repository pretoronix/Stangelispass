-- Migration: 20261220000200_vip_spotlight.sql
--
-- Groom / VIP Spotlight for events:
--   - `events.vip_user_id` & `events.vip_title` (e.g. "Groom", "VIP")
--   - `event_vip_quotes` quote wall for memorable lines from the night
-- Follows the profile-ownership RLS model (auth.uid() / assert_owns_profile).
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Columns on events
-- ---------------------------------------------------------------------------

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS vip_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS vip_title TEXT CHECK (vip_title IS NULL OR char_length(trim(vip_title)) <= 40);

-- ---------------------------------------------------------------------------
-- 2. event_vip_quotes
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.event_vip_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  author_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  quote TEXT NOT NULL CHECK (char_length(trim(quote)) BETWEEN 1 AND 240),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_vip_quotes_event_created
  ON public.event_vip_quotes (event_id, created_at DESC);

ALTER TABLE public.event_vip_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_vip_quotes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_vip_quotes TO authenticated;
GRANT ALL ON public.event_vip_quotes TO service_role;

DROP POLICY IF EXISTS "event_vip_quotes_select_authenticated" ON public.event_vip_quotes;
CREATE POLICY "event_vip_quotes_select_authenticated" ON public.event_vip_quotes
  FOR SELECT TO authenticated
  USING (true);

-- ---------------------------------------------------------------------------
-- 3. RPCs
-- ---------------------------------------------------------------------------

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

  UPDATE public.events
  SET
    vip_user_id = p_vip_user_id,
    vip_title = CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'Groom') END
  WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object(
    'event_id', p_event_id,
    'vip_user_id', p_vip_user_id,
    'vip_title', CASE WHEN p_vip_user_id IS NULL THEN NULL ELSE COALESCE(v_title, 'Groom') END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_event_vip(UUID, UUID, UUID, TEXT) TO authenticated;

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

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.event_vip_quotes (event_id, author_id, quote)
  VALUES (p_event_id, p_author_id, v_quote)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.add_event_vip_quote(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_event_vip_quote(UUID, UUID, TEXT) TO authenticated;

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

  IF v_row.author_id <> p_caller_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized to delete quote' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_vip_quotes WHERE id = p_quote_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_event_vip_quote(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_event_vip_quote(UUID, UUID) TO authenticated;
