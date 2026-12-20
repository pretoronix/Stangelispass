-- Migration: 20261219000300_hat_trick_no_speed.sql (formerly 019_hat_trick_no_speed.sql)
--
-- Audit-Befund 4.3: Das Achievement "Hat Trick" wurde für drei Biere in unter
-- einer Stunde vergeben — also ausdrücklich für Binge-Drinking. Apple reagiert
-- auf Mechaniken, die Trinkgeschwindigkeit prämieren, empfindlich.
--
-- Die Badge bleibt erhalten (bestehende Achievements sollen nicht verschwinden),
-- verliert aber das Zeitfenster: sie zählt jetzt drei Biere im selben Event.
-- Die Client-Logik in `app/src/services/achievements.ts` ist deckungsgleich.

CREATE OR REPLACE FUNCTION public.award_achievements()
RETURNS trigger AS $$
DECLARE
  user_uuid UUID := NEW.user_id;
  created timestamptz := NEW.created_at;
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

  -- Hat Trick: drei Biere im selben Event — ohne Zeitfenster.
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

  -- Dedup badges array
  badges := (SELECT ARRAY(SELECT DISTINCT UNNEST(badges)));

  -- Insert badges that don't already exist
  IF array_length(badges,1) IS NOT NULL THEN
    INSERT INTO public.achievements (user_id, badge_type)
    SELECT user_uuid, b.badge
    FROM unnest(badges) AS b(badge)
    LEFT JOIN public.achievements a ON a.user_id = user_uuid AND a.badge_type = b.badge
    WHERE a.user_id IS NULL;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

GRANT EXECUTE ON FUNCTION public.award_achievements() TO authenticated, anon;
