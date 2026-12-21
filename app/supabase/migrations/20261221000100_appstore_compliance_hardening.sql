-- Migration: 20261221000100_appstore_compliance_hardening.sql
--
-- Apple App Store compliance hardening (Guidelines 1.2 & 5.1.1):
--   1. Expand UGC reporting & admin moderation to cover moments, polls, and
--      VIP quotes in addition to comments and profiles.
--   2. Add `public.can_access_event(UUID)` and tighten SELECT RLS policies on
--      `event_moments`, `event_polls`, `event_poll_votes`, `event_vip_quotes`.
--   3. Tighten `storage.objects` policies for the `event-moments` bucket using
--      a UUID-prefix regex guard and `can_access_event(...)`.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Expand content_reports.target_type CHECK constraint
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_constraint TEXT;
BEGIN
  FOR v_constraint IN
    SELECT c.conname
      FROM pg_constraint c
     WHERE c.conrelid = 'public.content_reports'::regclass
       AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) LIKE '%target_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.content_reports DROP CONSTRAINT %I', v_constraint);
  END LOOP;
END$$;

ALTER TABLE public.content_reports
  ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('comment', 'profile', 'moment', 'poll', 'vip_quote'));

COMMENT ON TABLE public.content_reports IS
  'Reports of objectionable UGC (comments, profiles, moments, polls, VIP quotes) per App Store Guideline 1.2.';

-- ---------------------------------------------------------------------------
-- 2. Event access helper & tightened RLS for UGC tables / storage
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_access_event(p_event_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND p_event_id IS NOT NULL AND (
    public.is_admin_identity()
    OR EXISTS (
      SELECT 1 FROM public.events e
       WHERE e.id = p_event_id
         AND public.owns_profile(e.created_by)
    )
    OR EXISTS (
      SELECT 1 FROM public.event_memberships m
       WHERE m.event_id = p_event_id
         AND m.status = 'active'
         AND public.owns_profile(m.user_id)
    )
  );
$$;

REVOKE ALL ON FUNCTION public.can_access_event(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_event(UUID) TO authenticated, service_role;

-- event_moments
DROP POLICY IF EXISTS "event_moments_select_authenticated" ON public.event_moments;
CREATE POLICY "event_moments_select_authenticated" ON public.event_moments
  FOR SELECT TO authenticated
  USING (public.can_access_event(event_id));

-- event_polls
DROP POLICY IF EXISTS "event_polls_select_authenticated" ON public.event_polls;
CREATE POLICY "event_polls_select_authenticated" ON public.event_polls
  FOR SELECT TO authenticated
  USING (public.can_access_event(event_id));

-- event_poll_votes
DROP POLICY IF EXISTS "event_poll_votes_select_authenticated" ON public.event_poll_votes;
CREATE POLICY "event_poll_votes_select_authenticated" ON public.event_poll_votes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.event_polls p
       WHERE p.id = poll_id
         AND public.can_access_event(p.event_id)
    )
  );

-- event_vip_quotes
DROP POLICY IF EXISTS "event_vip_quotes_select_authenticated" ON public.event_vip_quotes;
CREATE POLICY "event_vip_quotes_select_authenticated" ON public.event_vip_quotes
  FOR SELECT TO authenticated
  USING (public.can_access_event(event_id));

-- storage.objects policies for 'event-moments'
-- Use CASE so the ::uuid cast only executes after the UUID regex matches
-- (PostgreSQL does not guarantee short-circuit order for AND clauses).
DROP POLICY IF EXISTS "event_moments_storage_select" ON storage.objects;
CREATE POLICY "event_moments_storage_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'event-moments'
    AND CASE
      WHEN name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
      THEN public.can_access_event(split_part(name, '/', 1)::uuid)
      ELSE false
    END
  );

DROP POLICY IF EXISTS "event_moments_storage_insert" ON storage.objects;
CREATE POLICY "event_moments_storage_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'event-moments'
    AND CASE
      WHEN name ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/'
      THEN public.can_access_event(split_part(name, '/', 1)::uuid)
      ELSE false
    END
  );

DROP POLICY IF EXISTS "event_moments_storage_delete" ON storage.objects;
CREATE POLICY "event_moments_storage_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'event-moments'
    AND (owner = auth.uid() OR public.is_admin_identity())
  );

-- ---------------------------------------------------------------------------
-- 3. Updated report & admin moderation RPCs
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
      FROM public.event_moments m WHERE m.id = p_target_id;
    v_found := FOUND;
  ELSIF p_target_type = 'poll' THEN
    SELECT p.created_by, p.question INTO v_target_user, v_target_text
      FROM public.event_polls p WHERE p.id = p_target_id;
    v_found := FOUND;
  ELSIF p_target_type = 'vip_quote' THEN
    SELECT q.author_id, q.quote INTO v_target_user, v_target_text
      FROM public.event_vip_quotes q WHERE q.id = p_target_id;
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

