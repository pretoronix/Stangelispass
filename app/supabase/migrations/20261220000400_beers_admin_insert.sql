-- Allow admins / event managers to log beers for other members.
--
-- 20261219000600 restricted beer inserts to the caller's own profile or a
-- fresh stamp redemption. The app, however, lets admin profiles ("Can log
-- beers for others") and event owners/admins log beers for anyone at the
-- table, which then failed with 42501. This adds that path back, still bound
-- to the caller's own identity:
--   * added_by must be a profile the caller owns (unchanged), and
--   * either that profile is an admin profile, or the caller can manage the
--     beer's event.

DROP POLICY IF EXISTS "beers_insert_own_or_stamp" ON public.beers;
CREATE POLICY "beers_insert_own_or_stamp" ON public.beers
  FOR INSERT TO authenticated
  WITH CHECK (
    (added_by IS NULL OR public.owns_profile(added_by))
    AND (
      public.owns_profile(user_id)
      OR public.can_log_beer_via_stamp(user_id, event_id, added_by)
      OR (
        added_by IS NOT NULL
        AND (
          public.owns_admin_profile(added_by)
          OR (event_id IS NOT NULL AND public.can_manage_event(event_id))
        )
      )
    )
  );
