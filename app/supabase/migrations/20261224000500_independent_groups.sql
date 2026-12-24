-- Migration: 20261224000500_independent_groups.sql
--
-- Every round (event) is a group of its own (ADR 0013). Replaces the shared
-- reads of 20261219000600:
--   1. Helpers my_profile_ids(), my_event_ids(), my_visible_profile_ids().
--   2. SELECT policies: people read the rounds they started or joined and the
--      people in them. The operator (is_admin_identity()) reads everything,
--      anon gets empty lists.
--   3. users: clients select only the columns the app shows. The private values
--      of the own profile come from get_own_profile_private().
--   4. Writes stay inside the group as well: comments and toasts need a readable
--      target, organizers add only people they already share a round with.
--   5. start_round(): every profile may start a round with a pass, and it is the
--      only way to create one.
--   6. report_content(): the reported comment or profile must be readable.
--   7. Live updates: tables of a round get a key without the round's id.
--   8. Profile names are no longer unique across all groups; the unused api
--      schema is closed for clients.
--
-- Memberships for logged beers already exist: 20261221000200 added the trigger
-- on beers and the backfill. The backfill is not repeated here, because it would
-- bring back people who have left a round since then.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Helpers
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER, so that the policies do not run through each other. They
-- answer only for the caller. Used as `x IN (SELECT public.my_...())`, which
-- Postgres evaluates once per query and not once per row.

CREATE INDEX IF NOT EXISTS idx_event_memberships_user_active
  ON public.event_memberships (user_id, event_id)
  WHERE status = 'active';

CREATE OR REPLACE FUNCTION public.my_profile_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
ROWS 5
SET search_path = public, pg_temp
AS $$
  SELECT u.id FROM public.users u WHERE u.owner_auth_id = auth.uid();
$$;

-- Same rule as can_access_event(), without the operator.
CREATE OR REPLACE FUNCTION public.my_event_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
ROWS 20
SET search_path = public, pg_temp
AS $$
  SELECT e.id
    FROM public.users u
    JOIN public.events e ON e.created_by = u.id
   WHERE u.owner_auth_id = auth.uid()
  UNION
  SELECT m.event_id
    FROM public.users u
    JOIN public.event_memberships m ON m.user_id = u.id
   WHERE u.owner_auth_id = auth.uid()
     AND m.status = 'active';
$$;

-- Own profiles and the people in the own rounds. Leaving deletes the membership
-- but keeps the beers, so people with a beer in the round keep their name.
CREATE OR REPLACE FUNCTION public.my_visible_profile_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
ROWS 100
SET search_path = public, pg_temp
AS $$
  WITH mine AS MATERIALIZED (
    SELECT e.event_id FROM public.my_event_ids() AS e(event_id)
  )
  SELECT p.id FROM public.my_profile_ids() AS p(id)
  UNION
  SELECT m.user_id FROM mine JOIN public.event_memberships m ON m.event_id = mine.event_id
  UNION
  SELECT b.user_id FROM mine JOIN public.beers b ON b.event_id = mine.event_id;
$$;

-- For guard_user_privilege_columns(), which runs with the rights of the client.
CREATE OR REPLACE FUNCTION public.has_any_profile()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.users);
$$;

REVOKE ALL ON FUNCTION public.my_profile_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_event_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.my_visible_profile_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_any_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_profile_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_event_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.my_visible_profile_ids() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_any_profile() TO authenticated, service_role;

-- As in 20261219000400. Clients no longer see all profiles, so whether the
-- project is still empty is answered by has_any_profile().
CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.owner_auth_id := auth.uid();
    -- First profile of an empty project becomes admin; afterwards only an
    -- admin identity may create admin profiles ("Add Member" admin toggle).
    NEW.is_admin := NOT public.has_any_profile()
                    OR (COALESCE(NEW.is_admin, FALSE) AND public.is_admin_identity());
    NEW.subscription_tier := 'pilsner';
    NEW.lifetime_pass := FALSE;
    NEW.lifetime_pass_granted_at := NULL;
    NEW.lifetime_pass_code := NULL;
    NEW.free_event_credits := 1;
    NEW.paid_event_credits_day := 0;
    NEW.paid_event_credits_weekend := 0;
    RETURN NEW;
  END IF;

  -- UPDATE: protected columns keep their old values.
  NEW.id := OLD.id;
  NEW.owner_auth_id := OLD.owner_auth_id;
  NEW.is_admin := OLD.is_admin;
  NEW.subscription_tier := OLD.subscription_tier;
  NEW.lifetime_pass := OLD.lifetime_pass;
  NEW.lifetime_pass_granted_at := OLD.lifetime_pass_granted_at;
  NEW.lifetime_pass_code := OLD.lifetime_pass_code;
  NEW.free_event_credits := OLD.free_event_credits;
  NEW.paid_event_credits_day := OLD.paid_event_credits_day;
  NEW.paid_event_credits_weekend := OLD.paid_event_credits_weekend;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 2. SELECT policies
