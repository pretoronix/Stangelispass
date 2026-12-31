-- Migration: 20261231000100_enable_notification_trigger.sql
--
-- Attach a statement-level AFTER INSERT trigger on public.notifications so
-- admin broadcasts, new round alerts, and poll pushes are dispatched
-- immediately instead of waiting up to a minute for pg_cron.
--
-- Unlike the legacy row-level trigger (dropped in 016_disable_notification_trigger.sql),
-- FOR EACH STATEMENT fires once per INSERT batch (even when enqueue_event_notifications
-- queues many recipients at once), only runs when at least one row was inserted,
-- and invoke_process_notifications() stays a silent no-op when Vault secrets are
-- not configured.
--
-- Idempotent: safe to re-run.

CREATE OR REPLACE FUNCTION public.trigger_process_notifications_batch()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  BEGIN
    IF EXISTS (SELECT 1 FROM inserted LIMIT 1) THEN
      PERFORM public.invoke_process_notifications('{"limit": 100}'::jsonb);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'trigger_process_notifications_batch: %', SQLERRM;
  END;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.trigger_process_notifications_batch() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_notification_insert ON public.notifications;
CREATE TRIGGER on_notification_insert
  AFTER INSERT ON public.notifications
  REFERENCING NEW TABLE AS inserted
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.trigger_process_notifications_batch();
