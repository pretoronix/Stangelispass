-- Migration: 20261225000100_beer_reactions.sql
--
-- Preset 1-tap emoji reactions on beer log entries (`prost`, `laugh`, `fire`, `clap`).
-- - Fixed emoji allow-list (zero UGC moderation risk; Guideline 1.2).
-- - No points, streaks, or pace bonuses (ADR 0005, ADR 0010).
-- - `event_id` is always derived from `public.beers` via BEFORE INSERT trigger
--   so clients cannot spoof it and event-scoped queries/realtime avoid N+1 lookups.
-- - Timestamp sorts after PR #7's `20261224000500_independent_groups.sql`.

CREATE TABLE IF NOT EXISTS public.beer_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  beer_id UUID NOT NULL REFERENCES public.beers(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL CHECK (emoji IN ('prost', 'laugh', 'fire', 'clap')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (beer_id, user_id, emoji)
);

CREATE INDEX IF NOT EXISTS idx_beer_reactions_event_id
  ON public.beer_reactions (event_id);

CREATE INDEX IF NOT EXISTS idx_beer_reactions_beer_id
  ON public.beer_reactions (beer_id);

CREATE INDEX IF NOT EXISTS idx_beer_reactions_user_id
  ON public.beer_reactions (user_id);

-- Always derive `event_id` from the parent beer row (and enforce server clock).
CREATE OR REPLACE FUNCTION public.set_beer_reaction_defaults()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event_id UUID;
BEGIN
  SELECT event_id INTO v_event_id
    FROM public.beers
   WHERE id = NEW.beer_id;

  NEW.event_id := v_event_id;
  NEW.created_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_beer_reactions_defaults ON public.beer_reactions;
CREATE TRIGGER trg_beer_reactions_defaults
  BEFORE INSERT ON public.beer_reactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_beer_reaction_defaults();

-- ---------------------------------------------------------------------------
-- Row Level Security & Grants (mirrors `public.comments`)
-- ---------------------------------------------------------------------------

ALTER TABLE public.beer_reactions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.beer_reactions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.beer_reactions TO anon, authenticated;
GRANT INSERT, DELETE ON public.beer_reactions TO authenticated;

DROP POLICY IF EXISTS "shared_read" ON public.beer_reactions;
CREATE POLICY "shared_read" ON public.beer_reactions
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "beer_reactions_insert_own" ON public.beer_reactions;
CREATE POLICY "beer_reactions_insert_own" ON public.beer_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    AND NOT EXISTS (
      SELECT 1 FROM public.beers b
       WHERE b.id = beer_id
         AND b.event_id IS NOT NULL
         AND public.is_removed_event_member(b.event_id, user_id)
    )
  );

DROP POLICY IF EXISTS "beer_reactions_delete_own" ON public.beer_reactions;
CREATE POLICY "beer_reactions_delete_own" ON public.beer_reactions
  FOR DELETE TO authenticated
  USING (public.owns_profile(user_id));

-- ---------------------------------------------------------------------------
-- Add `public.beer_reactions` to `supabase_realtime` publication (idempotent)
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
     AND NOT EXISTS (
       SELECT 1
         FROM pg_publication_rel pr
         JOIN pg_class c ON pr.prrelid = c.oid
         JOIN pg_publication p ON p.oid = pr.prpubid
        WHERE p.pubname = 'supabase_realtime'
          AND c.relname = 'beer_reactions'
     ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.beer_reactions;
  END IF;
END$$;
