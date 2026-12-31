-- Badges never cost a drink and use the local time (migration 20261231001000).
--
-- One person cannot save two drinks at the same moment in a single session, so
-- the badge that somebody else stored first is imitated with a trigger that runs
-- right before the insert. Everything is rolled back.

BEGIN;
SELECT plan(13);

INSERT INTO auth.users (id, is_anonymous) VALUES ('a5000000-0000-4000-8000-000000000001', true);
INSERT INTO public.users (id, name, owner_auth_id) VALUES
  ('b5000000-0000-4000-8000-000000000001', 'tap_summer', 'a5000000-0000-4000-8000-000000000001'),
  ('b5000000-0000-4000-8000-000000000002', 'tap_night',  NULL),
  ('b5000000-0000-4000-8000-000000000003', 'tap_early',  NULL),
  ('b5000000-0000-4000-8000-000000000004', 'tap_friday', NULL),
  ('b5000000-0000-4000-8000-000000000005', 'tap_sunday', NULL),
  ('b5000000-0000-4000-8000-000000000006', 'tap_twice',  NULL);
INSERT INTO public.events (id, name, created_by, is_active, created_at) VALUES
  ('e5000000-0000-4000-8000-000000000001', 'tap_round', 'b5000000-0000-4000-8000-000000000001', true, '2026-01-01 12:00+01');

-- The drinks of this test get the time under test, whatever the server would set.
CREATE FUNCTION pg_temp.badges_at(p_user INT, p_at TIMESTAMPTZ) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  v_user UUID := ('b5000000-0000-4000-8000-00000000000' || p_user)::uuid;
BEGIN
  ALTER TABLE public.beers DISABLE TRIGGER beers_server_created_at_trg;
  INSERT INTO public.beers (user_id, event_id, created_at) VALUES (v_user, 'e5000000-0000-4000-8000-000000000001', p_at);
  ALTER TABLE public.beers ENABLE TRIGGER beers_server_created_at_trg;
  RETURN (SELECT COALESCE(string_agg(badge_type, ',' ORDER BY badge_type), '') FROM public.achievements
           WHERE user_id = v_user AND badge_type IN ('early_bird', 'night_owl', 'weekend_warrior'));
END$$;

-- 1. Local time (2026-07-01 is a Wednesday) --------------------------------------------
SELECT is(pg_temp.badges_at(1, '2026-07-01 19:30+02'), '', 'summer, half past seven in the evening: no badge');
SELECT is(pg_temp.badges_at(1, '2026-07-01 17:59+02'), 'early_bird', 'just before six in the evening: early bird');
SELECT is(pg_temp.badges_at(2, '2026-07-01 02:30+02'), 'night_owl', 'half past two at night: night owl');
SELECT is(pg_temp.badges_at(3, '2026-07-01 07:30+02'), 'early_bird', 'half past seven in the morning: early bird, not night owl');
SELECT is(pg_temp.badges_at(4, '2026-01-09 00:30+01'), 'weekend_warrior', 'winter, Friday just after midnight: weekend');
SELECT is(pg_temp.badges_at(5, '2026-01-11 00:30+01'), '', 'Sunday just after midnight: not the weekend badge');

-- 2. A badge somebody else is storing at the same moment --------------------------------
CREATE FUNCTION pg_temp.same_badge_first() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() = 2 THEN
    INSERT INTO public.achievements (user_id, badge_type) VALUES (NEW.user_id, NEW.badge_type);
  END IF;
  RETURN NEW;
END$$;
CREATE TRIGGER aaa_tap_same_badge_first BEFORE INSERT ON public.achievements
  FOR EACH ROW EXECUTE FUNCTION pg_temp.same_badge_first();
SELECT lives_ok($$SELECT pg_temp.badges_at(6, '2026-07-01 12:00+02')$$, 'the drink is saved although the badge is already there');
SELECT is((SELECT count(*)::int FROM public.beers WHERE user_id = 'b5000000-0000-4000-8000-000000000006'), 1, 'it counts');
SELECT is((SELECT count(*)::int FROM public.achievements WHERE user_id = 'b5000000-0000-4000-8000-000000000006' AND badge_type = 'early_bird'),
  1, 'and the badge is there once');
DROP TRIGGER aaa_tap_same_badge_first ON public.achievements;

-- 3. The other badges as before ----------------------------------------------------------
SELECT is((SELECT string_agg(user_id::text, ',') FROM public.achievements WHERE badge_type = 'first_blood' AND user_id::text LIKE 'b5000000-%'),
  'b5000000-0000-4000-8000-000000000001', 'the first drink of the round earns first blood');
SELECT pg_temp.badges_at(1, '2026-07-01 20:00+02');
SELECT is((SELECT count(*)::int FROM public.achievements WHERE user_id = 'b5000000-0000-4000-8000-000000000001' AND badge_type = 'hat_trick'),
  1, 'three drinks in one round earn the hat trick');
SELECT lives_ok($$SELECT pg_temp.badges_at(1, '2026-07-01 20:10+02')$$, 'a fourth drink is saved');
SELECT is((SELECT count(*)::int FROM public.achievements WHERE user_id = 'b5000000-0000-4000-8000-000000000001' AND badge_type = 'hat_trick'),
  1, 'without a second hat trick');

SELECT * FROM finish();
ROLLBACK;
