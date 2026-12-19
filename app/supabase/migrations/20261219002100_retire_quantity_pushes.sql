-- Migration: 20261219002100_retire_quantity_pushes.sql
--
-- App Store Guideline 1.4.3: the app must not encourage excessive drinking.
-- "You lead the round" and "you logged N beers" pushes reward quantity, so
-- the database triggers that enqueued them are retired. The client templates
-- and the settings toggles were removed in the same release.
--
-- Names verified against:
--   009 / 011_notification_prefs_and_milestones.sql:
--     enqueue_leader_change_trigger ON events  -> enqueue_leader_change()
--     enqueue_beer_milestone_trigger ON beers  -> enqueue_beer_milestone()
--   20260211235831_notification_triggers.sql:
--     on_leader_change ON events               -> notify_leader_change()
--     on_beer_milestone ON beers               -> check_milestone_notification()
--
-- Kept on purpose: on_beer_update_leader / update_event_leader(), which only
-- maintain events.current_leader (shown in the UI, no push).
--
-- Already queued but unsent leader/milestone rows are marked processed so the
-- notification worker never delivers them. Legacy rows without payload.type
-- were leader-change rows (old queue shape), hence the COALESCE default.
--
-- Idempotent: safe to re-run.

DROP TRIGGER IF EXISTS enqueue_leader_change_trigger ON public.events;
DROP TRIGGER IF EXISTS on_leader_change ON public.events;
DROP FUNCTION IF EXISTS public.enqueue_leader_change();
DROP FUNCTION IF EXISTS public.notify_leader_change();

DROP TRIGGER IF EXISTS enqueue_beer_milestone_trigger ON public.beers;
DROP TRIGGER IF EXISTS on_beer_milestone ON public.beers;
DROP FUNCTION IF EXISTS public.enqueue_beer_milestone();
DROP FUNCTION IF EXISTS public.check_milestone_notification();

UPDATE public.notifications
   SET processed = true,
       processed_at = now()
 WHERE processed = false
   AND COALESCE(payload->>'type', 'leader_change') IN ('leader_change', 'milestone');
