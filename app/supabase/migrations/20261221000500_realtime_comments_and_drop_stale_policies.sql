-- Migration: 20261221000500_realtime_comments_and_drop_stale_policies.sql
--
-- 1. Drop stale permissive legacy policies on `public.beers` and `public.users`
--    that were left behind before `20261219000600_rls_owner_policies.sql` and
--    bypass `beers_insert_own_or_stamp` / `beers_delete_own`.
-- 2. Add `comments`, `event_polls`, `event_poll_votes`, `event_moments`, and
--    `event_vip_quotes` to `supabase_realtime` so live subscriptions receive
--    updates (e.g. `useRealtimeComments`).
--
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. Drop stale legacy policies
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Allow public delete on beers" ON public.beers;
DROP POLICY IF EXISTS "Allow public insert on beers" ON public.beers;
DROP POLICY IF EXISTS "Allow public read on beers" ON public.beers;

DROP POLICY IF EXISTS "Allow public insert on users" ON public.users;
DROP POLICY IF EXISTS "Allow public read on users" ON public.users;

-- ---------------------------------------------------------------------------
-- 2. Ensure interactive feature tables are in supabase_realtime
-- ---------------------------------------------------------------------------

DO $$
DECLARE
  v_table TEXT;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RETURN;
  END IF;

  FOREACH v_table IN ARRAY ARRAY[
    'comments',
    'event_polls',
    'event_poll_votes',
    'event_moments',
    'event_vip_quotes'
  ] LOOP
    IF to_regclass('public.' || v_table) IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
           FROM pg_publication_rel pr
           JOIN pg_class c ON pr.prrelid = c.oid
           JOIN pg_publication p ON p.oid = pr.prpubid
          WHERE p.pubname = 'supabase_realtime'
            AND c.relname = v_table
       ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END$$;
