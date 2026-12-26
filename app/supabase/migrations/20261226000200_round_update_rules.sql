-- Migration: 20261226000200_round_update_rules.sql
--
-- A round and its memberships follow the same rules on every way of writing them.
--   1. events: what a function or trigger of the server maintains is written only
--      there: VIP (set_event_vip), meeting point (set_event_meeting_point), pass
--      and end (start_round), leader (refresh_event_leader). A new name has the
--      limits of start_round. Organizers still end a round and change its price
--      and presets directly; the table constraints check those.
--   2. event_memberships: "home safe" is said by the person itself, with
--      set_member_safe_home(). Joining, roles, removing and leaving are unchanged.
--
-- Both guards look at changed values only, so existing rows stay editable. They
-- apply to clients; functions of the server, foreign keys and service_role pass.
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. events
-- ---------------------------------------------------------------------------

-- As in 20261224000200, with more columns and the limits of the name.
CREATE OR REPLACE FUNCTION public.guard_events_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.start_request_id IS DISTINCT FROM OLD.start_request_id
       OR NEW.pass_type IS DISTINCT FROM OLD.pass_type
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR NEW.current_leader IS DISTINCT FROM OLD.current_leader
       OR NEW.vip_user_id IS DISTINCT FROM OLD.vip_user_id
       OR NEW.vip_title IS DISTINCT FROM OLD.vip_title
       OR NEW.meeting_point IS DISTINCT FROM OLD.meeting_point
       OR NEW.meeting_point_note IS DISTINCT FROM OLD.meeting_point_note
       OR NEW.meeting_point_updated_at IS DISTINCT FROM OLD.meeting_point_updated_at THEN
      RAISE EXCEPTION 'cannot modify immutable event columns' USING ERRCODE = '42501';
    END IF;
    IF NEW.name IS DISTINCT FROM OLD.name
       AND (btrim(NEW.name, E' \t\r\n') = '' OR char_length(NEW.name) > 120) THEN
      RAISE EXCEPTION 'event name must be 1 to 120 characters' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.guard_events_immutable_columns() FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. event_memberships
-- ---------------------------------------------------------------------------

-- As in 20261224000500, with the check-in. INSERT is new for the trigger.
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

REVOKE ALL ON FUNCTION public.guard_event_membership_changes() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_event_membership_changes_trg ON public.event_memberships;
CREATE TRIGGER guard_event_membership_changes_trg
  BEFORE INSERT OR UPDATE OR DELETE ON public.event_memberships
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_membership_changes();
