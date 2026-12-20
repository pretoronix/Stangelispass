-- Migration: 20261219000600_rls_owner_policies.sql
--
-- Replaces the remaining `FOR ALL USING (true) WITH CHECK (true)` policies with
-- ownership-based write policies (owner = `users.owner_auth_id = auth.uid()`,
-- see 20261219000400_profile_ownership.sql and
-- docs/architecture/adr-0001-anonymous-auth-profile-ownership.md).
--
-- Kept on purpose (follow-up, not part of this change): READ access stays
-- shared (`USING (true)` for SELECT, anon + authenticated) because the app's
-- group view reads all profiles, beers and the newest active event. Per-group
-- scoping of reads needs a group/tenant model first.
--
-- Summary of write access for clients (role `authenticated`; `anon` gets
-- SELECT only on shared tables and nothing on private ones):
--   users                 INSERT own (owner forced by trigger), UPDATE own; no DELETE (RPC)
--   beers                 INSERT for own profile, or for a participant whose
--                         beer stamp the caller just redeemed (QR peer logging);
--                         DELETE own/added-by-me/admin identity
--   events                INSERT as own profile; UPDATE by event managers
--   achievements          INSERT own (or right after a stamp redemption)
--   wall_of_fame          INSERT by event managers
--   toasts                INSERT/DELETE own
--   beer_stamps           INSERT own; UPDATE only consumed_at/consumed_by (redeem)
--   event_memberships     own membership as member/viewer, or event managers
--   event_leader_snapshots INSERT by event managers
--   comments              INSERT own, UPDATE/DELETE own or admin identity
--   event_game_stats, event_leader_state   read-only (maintained by triggers)
--   notifications, device_tokens, promo_codes, lifetime_pass_codes   no access
--                         (RPCs / service_role only)
--
-- The beer triggers that maintain stats/leaders/notifications become
-- SECURITY DEFINER, otherwise they would now fail under the caller's RLS.
--
-- Idempotent: policies are dropped and recreated, grants are re-applied.

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------

