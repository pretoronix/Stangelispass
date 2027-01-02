-- Migration: 20270102000200_join_running_rounds.sql
--
-- The invite code works until the round is over: one can join a round while it
-- is not ended and its time is not over. An extended round (extend_round) takes
-- new people again.
--
--   * Organizers can still add people, also afterwards.
--   * Nothing happens to an existing membership, so a member may use the code
--     again. Removed people stay out (policy event_memberships_insert).
--
-- Joining a round that is over fails with P0001 'round_over'. Older apps show
-- their general message "Failed to join the round" then.
--
-- Can go live before the app build. Idempotent: safe to re-run.

-- Also true for a round that does not exist.
CREATE OR REPLACE FUNCTION public.is_round_over(
  p_event_id UUID
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.events e
     WHERE e.id = p_event_id
       AND e.is_active
       AND (e.expires_at IS NULL OR e.expires_at > now())
  );
$$;

REVOKE ALL ON FUNCTION public.is_round_over(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_round_over(UUID) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_joining_rounds()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF public.is_round_over(NEW.event_id)
     AND NOT public.can_manage_event(NEW.event_id)
     -- One can always read the own membership.
     AND NOT EXISTS (
       SELECT 1 FROM public.event_memberships m
        WHERE m.event_id = NEW.event_id
          AND m.user_id = NEW.user_id
     )
  THEN
    RAISE EXCEPTION 'round_over' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_joining_rounds() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_joining_rounds_trg ON public.event_memberships;
CREATE TRIGGER guard_joining_rounds_trg
  BEFORE INSERT ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guard_joining_rounds();
