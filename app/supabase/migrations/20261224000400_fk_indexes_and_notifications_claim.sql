-- Migration: 20261224000400_fk_indexes_and_notifications_claim.sql
--
-- Referential integrity, hot-path indexes, and safe notification queue claiming:
--   1. Clean orphaned notifications.event_id rows and add
--      notifications_event_id_fkey (ON DELETE CASCADE) if absent.
--   2. Clean NULL device_tokens.user_id rows and enforce NOT NULL.
--   3. Add missing FK and hot-path indexes, including a partial queue index
--      on notifications(created_at) WHERE processed = false.
--   4. Add notifications.claimed_at and the service_role-only
--      claim_pending_notifications(p_limit) RPC using FOR UPDATE SKIP LOCKED
--      (reclaiming stale claims older than 5 minutes).
--
-- Compatible with installed app versions.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. notifications.event_id foreign key
-- ---------------------------------------------------------------------------

DELETE FROM public.notifications n
 WHERE n.event_id IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM public.events e WHERE e.id = n.event_id
   );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid
       AND a.attnum = ANY (c.conkey)
     WHERE c.conrelid = 'public.notifications'::regclass
       AND c.contype = 'f'
       AND c.confrelid = 'public.events'::regclass
       AND a.attname = 'event_id'
  ) THEN
    ALTER TABLE public.notifications
      ADD CONSTRAINT notifications_event_id_fkey
      FOREIGN KEY (event_id) REFERENCES public.events(id) ON DELETE CASCADE;
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 2. device_tokens.user_id NOT NULL
-- ---------------------------------------------------------------------------

DELETE FROM public.device_tokens WHERE user_id IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'device_tokens'
       AND column_name = 'user_id'
       AND is_nullable = 'YES'
  ) THEN
    ALTER TABLE public.device_tokens
      ALTER COLUMN user_id SET NOT NULL;
  END IF;
END$$;

-- ---------------------------------------------------------------------------
-- 3. Missing FK and hot-path indexes
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_event_moments_user_id
  ON public.event_moments (user_id);

CREATE INDEX IF NOT EXISTS idx_events_created_by
  ON public.events (created_by);

CREATE INDEX IF NOT EXISTS idx_beers_added_by
  ON public.beers (added_by);

CREATE INDEX IF NOT EXISTS idx_beer_stamps_user_event_consumed
  ON public.beer_stamps (user_id, event_id, consumed_by, consumed_at DESC);

CREATE INDEX IF NOT EXISTS idx_content_reports_reporter_auth_created
  ON public.content_reports (reporter_auth_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked_user_id
  ON public.user_blocks (blocked_user_id);

CREATE INDEX IF NOT EXISTS idx_promo_codes_upper_code
  ON public.promo_codes (upper(code));

CREATE INDEX IF NOT EXISTS idx_toasts_wall_id
  ON public.toasts (wall_id);

CREATE INDEX IF NOT EXISTS idx_toasts_user_id
  ON public.toasts (user_id);

CREATE INDEX IF NOT EXISTS idx_notifications_unprocessed_created
  ON public.notifications (created_at)
  WHERE processed = false;

-- ---------------------------------------------------------------------------
-- 4. Notification queue claiming (SKIP LOCKED, service_role only)
-- ---------------------------------------------------------------------------

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.claim_pending_notifications(
  p_limit INT DEFAULT 50
) RETURNS SETOF public.notifications
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit INT := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 200);
BEGIN
  IF COALESCE(auth.role(), '') IN ('anon', 'authenticated') THEN
    RAISE EXCEPTION 'claim_pending_notifications is server-only' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH picked AS (
    SELECT n.id
      FROM public.notifications n
     WHERE COALESCE(n.processed, false) = false
       AND (n.claimed_at IS NULL OR n.claimed_at < now() - interval '5 minutes')
     ORDER BY n.created_at ASC NULLS LAST, n.id ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.notifications n
     SET claimed_at = now()
    FROM picked
   WHERE n.id = picked.id
  RETURNING n.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_pending_notifications(INT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_pending_notifications(INT) TO service_role;