-- Event managers: admin identity, owner of the event creator profile, or owner
-- of an active owner/admin membership in the event.
CREATE OR REPLACE FUNCTION public.can_manage_event(p_event_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL AND (
    public.is_admin_identity()
    OR EXISTS (
      SELECT 1 FROM public.events e
       WHERE e.id = p_event_id
         AND public.owns_profile(e.created_by)
    )
    OR EXISTS (
      SELECT 1 FROM public.event_memberships m
       WHERE m.event_id = p_event_id
         AND m.role IN ('owner', 'admin')
         AND m.status = 'active'
         AND public.owns_profile(m.user_id)
    )
  );
$$;

-- QR peer logging: the caller (as profile p_added_by) redeemed a beer stamp of
-- p_user_id for this event within the last 10 minutes and has not yet logged
-- the beer for it. One stamp = one beer.
CREATE OR REPLACE FUNCTION public.can_log_beer_via_stamp(
  p_user_id UUID,
  p_event_id UUID,
  p_added_by UUID
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.owns_profile(p_added_by)
     AND EXISTS (
       SELECT 1 FROM public.beer_stamps s
        WHERE s.user_id = p_user_id
          AND s.event_id = p_event_id
          AND s.consumed_by = p_added_by
          AND s.consumed_at > now() - interval '10 minutes'
          AND NOT EXISTS (
            SELECT 1 FROM public.beers b
             WHERE b.user_id = s.user_id
               AND b.event_id = s.event_id
               AND b.added_by = s.consumed_by
               AND b.created_at >= s.consumed_at
          )
     );
$$;

-- Client-side badge awarding after a peer-logged beer (addBeer awards badges
-- for the participant, not the scanner).
CREATE OR REPLACE FUNCTION public.has_recent_stamp_redemption(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.beer_stamps s
     WHERE s.user_id = p_user_id
       AND s.consumed_at > now() - interval '10 minutes'
       AND public.owns_profile(s.consumed_by)
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_event(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_log_beer_via_stamp(UUID, UUID, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_recent_stamp_redemption(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_manage_event(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_log_beer_via_stamp(UUID, UUID, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_recent_stamp_redemption(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Trigger functions that write on the caller's behalf -> SECURITY DEFINER
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_fn TEXT;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.update_event_game_stats()',
    'public.enqueue_beer_milestone()',
    'public.enqueue_leader_change()',
    'public.notify_leader_change()',
    'public.check_milestone_notification()',
    'public.update_event_leader()',
    'public.ensure_event_owner_membership()',
    'public.award_achievements()'
  ] LOOP
    IF to_regprocedure(v_fn) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SECURITY DEFINER', v_fn);
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', v_fn);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', v_fn);
    END IF;
  END LOOP;
END$$;

-- 20260211235831 re-created the DB->HTTP trigger that 016 had removed. On a
-- database without pg_net / app.* settings it made every leader change (i.e.
-- many beer inserts) fail. Keep it where it is configured, make it a no-op
-- (with a warning) where it is not.
CREATE OR REPLACE FUNCTION public.trigger_process_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ref TEXT := current_setting('app.supabase_project_ref', true);
  v_key TEXT := current_setting('app.supabase_service_role_key', true);
BEGIN
  IF COALESCE(v_ref, '') = '' OR COALESCE(v_key, '') = '' OR to_regnamespace('net') IS NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    PERFORM net.http_post(
      url := 'https://' || v_ref || '.supabase.co/functions/v1/processNotifications',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_key
      ),
      body := jsonb_build_object('id', NEW.id)
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'trigger_process_notifications: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trigger_process_notifications() FROM PUBLIC, anon, authenticated;

-- Stamp redemption time is taken from the server clock, not the client's.
CREATE OR REPLACE FUNCTION public.beer_stamps_server_consumed_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.consumed_by IS NULL THEN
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

DROP TRIGGER IF EXISTS beer_stamps_server_consumed_at_trg ON public.beer_stamps;
CREATE TRIGGER beer_stamps_server_consumed_at_trg
  BEFORE UPDATE ON public.beer_stamps
  FOR EACH ROW EXECUTE FUNCTION public.beer_stamps_server_consumed_at();

-- ---------------------------------------------------------------------------
-- 3. Table privileges
-- ---------------------------------------------------------------------------
-- Start from nothing for client roles, then grant exactly what the policies
-- below need. RLS still applies on top of every grant.

DO $$
DECLARE
  v_table TEXT;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'users', 'beers', 'events', 'achievements', 'wall_of_fame', 'toasts',
    'beer_stamps', 'event_memberships', 'event_game_stats', 'event_leader_state',
    'event_leader_snapshots', 'comments', 'notifications', 'device_tokens',
    'promo_codes', 'lifetime_pass_codes'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_table);
      EXECUTE format('REVOKE ALL ON public.%I FROM anon, authenticated', v_table);
      EXECUTE format('DROP POLICY IF EXISTS "Public Access" ON public.%I', v_table);
    END IF;
  END LOOP;

  -- Shared, readable by everyone (follow-up: per-group scoping).
  FOREACH v_table IN ARRAY ARRAY[
    'users', 'beers', 'events', 'achievements', 'wall_of_fame', 'toasts',
    'beer_stamps', 'event_memberships', 'event_game_stats', 'event_leader_state',
    'event_leader_snapshots', 'comments'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT ON public.%I TO anon, authenticated', v_table);
      EXECUTE format('DROP POLICY IF EXISTS "shared_read" ON public.%I', v_table);
      EXECUTE format(
        'CREATE POLICY "shared_read" ON public.%I FOR SELECT TO anon, authenticated USING (true)',
        v_table);
    END IF;
  END LOOP;
END$$;

GRANT INSERT, UPDATE ON public.users TO authenticated;
GRANT INSERT, DELETE ON public.beers TO authenticated;
GRANT INSERT, UPDATE ON public.events TO authenticated;
GRANT INSERT ON public.achievements TO authenticated;
GRANT INSERT ON public.wall_of_fame TO authenticated;
GRANT INSERT, DELETE ON public.toasts TO authenticated;
GRANT INSERT ON public.beer_stamps TO authenticated;
GRANT UPDATE (consumed_at, consumed_by) ON public.beer_stamps TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.event_memberships TO authenticated;
GRANT INSERT ON public.event_leader_snapshots TO authenticated;
GRANT INSERT, DELETE ON public.comments TO authenticated;
GRANT UPDATE (text) ON public.comments TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Write policies
-- ---------------------------------------------------------------------------

-- users -------------------------------------------------------------------
DROP POLICY IF EXISTS "users_insert_own" ON public.users;
CREATE POLICY "users_insert_own" ON public.users
  FOR INSERT TO authenticated
  WITH CHECK (owner_auth_id = auth.uid());

DROP POLICY IF EXISTS "users_update_own" ON public.users;
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE TO authenticated
  USING (owner_auth_id = auth.uid())
  WITH CHECK (owner_auth_id = auth.uid());

-- beers -------------------------------------------------------------------
DROP POLICY IF EXISTS "beers_insert_own_or_stamp" ON public.beers;
CREATE POLICY "beers_insert_own_or_stamp" ON public.beers
  FOR INSERT TO authenticated
  WITH CHECK (
    (added_by IS NULL OR public.owns_profile(added_by))
    AND (
      public.owns_profile(user_id)
      OR public.can_log_beer_via_stamp(user_id, event_id, added_by)
    )
  );

DROP POLICY IF EXISTS "beers_delete_own" ON public.beers;
CREATE POLICY "beers_delete_own" ON public.beers
  FOR DELETE TO authenticated
  USING (
    public.owns_profile(user_id)
    OR public.owns_profile(added_by)
    OR public.is_admin_identity()
  );

-- events ------------------------------------------------------------------
DROP POLICY IF EXISTS "events_insert_own" ON public.events;
CREATE POLICY "events_insert_own" ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (public.owns_profile(created_by));

DROP POLICY IF EXISTS "events_update_manager" ON public.events;
CREATE POLICY "events_update_manager" ON public.events
  FOR UPDATE TO authenticated
  USING (public.can_manage_event(id))
  WITH CHECK (public.can_manage_event(id));

-- achievements ------------------------------------------------------------
DROP POLICY IF EXISTS "achievements_insert_own" ON public.achievements;
CREATE POLICY "achievements_insert_own" ON public.achievements
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    OR public.has_recent_stamp_redemption(user_id)
  );

-- wall_of_fame / toasts ---------------------------------------------------
DROP POLICY IF EXISTS "wall_of_fame_insert_manager" ON public.wall_of_fame;
CREATE POLICY "wall_of_fame_insert_manager" ON public.wall_of_fame
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_event(event_id));

DROP POLICY IF EXISTS "toasts_insert_own" ON public.toasts;
CREATE POLICY "toasts_insert_own" ON public.toasts
  FOR INSERT TO authenticated
  WITH CHECK (public.owns_profile(user_id));

DROP POLICY IF EXISTS "toasts_delete_own" ON public.toasts;
CREATE POLICY "toasts_delete_own" ON public.toasts
  FOR DELETE TO authenticated
  USING (public.owns_profile(user_id));

-- beer_stamps -------------------------------------------------------------
DROP POLICY IF EXISTS "beer_stamps_insert_own" ON public.beer_stamps;
CREATE POLICY "beer_stamps_insert_own" ON public.beer_stamps
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    AND (issued_by IS NULL OR public.owns_profile(issued_by))
  );

-- Redeem (anyone with a profile, while unconsumed and not expired) and the
-- client's rollback of its own redemption.
DROP POLICY IF EXISTS "beer_stamps_redeem" ON public.beer_stamps;
CREATE POLICY "beer_stamps_redeem" ON public.beer_stamps
  FOR UPDATE TO authenticated
  USING (consumed_at IS NULL OR public.owns_profile(consumed_by))
  WITH CHECK (
    consumed_by IS NULL
    OR (public.owns_profile(consumed_by) AND expires_at > now())
  );

-- event_memberships -------------------------------------------------------
DROP POLICY IF EXISTS "event_memberships_insert" ON public.event_memberships;
CREATE POLICY "event_memberships_insert" ON public.event_memberships
  FOR INSERT TO authenticated
  WITH CHECK (
    (public.owns_profile(user_id) AND role IN ('member', 'viewer'))
    OR public.can_manage_event(event_id)
  );

DROP POLICY IF EXISTS "event_memberships_update" ON public.event_memberships;
CREATE POLICY "event_memberships_update" ON public.event_memberships
  FOR UPDATE TO authenticated
  USING (public.owns_profile(user_id) OR public.can_manage_event(event_id))
  WITH CHECK (
    (public.owns_profile(user_id) AND role IN ('member', 'viewer'))
    OR public.can_manage_event(event_id)
  );

DROP POLICY IF EXISTS "event_memberships_delete" ON public.event_memberships;
CREATE POLICY "event_memberships_delete" ON public.event_memberships
  FOR DELETE TO authenticated
  USING (public.owns_profile(user_id) OR public.can_manage_event(event_id));

-- event_leader_snapshots --------------------------------------------------
DROP POLICY IF EXISTS "event_leader_snapshots_insert_manager" ON public.event_leader_snapshots;
CREATE POLICY "event_leader_snapshots_insert_manager" ON public.event_leader_snapshots
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_event(event_id));

-- comments (the old policies compared user_id = auth.uid(), which never
-- matched a profile id; the INSERT policy was WITH CHECK (true)) -----------
DROP POLICY IF EXISTS "Anyone can view comments" ON public.comments;
DROP POLICY IF EXISTS "Users can create comments" ON public.comments;
DROP POLICY IF EXISTS "Users can update own comments" ON public.comments;
DROP POLICY IF EXISTS "Users can delete own comments or admins can delete any" ON public.comments;

DROP POLICY IF EXISTS "comments_insert_own" ON public.comments;
CREATE POLICY "comments_insert_own" ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (public.owns_profile(user_id));

DROP POLICY IF EXISTS "comments_update_own_or_admin" ON public.comments;
CREATE POLICY "comments_update_own_or_admin" ON public.comments
  FOR UPDATE TO authenticated
  USING (public.owns_profile(user_id) OR public.is_admin_identity())
  WITH CHECK (public.owns_profile(user_id) OR public.is_admin_identity());

DROP POLICY IF EXISTS "comments_delete_own_or_admin" ON public.comments;
CREATE POLICY "comments_delete_own_or_admin" ON public.comments
  FOR DELETE TO authenticated
  USING (public.owns_profile(user_id) OR public.is_admin_identity());

-- notifications: locked like device_tokens (RLS on, no policies, no grants).
-- Clients enqueue through enqueue_event_notifications(); the edge functions use
-- service_role and are unaffected.

-- ---------------------------------------------------------------------------
-- 5. api.* views: no client writes (INSTEAD OF triggers are SECURITY DEFINER
--    and would bypass RLS and the users guard)
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF to_regnamespace('api') IS NOT NULL THEN
    EXECUTE 'REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA api FROM anon, authenticated';
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 6. RPCs replacing direct client writes on locked tables
-- ---------------------------------------------------------------------------

-- Admin "Reset Event Data": deletes all event data in one transaction.
CREATE OR REPLACE FUNCTION public.admin_reset_event_data()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_table TEXT;
  v_deleted JSONB := '{}'::jsonb;
  v_count INTEGER;
BEGIN
  IF NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only admins can reset event data' USING ERRCODE = '42501';
  END IF;

  FOREACH v_table IN ARRAY ARRAY[
    'comments', 'beers', 'beer_stamps', 'achievements', 'notifications', 'toasts',
    'wall_of_fame', 'event_leader_snapshots', 'event_game_stats',
    'event_leader_state', 'event_memberships', 'events'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL THEN
      IF v_table IN ('event_game_stats', 'event_leader_state') THEN
        EXECUTE format('DELETE FROM public.%I WHERE event_id IS NOT NULL', v_table);
      ELSE
        EXECUTE format('DELETE FROM public.%I WHERE id IS NOT NULL', v_table);
      END IF;
      GET DIAGNOSTICS v_count = ROW_COUNT;
      v_deleted := v_deleted || jsonb_build_object(v_table, v_count);
    END IF;
  END LOOP;

  RETURN jsonb_build_object('ok', true, 'deleted', v_deleted);
END;
$$;

-- Admin broadcast / "new round" push notifications. The sender must be a
-- profile the caller owns; broadcasts need an owner/admin membership in the
-- event (or an admin identity), new-round notices need an event manager.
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
  v_count INTEGER;
BEGIN
  PERFORM public.assert_owns_profile(p_sender_id);

  IF p_type NOT IN ('admin_broadcast', 'new_round') THEN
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

  INSERT INTO public.notifications (event_id, target_user, payload)
  SELECT p_event_id,
         u.id,
         p_payload || jsonb_build_object('type', p_type, 'sender_id', p_sender_id)
    FROM public.users u
   WHERE u.id = ANY(COALESCE(p_target_user_ids, ARRAY[]::UUID[]))
     AND u.id <> p_sender_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_event_data() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.enqueue_event_notifications(UUID, UUID, TEXT, UUID[], JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_reset_event_data() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.enqueue_event_notifications(UUID, UUID, TEXT, UUID[], JSONB) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Older helper RPC: read-only, but not needed by anon either
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regprocedure('public.get_event_member_ids(uuid)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.get_event_member_ids(UUID) FROM PUBLIC, anon;
    GRANT EXECUTE ON FUNCTION public.get_event_member_ids(UUID) TO authenticated, service_role;
  END IF;
END$$;