-- ---------------------------------------------------------------------------

-- Policies add up, so every older read policy has to go, whatever its name. The
-- table grants stay: anon has no policy and gets an empty list, not an error.
DO $$
DECLARE
  v_policy RECORD;
BEGIN
  FOR v_policy IN
    SELECT tablename, policyname
      FROM pg_policies
     WHERE schemaname = 'public'
       AND cmd IN ('SELECT', 'ALL')
       AND tablename IN (
         'users', 'events', 'event_memberships', 'beers', 'beer_stamps', 'comments',
         'achievements', 'wall_of_fame', 'toasts', 'event_game_stats',
         'event_leader_state', 'event_leader_snapshots'
       )
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', v_policy.policyname, v_policy.tablename);
  END LOOP;
END$$;

-- The owner column is compared directly: a profile that is just being inserted
-- must be readable for INSERT ... RETURNING, and the helper cannot see it yet.
CREATE POLICY "users_select_group" ON public.users
  FOR SELECT TO authenticated
  USING (
    owner_auth_id = (SELECT auth.uid())
    OR (SELECT public.is_admin_identity())
    OR id IN (SELECT public.my_visible_profile_ids())
  );

CREATE POLICY "events_select_group" ON public.events
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR id IN (SELECT public.my_event_ids())
  );

-- The own row also when it says "removed", and while joining.
CREATE POLICY "event_memberships_select_group" ON public.event_memberships
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
    OR user_id IN (SELECT public.my_profile_ids())
  );

CREATE POLICY "beers_select_group" ON public.beers
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
    OR user_id IN (SELECT public.my_profile_ids())
    OR added_by IN (SELECT public.my_profile_ids())
  );

-- Redeeming updates the stamp of another member, which needs to read it.
CREATE POLICY "beer_stamps_select_group" ON public.beer_stamps
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
    OR user_id IN (SELECT public.my_profile_ids())
  );

-- The policy of beers applies inside the subquery.
CREATE POLICY "comments_select_group" ON public.comments
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.beers b WHERE b.id = comments.beer_id));

CREATE POLICY "achievements_select_group" ON public.achievements
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR user_id IN (SELECT public.my_visible_profile_ids())
  );

CREATE POLICY "wall_of_fame_select_group" ON public.wall_of_fame
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
  );

-- The policy of wall_of_fame applies inside the subquery.
CREATE POLICY "toasts_select_group" ON public.toasts
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.wall_of_fame w WHERE w.id = toasts.wall_id));

CREATE POLICY "event_game_stats_select_group" ON public.event_game_stats
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
  );

CREATE POLICY "event_leader_state_select_group" ON public.event_leader_state
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
  );

CREATE POLICY "event_leader_snapshots_select_group" ON public.event_leader_snapshots
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin_identity())
    OR event_id IN (SELECT public.my_event_ids())
  );

-- ---------------------------------------------------------------------------
-- 3. users: selectable columns
-- ---------------------------------------------------------------------------
-- Keep in step with PUBLIC_USER_COLUMNS in src/services/userColumns.ts.

REVOKE SELECT ON public.users FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, name, is_admin, subscription_tier, lifetime_pass, free_event_credits,
  paid_event_credits_day, paid_event_credits_weekend, created_at
) ON public.users TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Writes stay inside the group
-- ---------------------------------------------------------------------------

