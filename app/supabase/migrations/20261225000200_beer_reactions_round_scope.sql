-- Migration: 20261225000200_beer_reactions_round_scope.sql
--
-- Fixes the policies of 20261225000100_beer_reactions.sql:
--   1. `shared_read` let everyone, even signed-out clients, read the reactions
--      of every round. Rounds are separate groups (20261224000500), so a
--      reaction is visible only to those who can see its beer.
--   2. The insert check compared the wrong person. Inside the subquery on
--      `beers`, a bare `user_id` means `beers.user_id`: people removed from a
--      round could still react, and nobody could react to the beers of someone
--      who was removed. The columns are now qualified, and as for comments only
--      people in the round can react.
--
-- Idempotent: safe to re-run.

DROP POLICY IF EXISTS "shared_read" ON public.beer_reactions;
DROP POLICY IF EXISTS "beer_reactions_select_group" ON public.beer_reactions;
-- The policy of beers applies inside the subquery.
CREATE POLICY "beer_reactions_select_group" ON public.beer_reactions
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.beers b WHERE b.id = beer_reactions.beer_id));

DROP POLICY IF EXISTS "beer_reactions_insert_own" ON public.beer_reactions;
CREATE POLICY "beer_reactions_insert_own" ON public.beer_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    public.owns_profile(user_id)
    AND EXISTS (
      SELECT 1 FROM public.beers b
       WHERE b.id = beer_reactions.beer_id
         AND (
           b.event_id IS NULL
           OR (
             public.can_access_event(b.event_id)
             AND NOT public.is_removed_event_member(b.event_id, beer_reactions.user_id)
           )
         )
    )
  );
