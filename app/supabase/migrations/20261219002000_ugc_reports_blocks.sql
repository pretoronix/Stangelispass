-- Migration: 20261219002000_ugc_reports_blocks.sql
--
-- App Store Guideline 1.2 (user-generated content): comments need a way to
-- report objectionable content, a way to block abusive members, and a
-- moderator who can act on reports.
--
-- Ownership model: see docs/architecture/adr-0001-anonymous-auth-profile-ownership.md
-- (profiles are owned by the anonymous auth identity in users.owner_auth_id;
-- an "admin identity" owns at least one is_admin profile).
--
--   content_reports  one row per (reporter identity, target) while open.
--                    Written only through report_content(); reporters can read
--                    their own rows, the admin identity reads and resolves all
--                    of them through admin_* RPCs.
--   user_blocks      per auth identity (not per profile), so a block survives
--                    switching profiles on the device and a reinstall that
--                    restores the same session. Plain table + RLS scoped to
--                    auth.uid(); filtering happens on the client.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. content_reports
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.content_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reporter_auth_id UUID NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('comment', 'profile')),
  target_id UUID NOT NULL,
  -- Author of the reported comment / the reported profile. CASCADE: once the
  -- member deletes their account there is nothing left to moderate, and no
  -- snapshot of their content should outlive the deletion.
  target_user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  -- Snapshot of the comment text (or profile name) at report time, so the
  -- moderator sees what was reported even if it was edited afterwards.
  target_text TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'other')),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at TIMESTAMPTZ,
  resolved_by UUID
);

CREATE UNIQUE INDEX IF NOT EXISTS content_reports_one_open_per_reporter
  ON public.content_reports (reporter_auth_id, target_type, target_id)
  WHERE status = 'open';
CREATE INDEX IF NOT EXISTS idx_content_reports_status_created
  ON public.content_reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_content_reports_target
  ON public.content_reports (target_type, target_id);

COMMENT ON TABLE public.content_reports IS
  'Reports of objectionable comments/profiles (Guideline 1.2). Write via report_content(); moderate via admin_list_content_reports() / resolve_content_report().';

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.content_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.content_reports TO authenticated;
GRANT ALL ON public.content_reports TO service_role;

DROP POLICY IF EXISTS "content_reports_read_own_or_admin" ON public.content_reports;
CREATE POLICY "content_reports_read_own_or_admin" ON public.content_reports
  FOR SELECT TO authenticated
  USING (reporter_auth_id = auth.uid() OR public.is_admin_identity());

-- ---------------------------------------------------------------------------
-- 2. user_blocks
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.user_blocks (
  owner_auth_id UUID NOT NULL DEFAULT auth.uid(),
  blocked_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_auth_id, blocked_user_id)
);

COMMENT ON TABLE public.user_blocks IS
  'Members blocked by an installation (auth identity). Their comments are hidden on that device.';

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_blocks FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;

DROP POLICY IF EXISTS "user_blocks_select_own" ON public.user_blocks;
CREATE POLICY "user_blocks_select_own" ON public.user_blocks
  FOR SELECT TO authenticated
  USING (owner_auth_id = auth.uid());

DROP POLICY IF EXISTS "user_blocks_insert_own" ON public.user_blocks;
CREATE POLICY "user_blocks_insert_own" ON public.user_blocks
  FOR INSERT TO authenticated
  WITH CHECK (owner_auth_id = auth.uid());

DROP POLICY IF EXISTS "user_blocks_delete_own" ON public.user_blocks;
CREATE POLICY "user_blocks_delete_own" ON public.user_blocks
  FOR DELETE TO authenticated
  USING (owner_auth_id = auth.uid());

-- ---------------------------------------------------------------------------
-- 3. RPCs
-- ---------------------------------------------------------------------------

-- Report a comment or profile as one of the caller's own profiles.
-- Idempotent per (identity, target) while the report is open.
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
  v_note TEXT := NULLIF(btrim(COALESCE(p_note, '')), '');
  v_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.owns_profile(p_reporter_id) THEN
    RAISE EXCEPTION 'not authorized for this profile' USING ERRCODE = '42501';
  END IF;
  IF p_target_type IS NULL OR p_target_type NOT IN ('comment', 'profile') THEN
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
  ELSE
    SELECT u.id, u.name INTO v_target_user, v_target_text
      FROM public.users u WHERE u.id = p_target_id;
  END IF;
  IF v_target_user IS NULL THEN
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

-- Targets the calling identity has reported (any status), so the client can
-- hide them for the reporter right away. Never returns other people's reports,
-- also not for the admin identity.
CREATE OR REPLACE FUNCTION public.list_my_reported_content()
RETURNS TABLE (target_type TEXT, target_id UUID)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT DISTINCT r.target_type, r.target_id
    FROM public.content_reports r
   WHERE auth.uid() IS NOT NULL
     AND r.reporter_auth_id = auth.uid();
$$;

-- Moderation queue for the admin identity.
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
         CASE WHEN r.target_type = 'comment'
              THEN EXISTS (SELECT 1 FROM public.comments c WHERE c.id = r.target_id)
              ELSE EXISTS (SELECT 1 FROM public.users u WHERE u.id = r.target_id)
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

-- Delete any comment as the admin identity. Open reports on it are closed as
-- actioned.
CREATE OR REPLACE FUNCTION public.admin_delete_comment(p_comment_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted BOOLEAN;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can delete other members'' comments' USING ERRCODE = '42501';
  END IF;

  DELETE FROM public.comments WHERE id = p_comment_id;
  v_deleted := FOUND;

  UPDATE public.content_reports
     SET status = 'actioned', resolved_at = now(), resolved_by = auth.uid()
   WHERE target_type = 'comment'
     AND target_id = p_comment_id
     AND status = 'open';

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted);
END;
$$;

-- Resolve a report: 'dismiss' closes it (and other open reports on the same
-- target) as dismissed; 'delete_content' deletes the reported comment.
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
    IF v_report.target_type <> 'comment' THEN
      RAISE EXCEPTION 'only comments can be deleted from a report' USING ERRCODE = '22023';
    END IF;
    PERFORM public.admin_delete_comment(v_report.target_id);
    RETURN jsonb_build_object('ok', true, 'status', 'actioned');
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
REVOKE ALL ON FUNCTION public.list_my_reported_content() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_list_content_reports(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_delete_comment(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_content_report(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_my_reported_content() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_list_content_reports(TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_delete_comment(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_content_report(UUID, TEXT) TO authenticated, service_role;
