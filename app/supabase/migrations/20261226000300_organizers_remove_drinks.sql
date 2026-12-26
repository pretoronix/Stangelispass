-- Migration: 20261226000300_organizers_remove_drinks.sql
--
-- Organizers may take back a drink somebody in their round logged by mistake.
-- The app has always offered it (canManageLogs), but the server only accepted
-- the drinks of the caller and those the caller had logged for others.
--
-- An additional policy: beers_delete_own (20261219000600) stays as it is. Stats
-- and leader follow through the existing trigger on public.beers.
--
-- Installed app versions need no update for this.
--
-- Idempotent: safe to re-run.

DROP POLICY IF EXISTS "beers_delete_organizer" ON public.beers;
CREATE POLICY "beers_delete_organizer" ON public.beers
  FOR DELETE TO authenticated
  USING (event_id IS NOT NULL AND public.can_manage_event(event_id));
