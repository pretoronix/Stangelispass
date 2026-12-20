-- Migration: 20261220000300_event_moments.sql
--
-- Photo / Moment Strip per Event:
--   - `event_moments` metadata table (captions, storage path, author)
--   - `event-moments` Supabase Storage bucket (authenticated upload, read)
--   - Ownership-checked RPCs for creating/deleting moment metadata
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Storage bucket
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'event-moments',
  'event-moments',
  false,
  5242880, -- 5 MB max per moment photo
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "event_moments_storage_select" ON storage.objects;
CREATE POLICY "event_moments_storage_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'event-moments');

DROP POLICY IF EXISTS "event_moments_storage_insert" ON storage.objects;
CREATE POLICY "event_moments_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'event-moments');

DROP POLICY IF EXISTS "event_moments_storage_delete" ON storage.objects;
CREATE POLICY "event_moments_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'event-moments'
    AND (owner = auth.uid() OR public.is_admin_identity())
  );

-- ---------------------------------------------------------------------------
-- 2. event_moments table
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.event_moments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  caption TEXT CHECK (caption IS NULL OR char_length(trim(caption)) <= 120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_event_moments_event_created
  ON public.event_moments (event_id, created_at DESC);

ALTER TABLE public.event_moments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_moments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.event_moments TO authenticated;
GRANT ALL ON public.event_moments TO service_role;

DROP POLICY IF EXISTS "event_moments_select_authenticated" ON public.event_moments;
CREATE POLICY "event_moments_select_authenticated" ON public.event_moments
  FOR SELECT TO authenticated
  USING (true);

-- ---------------------------------------------------------------------------
-- 3. RPCs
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
  v_row public.event_moments;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_user_id);

  IF v_caption IS NOT NULL AND char_length(v_caption) > 120 THEN
    RAISE EXCEPTION 'Caption must be 120 characters or fewer' USING ERRCODE = '22023';
  END IF;

  IF p_storage_path IS NULL OR char_length(trim(p_storage_path)) = 0 THEN
    RAISE EXCEPTION 'Storage path is required' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.event_moments (event_id, user_id, storage_path, caption)
  VALUES (p_event_id, p_user_id, trim(p_storage_path), v_caption)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_event_moment(UUID, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_event_moment(UUID, UUID, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_event_moment(
  p_moment_id UUID,
  p_caller_id UUID
) RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.event_moments;
  v_is_admin BOOLEAN := false;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  PERFORM public.assert_owns_profile(p_caller_id);

  SELECT * INTO v_row FROM public.event_moments WHERE id = p_moment_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_is_admin := public.is_admin_identity() OR EXISTS (
    SELECT 1 FROM public.event_memberships em
    WHERE em.event_id = v_row.event_id
      AND em.user_id = p_caller_id
      AND em.role IN ('owner', 'admin')
  );

  IF v_row.user_id <> p_caller_id AND NOT v_is_admin THEN
    RAISE EXCEPTION 'Not authorized to delete moment' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_moments WHERE id = p_moment_id;
  RETURN v_row.storage_path;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_event_moment(UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_event_moment(UUID, UUID) TO authenticated;
