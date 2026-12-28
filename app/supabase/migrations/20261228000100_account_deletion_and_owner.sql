-- Migration: 20261228000100_account_deletion_and_owner.sql
--
-- 1. Account deletion takes everything along that the privacy page names:
--    a. Photo files. The app removes them right after delete_user_account(), but
--       by then the login can no longer read the round, and storage only deletes
--       what the caller may also select. The files stayed, without an error.
--       A login may now always select the files it uploaded itself.
--    b. Polls and VIP quotes. Only their author was cleared.
-- 2. The owner of a round can no longer be removed or demoted by an admin of the
--    round, and nobody can make themselves an owner. The app never offered it.
--
-- Installed app versions need no update for this. Changes no existing rows.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1a. Photo files
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "event_moments_storage_select_own" ON storage.objects;
CREATE POLICY "event_moments_storage_select_own" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'event-moments' AND owner = auth.uid());

-- ---------------------------------------------------------------------------
-- 1b. Polls and quotes (body as in 20261219000500, plus the two deletes)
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

  -- The foreign keys would only clear the author (ON DELETE SET NULL).
  DELETE FROM public.event_polls WHERE created_by = p_user_id;
  DELETE FROM public.event_vip_quotes WHERE author_id = p_user_id;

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

-- ---------------------------------------------------------------------------
-- 2. Owner of a round (body as in 20261226000200, plus the two checks)
-- ---------------------------------------------------------------------------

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

  -- The app offers neither, but the policies let every admin of a round write here.
  IF TG_OP <> 'INSERT' AND OLD.role = 'owner'
     AND (TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NEW.status IS DISTINCT FROM OLD.status)
     AND NOT public.owns_profile(OLD.user_id)
     AND NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'the owner of a round cannot be removed or demoted' USING ERRCODE = '42501';
  END IF;
  IF TG_OP <> 'DELETE' AND NEW.role = 'owner'
     AND (TG_OP = 'INSERT' OR OLD.role <> 'owner')
     AND NOT public.is_admin_identity() THEN
    RAISE EXCEPTION 'only the one who starts a round owns it' USING ERRCODE = '42501';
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

  -- OLD is NULL for a new row.
  IF NEW.safe_home_at IS DISTINCT FROM OLD.safe_home_at THEN
    RAISE EXCEPTION 'a check-in is made with set_member_safe_home()' USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'INSERT' THEN
    RETURN NEW;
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
