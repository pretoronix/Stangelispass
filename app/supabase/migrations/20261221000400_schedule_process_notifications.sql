-- Schedule the processNotifications edge function with pg_cron + pg_net.
--
-- Hosted Supabase does not allow `ALTER DATABASE ... SET app.*`, so the
-- service-role key is read from Supabase Vault instead. Create the secrets once
-- (SQL editor or psql), they are NOT stored in this migration:
--
--   select vault.create_secret('<SERVICE_ROLE_KEY>', 'process_notifications_service_key');
--   select vault.create_secret('rsduijvlwlyspilrjalm', 'process_notifications_project_ref');
--
-- Until both exist the cron job and the trigger are silent no-ops.

CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Resolve config: Vault first, legacy app.* GUCs as fallback.
CREATE OR REPLACE FUNCTION public.process_notifications_config(OUT project_ref TEXT, OUT service_key TEXT)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NOT NULL THEN
    SELECT decrypted_secret INTO project_ref
      FROM vault.decrypted_secrets WHERE name = 'process_notifications_project_ref' LIMIT 1;
    SELECT decrypted_secret INTO service_key
      FROM vault.decrypted_secrets WHERE name = 'process_notifications_service_key' LIMIT 1;
  END IF;
  project_ref := COALESCE(NULLIF(project_ref, ''), NULLIF(current_setting('app.supabase_project_ref', true), ''));
  service_key := COALESCE(NULLIF(service_key, ''), NULLIF(current_setting('app.supabase_service_role_key', true), ''));
END;
$$;
REVOKE ALL ON FUNCTION public.process_notifications_config() FROM PUBLIC, anon, authenticated;

-- Fire one processNotifications call. Returns the pg_net request id, or NULL
-- when not configured.
CREATE OR REPLACE FUNCTION public.invoke_process_notifications(p_body JSONB DEFAULT '{}'::jsonb)
RETURNS BIGINT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ref TEXT;
  v_key TEXT;
  v_id BIGINT;
BEGIN
  SELECT project_ref, service_key INTO v_ref, v_key FROM public.process_notifications_config();
  IF v_ref IS NULL OR v_key IS NULL OR to_regnamespace('net') IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://' || v_ref || '.supabase.co/functions/v1/processNotifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_key
    ),
    body := COALESCE(p_body, '{}'::jsonb),
    timeout_milliseconds := 10000
  ) INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.invoke_process_notifications(JSONB) FROM PUBLIC, anon, authenticated;

-- Row trigger: kick the processor immediately on new notifications.
CREATE OR REPLACE FUNCTION public.trigger_process_notifications()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  BEGIN
    PERFORM public.invoke_process_notifications(jsonb_build_object('id', NEW.id));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'trigger_process_notifications: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.trigger_process_notifications() FROM PUBLIC, anon, authenticated;

-- Safety net: drain the queue every minute (catches anything the trigger missed).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'process-notifications') THEN
    PERFORM cron.unschedule('process-notifications');
  END IF;
  PERFORM cron.schedule(
    'process-notifications',
    '* * * * *',
    $cron$SELECT public.invoke_process_notifications('{"limit": 50}'::jsonb);$cron$
  );
END$$;