-- Organizers add people, log beers and issue stamps for profiles they can see:
-- their own and those from a shared round. Everybody else joins with the QR code.
DROP POLICY IF EXISTS "event_memberships_insert" ON public.event_memberships;
CREATE POLICY "event_memberships_insert" ON public.event_memberships
  FOR INSERT TO authenticated
  WITH CHECK (
    (
      public.can_manage_event(event_id)
      AND (
        (SELECT public.is_admin_identity())
        OR user_id IN (SELECT public.my_visible_profile_ids())
      )
    )
    OR (
      public.owns_profile(user_id)
      AND role IN ('member', 'viewer')
      AND status <> 'removed'
      AND NOT public.is_removed_event_member(event_id, user_id)
    )
  );

DROP POLICY IF EXISTS "beers_insert_own_or_stamp" ON public.beers;
CREATE POLICY "beers_insert_own_or_stamp" ON public.beers
  FOR INSERT TO authenticated
  WITH CHECK (
    (added_by IS NULL OR public.owns_profile(added_by))
    AND (
      event_id IS NULL
      OR (
        NOT public.is_removed_event_member(event_id, user_id)
        AND (added_by IS NULL OR NOT public.is_removed_event_member(event_id, added_by))
      )
    )
    AND (
      public.owns_profile(user_id)
      OR public.can_log_beer_via_stamp(user_id, event_id, added_by)
      OR (
        added_by IS NOT NULL
        AND (
          public.owns_admin_profile(added_by)
          OR (
            event_id IS NOT NULL
            AND public.can_manage_event(event_id)
            AND user_id IN (SELECT public.my_visible_profile_ids())
          )
        )
      )
    )
  );

DROP POLICY IF EXISTS "beer_stamps_insert_own" ON public.beer_stamps;
CREATE POLICY "beer_stamps_insert_own" ON public.beer_stamps
  FOR INSERT TO authenticated
  WITH CHECK (
    (issued_by IS NULL OR public.owns_profile(issued_by))
    AND (
      public.owns_profile(user_id)
      OR (
        issued_by IS NOT NULL
        AND (
          public.owns_admin_profile(issued_by)
          OR (
            event_id IS NOT NULL
            AND public.can_manage_event(event_id)
            AND user_id IN (SELECT public.my_visible_profile_ids())
          )
        )
      )
    )
  );

-- In a round one takes part in, with a profile that was not removed from it.
DROP POLICY IF EXISTS "comments_insert_own" ON public.comments;
CREATE POLICY "comments_insert_own" ON public.comments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    AND EXISTS (
      SELECT 1 FROM public.beers b
       WHERE b.id = comments.beer_id
         AND (
           b.event_id IS NULL
           OR (
             public.can_access_event(b.event_id)
             AND NOT public.is_removed_event_member(b.event_id, comments.user_id)
           )
         )
    )
  );

DROP POLICY IF EXISTS "toasts_insert_own" ON public.toasts;
CREATE POLICY "toasts_insert_own" ON public.toasts
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    AND EXISTS (SELECT 1 FROM public.wall_of_fame w WHERE w.id = toasts.wall_id)
  );

-- As in 20261224000100, but no client changes whose membership a row is, or in
-- which round.
CREATE OR REPLACE FUNCTION public.guard_event_membership_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF public.owns_profile(OLD.user_id) THEN
      RETURN OLD;
    END IF;
    UPDATE public.event_memberships
       SET status = 'removed'
     WHERE id = OLD.id
       AND status <> 'removed';
    RETURN NULL;
  END IF;

  IF NEW.event_id IS DISTINCT FROM OLD.event_id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
    RAISE EXCEPTION 'cannot change membership event or user' USING ERRCODE = '42501';
  END IF;

  IF public.owns_profile(OLD.user_id) AND OLD.status <> 'removed' THEN
    IF NEW.status = 'removed' THEN
      DELETE FROM public.event_memberships WHERE id = OLD.id;
      RETURN NULL;
    END IF;
    -- Joining upserts role 'member' without an inviter; role changes made in
    -- the event settings always name the manager in invited_by.
    IF NEW.role = 'member' AND OLD.role <> 'member' AND NEW.invited_by IS NULL THEN
      NEW.role := OLD.role;
      NEW.invited_by := OLD.invited_by;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_event_membership_changes() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Starting a round
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "events_insert_own" ON public.events;
REVOKE INSERT ON public.events FROM PUBLIC, anon, authenticated;