CREATE OR REPLACE FUNCTION public.admin_list_content_reports(
  p_status TEXT DEFAULT 'open'
) RETURNS TABLE (
  id UUID,
  created_at TIMESTAMPTZ,
  target_type TEXT,
  target_id UUID,
  target_user_id UUID,
  target_user_name TEXT,
  target_text TEXT,
  target_exists BOOLEAN,
  reason TEXT,
  note TEXT,
  status TEXT,
  reporter_name TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can list reports' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT r.id, r.created_at, r.target_type, r.target_id, r.target_user_id,
         tu.name::text, r.target_text,
         CASE r.target_type
           WHEN 'comment' THEN EXISTS (SELECT 1 FROM public.comments c WHERE c.id = r.target_id)
           WHEN 'profile' THEN EXISTS (SELECT 1 FROM public.users u WHERE u.id = r.target_id)
           WHEN 'moment' THEN EXISTS (SELECT 1 FROM public.event_moments m WHERE m.id = r.target_id)
           WHEN 'poll' THEN EXISTS (SELECT 1 FROM public.event_polls p WHERE p.id = r.target_id)
           WHEN 'vip_quote' THEN EXISTS (SELECT 1 FROM public.event_vip_quotes q WHERE q.id = r.target_id)
           ELSE false
         END,
         r.reason, r.note, r.status, ru.name::text
    FROM public.content_reports r
    LEFT JOIN public.users tu ON tu.id = r.target_user_id
    LEFT JOIN public.users ru ON ru.id = r.reporter_id
   WHERE p_status IS NULL OR r.status = p_status
   ORDER BY r.created_at DESC
   LIMIT 200;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_moment(p_moment_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_storage_path TEXT;
  v_deleted BOOLEAN;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can delete other members'' moments' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_moments
   WHERE id = p_moment_id
   RETURNING storage_path INTO v_storage_path;
  v_deleted := FOUND;

  UPDATE public.content_reports
     SET status = 'actioned', resolved_at = now(), resolved_by = auth.uid()
   WHERE target_type = 'moment'
     AND target_id = p_moment_id
     AND status = 'open';

  RETURN jsonb_build_object(
    'ok', true,
    'deleted', v_deleted,
    'storage_path', v_storage_path
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_poll(p_poll_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted BOOLEAN;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can delete other members'' polls' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_polls WHERE id = p_poll_id;
  v_deleted := FOUND;

  UPDATE public.content_reports
     SET status = 'actioned', resolved_at = now(), resolved_by = auth.uid()
   WHERE target_type = 'poll'
     AND target_id = p_poll_id
     AND status = 'open';

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_vip_quote(p_quote_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted BOOLEAN;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can delete other members'' quotes' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.event_vip_quotes WHERE id = p_quote_id;
  v_deleted := FOUND;

  UPDATE public.content_reports
     SET status = 'actioned', resolved_at = now(), resolved_by = auth.uid()
   WHERE target_type = 'vip_quote'
     AND target_id = p_quote_id
     AND status = 'open';

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted);
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_content_report(
  p_report_id UUID,
  p_action TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_report public.content_reports%ROWTYPE;
  v_res JSONB;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can resolve reports' USING ERRCODE = '42501';
  END IF;
  IF p_action IS NULL OR p_action NOT IN ('dismiss', 'delete_content') THEN
    RAISE EXCEPTION 'invalid action' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_report FROM public.content_reports WHERE id = p_report_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF p_action = 'delete_content' THEN
    IF v_report.target_type = 'comment' THEN
      PERFORM public.admin_delete_comment(v_report.target_id);
      RETURN jsonb_build_object('ok', true, 'status', 'actioned');
    ELSIF v_report.target_type = 'moment' THEN
      v_res := public.admin_delete_moment(v_report.target_id);
      RETURN jsonb_build_object(
        'ok', true,
        'status', 'actioned',
        'storage_path', v_res -> 'storage_path'
      );
    ELSIF v_report.target_type = 'poll' THEN
      PERFORM public.admin_delete_poll(v_report.target_id);
      RETURN jsonb_build_object('ok', true, 'status', 'actioned');
    ELSIF v_report.target_type = 'vip_quote' THEN
      PERFORM public.admin_delete_vip_quote(v_report.target_id);
      RETURN jsonb_build_object('ok', true, 'status', 'actioned');
    ELSE
      RAISE EXCEPTION 'this target type cannot be deleted from a report' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.content_reports
     SET status = 'dismissed', resolved_at = now(), resolved_by = auth.uid()
   WHERE target_type = v_report.target_type
     AND target_id = v_report.target_id
     AND status = 'open';

  RETURN jsonb_build_object('ok', true, 'status', 'dismissed');
END;
$$;

REVOKE ALL ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_content_reports(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_moment(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_poll(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_vip_quote(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_content_report(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_content_reports(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_moment(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_poll(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_vip_quote(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_content_report(UUID, TEXT) TO authenticated, service_role;
