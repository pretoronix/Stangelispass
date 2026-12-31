-- Migration: 20261231001000_badges_at_the_same_time.sql
--
-- award_achievements(): body of 20261219000300 with two changes.
--
--   1. Two drinks of one person may be saved at the same moment and earn the same
--      badge. The badge is then stored once and both drinks are kept.
--   2. The hour and the weekday of a badge are the local ones (Europe/Zurich), as
--      the badge texts say and as the app counts them.
--
-- Badges already awarded stay. Works with every app version.
-- Idempotent: safe to re-run.

CREATE OR REPLACE FUNCTION public.award_achievements()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  user_uuid UUID := NEW.user_id;
  created timestamp := NEW.created_at AT TIME ZONE 'Europe/Zurich';
  badges text[] := ARRAY[]::text[];
  cnt int;
BEGIN
  -- Early Bird: between 06:00 and 17:59
  IF EXTRACT(HOUR FROM created) >= 6 AND EXTRACT(HOUR FROM created) < 18 THEN
    badges := array_append(badges, 'early_bird');
  END IF;

  -- Night Owl: 02:00-05:59
  IF EXTRACT(HOUR FROM created) >= 2 AND EXTRACT(HOUR FROM created) < 6 THEN
    badges := array_append(badges, 'night_owl');
  END IF;

  -- Weekend Warrior: Fri(5) or Sat(6)
  IF EXTRACT(DOW FROM created) IN (5,6) THEN
    badges := array_append(badges, 'weekend_warrior');
  END IF;

  -- Century Club: check total beers for user (after insert)
  SELECT COUNT(*) INTO cnt FROM public.beers WHERE user_id = user_uuid;
  IF cnt = 100 THEN
    badges := array_append(badges, 'century_club');
  END IF;

  -- Hat Trick: three beers in the same round, whatever the time between them.
  IF NEW.event_id IS NOT NULL THEN
    SELECT COUNT(*) INTO cnt
      FROM public.beers
     WHERE user_id = user_uuid
       AND event_id = NEW.event_id;
    IF cnt >= 3 THEN
      badges := array_append(badges, 'hat_trick');
    END IF;
  END IF;

  -- First Blood: first beer in an event (if event_id present)
  IF NEW.event_id IS NOT NULL THEN
    SELECT COUNT(*) INTO cnt FROM public.beers WHERE event_id = NEW.event_id;
    IF cnt = 1 THEN
      badges := array_append(badges, 'first_blood');
    END IF;
  END IF;

  -- In a fixed order, so that two drinks never wait for each other's badges.
  INSERT INTO public.achievements (user_id, badge_type)
  SELECT user_uuid, b.badge
    FROM unnest(badges) AS b(badge)
   ORDER BY b.badge
  ON CONFLICT (user_id, badge_type) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.award_achievements() FROM PUBLIC, anon, authenticated;