-- As in 20261224000100, without the restriction to admins: every profile the
-- caller owns may start a round. The pass is the only condition.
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

-- ---------------------------------------------------------------------------
-- 6. report_content(): the target must be readable for the reporter
-- ---------------------------------------------------------------------------
-- As in 20261224000200, with the same rule for comments and profiles that
-- already applied to moments, polls and VIP quotes.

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
      FROM public.comments c
      JOIN public.beers b ON b.id = c.beer_id
     WHERE c.id = p_target_id
       AND (
         public.can_access_event(b.event_id)
         OR public.owns_profile(b.user_id)
         OR public.owns_profile(b.added_by)
         OR public.is_admin_identity()
       );
    v_found := FOUND;
  ELSIF p_target_type = 'profile' THEN
    SELECT u.id, u.name INTO v_target_user, v_target_text
      FROM public.users u
     WHERE u.id = p_target_id
       AND (
         public.is_admin_identity()
         OR u.id IN (SELECT public.my_visible_profile_ids())
       );
    v_found := FOUND;
  ELSIF p_target_type = 'moment' THEN
    SELECT m.user_id, COALESCE(NULLIF(btrim(m.caption), ''), '[photo moment]')
      INTO v_target_user, v_target_text
      FROM public.event_moments m
     WHERE m.id = p_target_id
       AND public.can_access_event(m.event_id);
    v_found := FOUND;
  ELSIF p_target_type = 'poll' THEN
    SELECT p.created_by, p.question INTO v_target_user, v_target_text
      FROM public.event_polls p
     WHERE p.id = p_target_id
       AND public.can_access_event(p.event_id);
    v_found := FOUND;
  ELSIF p_target_type = 'vip_quote' THEN
    SELECT q.author_id, q.quote INTO v_target_user, v_target_text
      FROM public.event_vip_quotes q
     WHERE q.id = p_target_id
       AND public.can_access_event(q.event_id);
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

REVOKE ALL ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_content(UUID, TEXT, UUID, TEXT, TEXT) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Live updates: keys without the id of the round
-- ---------------------------------------------------------------------------
-- Realtime cannot check policies for a deleted row and announces its key. The id
-- of a round is what lets people join, so these two tables get a neutral key
-- like all others. The former key stays unique (ON CONFLICT relies on it).

DO $$
DECLARE
  v_key TEXT;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = 'public.event_game_stats'::regclass AND attname = 'id' AND NOT attisdropped
  ) THEN
    SELECT conname INTO v_key FROM pg_constraint
     WHERE conrelid = 'public.event_game_stats'::regclass AND contype = 'p';
    EXECUTE format('ALTER TABLE public.event_game_stats DROP CONSTRAINT %I', v_key);
    ALTER TABLE public.event_game_stats
      ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid(),
      ALTER COLUMN event_id SET NOT NULL,
      ALTER COLUMN user_id SET NOT NULL,
      ADD CONSTRAINT event_game_stats_pkey PRIMARY KEY (id),
      ADD CONSTRAINT event_game_stats_event_user_key UNIQUE (event_id, user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_attribute
     WHERE attrelid = 'public.event_leader_state'::regclass AND attname = 'id' AND NOT attisdropped
  ) THEN
    SELECT conname INTO v_key FROM pg_constraint
     WHERE conrelid = 'public.event_leader_state'::regclass AND contype = 'p';
    EXECUTE format('ALTER TABLE public.event_leader_state DROP CONSTRAINT %I', v_key);
    ALTER TABLE public.event_leader_state
      ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid(),
      ALTER COLUMN event_id SET NOT NULL,
      ADD CONSTRAINT event_leader_state_pkey PRIMARY KEY (id),
      ADD CONSTRAINT event_leader_state_event_key UNIQUE (event_id);
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 8. Names and the api schema
-- ---------------------------------------------------------------------------

-- idx_users_name stays for lookups by name.
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_name_unique;

-- Views from 002-004. The app uses the public schema.
DO $$
BEGIN
  IF to_regnamespace('api') IS NOT NULL THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA api FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON ALL FUNCTIONS IN SCHEMA api FROM PUBLIC, anon, authenticated;
    REVOKE ALL ON SCHEMA api FROM PUBLIC, anon, authenticated;
  END IF;
END$$;
