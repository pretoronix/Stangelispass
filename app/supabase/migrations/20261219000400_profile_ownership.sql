-- Migration: 20261219000400_profile_ownership.sql
--
-- Anonymous sign-ins + profile ownership (ADR: docs/architecture/adr-0001-anonymous-auth-profile-ownership.md)
--
-- Problem: the app has no login. Every RPC trusted a client-supplied
-- `p_user_id`, and every RLS policy was `USING (true)`, so anyone holding the
-- public anon key could act as any profile (delete it, mint credits, create
-- codes with an admin's UUID, ...).
--
-- Design decision:
--   * The app calls `supabase.auth.signInAnonymously()` on start. Every
--     installation thereby gets a stable auth identity (`auth.uid()`, role
--     `authenticated`), persisted in SecureStore. Still no login UI.
--   * Ownership is a single column: `public.users.owner_auth_id` = the auth
--     identity (device/installation) that created or claimed the profile.
--     One identity may own MANY profiles (shared group phone, admin "Add
--     Member" creates members owned by the admin's device). We deliberately
--     did NOT add a many-to-many `device_profiles` table: no current flow
--     needs one profile to be writable from several devices. QR peer logging
--     (another device logs a beer for a participant) is authorized by the
--     redeemed beer stamp instead of by ownership (see 20261219000600).
--   * Legacy profiles created before this migration have `owner_auth_id IS
--     NULL`. The first identity that selects one claims it via
--     `claim_profile()`. This keeps existing installs working after the update;
--     the window in which an unclaimed legacy profile could be claimed by
--     someone else is documented as a follow-up in the ADR.
--   * An "admin identity" is an identity that owns at least one profile with
--     `is_admin = true`. Admin-only actions check this.
--   * Privilege columns on `users` (is_admin, subscription_tier, lifetime
--     pass, credits, owner) can only be changed by SECURITY DEFINER RPCs /
--     service_role; a BEFORE trigger silently keeps the old values for client
--     roles. (Trigger instead of column privileges, because the client sends
--     whole objects and `select("*")` must keep working.)
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Ownership column
-- ---------------------------------------------------------------------------

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS owner_auth_id UUID;
ALTER TABLE public.users ALTER COLUMN owner_auth_id SET DEFAULT auth.uid();
CREATE INDEX IF NOT EXISTS idx_users_owner_auth_id ON public.users(owner_auth_id);

COMMENT ON COLUMN public.users.owner_auth_id IS
  'auth.users.id of the installation (anonymous sign-in) that owns this profile. NULL = legacy profile, claimable once via claim_profile().';

-- ---------------------------------------------------------------------------
-- 2. Ownership helpers (used by RLS policies and RPCs)
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER so policies on `users` can call them without recursing
-- through RLS. They only ever answer questions about the caller.

CREATE OR REPLACE FUNCTION public.owns_profile(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND p_user_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.users
        WHERE id = p_user_id
          AND owner_auth_id = auth.uid()
     );
$$;

CREATE OR REPLACE FUNCTION public.owns_admin_profile(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND p_user_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.users
        WHERE id = p_user_id
          AND owner_auth_id = auth.uid()
          AND is_admin
     );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_identity()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.users
        WHERE owner_auth_id = auth.uid()
          AND is_admin
     );
$$;

-- Raises 42501 unless the caller owns the profile. For use inside RPCs.
CREATE OR REPLACE FUNCTION public.assert_owns_profile(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT public.owns_profile(p_user_id) THEN
    RAISE EXCEPTION 'not authorized for this profile' USING ERRCODE = '42501';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.owns_profile(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.owns_admin_profile(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_admin_identity() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.assert_owns_profile(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owns_profile(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owns_admin_profile(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin_identity() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.assert_owns_profile(UUID) TO service_role;

-- ---------------------------------------------------------------------------
-- 3. Claim / release
-- ---------------------------------------------------------------------------

-- Claim a profile for the calling identity. Succeeds if the profile is
-- unowned (legacy) or already owned by the caller; raises 42501 otherwise.
CREATE OR REPLACE FUNCTION public.claim_profile(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_owner UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;

  UPDATE public.users
     SET owner_auth_id = v_uid
   WHERE id = p_user_id
     AND owner_auth_id IS NULL;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'claimed', true);
  END IF;

  SELECT owner_auth_id INTO v_owner FROM public.users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_user');
  END IF;
  IF v_owner = v_uid THEN
    RETURN jsonb_build_object('ok', true, 'claimed', false);
  END IF;

  RAISE EXCEPTION 'profile belongs to another device' USING ERRCODE = '42501';
END;
$$;

-- Hand a profile over: the owner (or an admin identity) clears the owner so
-- the next device that selects the profile can claim it.
CREATE OR REPLACE FUNCTION public.release_profile(p_user_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not authenticated' USING ERRCODE = '42501';
  END IF;
  IF NOT (public.owns_profile(p_user_id) OR public.is_admin_identity()) THEN
    RAISE EXCEPTION 'not authorized for this profile' USING ERRCODE = '42501';
  END IF;

  UPDATE public.users SET owner_auth_id = NULL WHERE id = p_user_id;
  RETURN jsonb_build_object('ok', FOUND);
END;
$$;

REVOKE ALL ON FUNCTION public.claim_profile(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_profile(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_profile(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.release_profile(UUID) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Privilege-column guard on users (replaces the 20261219000100 version)
-- ---------------------------------------------------------------------------
-- Must be SECURITY INVOKER: inside a SECURITY DEFINER function `current_user`
-- is the function owner, so the previous version never recognised client
-- roles and guarded nothing. RPCs (SECURITY DEFINER, owner = postgres) and
-- service_role pass through unchanged.

CREATE OR REPLACE FUNCTION public.guard_user_privilege_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_first_user BOOLEAN;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.owner_auth_id := auth.uid();
    -- First profile of an empty project becomes admin; afterwards only an
    -- admin identity may create admin profiles ("Add Member" admin toggle).
    SELECT NOT EXISTS (SELECT 1 FROM public.users) INTO v_first_user;
    NEW.is_admin := COALESCE(v_first_user, FALSE)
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

DROP TRIGGER IF EXISTS guard_user_privilege_columns_trg ON public.users;
CREATE TRIGGER guard_user_privilege_columns_trg
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_privilege_columns();
