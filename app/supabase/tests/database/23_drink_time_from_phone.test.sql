-- A drink logged without a connection keeps its time (migration 20261231000100).
--
-- Fixtures: H started the round 3 days ago, M and N are members. now() is the
-- same in the whole test. Everything is rolled back.

BEGIN;
SELECT plan(17);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('a4000000-0000-4000-8000-000000000001', true),
  ('a4000000-0000-4000-8000-000000000002', true),
  ('a4000000-0000-4000-8000-000000000003', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('b4000000-0000-4000-8000-000000000001', 'tap_host',   false, 'a4000000-0000-4000-8000-000000000001'),
  ('b4000000-0000-4000-8000-000000000002', 'tap_member', false, 'a4000000-0000-4000-8000-000000000002'),
  ('b4000000-0000-4000-8000-000000000003', 'tap_other',  false, 'a4000000-0000-4000-8000-000000000003');
INSERT INTO public.events (id, name, created_by, is_active, created_at) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'tap_weekend', 'b4000000-0000-4000-8000-000000000001', true, now() - interval '3 days');
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000002', 'member', 'active'),
  ('e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000003', 'member', 'active');

CREATE FUNCTION pg_temp.act_as(p_person INT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"a4000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_person), true)
$$;
-- Drink `p_nr` of person `p_user`, logged by `p_by`, with the time the phone sends.
CREATE FUNCTION pg_temp.log_drink(p_nr INT, p_user INT, p_by INT, p_at TIMESTAMPTZ) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.beers (id, user_id, event_id, added_by, created_at) VALUES (
    ('f4000000-0000-4000-8000-' || lpad(p_nr::text, 12, '0'))::uuid,
    ('b4000000-0000-4000-8000-00000000000' || p_user)::uuid,
    'e4000000-0000-4000-8000-000000000001',
    ('b4000000-0000-4000-8000-00000000000' || p_by)::uuid,
    p_at)
$$;
CREATE FUNCTION pg_temp.age_of(p_nr INT) RETURNS INTERVAL LANGUAGE sql SECURITY DEFINER AS $$
  SELECT now() - created_at FROM public.beers
   WHERE id = ('f4000000-0000-4000-8000-' || lpad(p_nr::text, 12, '0'))::uuid
$$;
CREATE FUNCTION pg_temp.last_drink_age(p_user INT) RETURNS INTERVAL LANGUAGE sql SECURITY DEFINER AS $$
  SELECT now() - last_beer_at FROM public.event_game_stats
   WHERE event_id = 'e4000000-0000-4000-8000-000000000001'
     AND user_id = ('b4000000-0000-4000-8000-00000000000' || p_user)::uuid
$$;

SET LOCAL ROLE authenticated;

-- 1. Which time counts -------------------------------------------------------------
SELECT pg_temp.act_as(2);
SELECT pg_temp.log_drink(1, 2, 2, now() - interval '2 days');
SELECT is(pg_temp.age_of(1), interval '2 days', 'a late drink keeps the time it was logged at');
SELECT pg_temp.log_drink(2, 2, 2, now() + interval '1 hour');
SELECT is(pg_temp.age_of(2), interval '0', 'a phone whose clock runs ahead gets the server time');
SELECT pg_temp.log_drink(3, 2, 2, NULL);
SELECT is(pg_temp.age_of(3), interval '0', 'a drink without a time gets the server time');
INSERT INTO public.beers (id, user_id, event_id, added_by) VALUES
  ('f4000000-0000-4000-8000-000000000004', 'b4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000002');
SELECT is(pg_temp.age_of(4), interval '0', 'apps that send no time work as before');
SELECT pg_temp.log_drink(5, 2, 2, now() - interval '9 days');
SELECT is(pg_temp.age_of(5), interval '3 days', 'no drink is older than its round');
INSERT INTO public.beers (id, user_id, added_by, created_at) VALUES
  ('f4000000-0000-4000-8000-000000000006', 'b4000000-0000-4000-8000-000000000002', 'b4000000-0000-4000-8000-000000000002', now() - interval '1 day');
SELECT is(pg_temp.age_of(6), interval '0', 'a drink without a round gets the server time');

-- 2. Whose time counts -------------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT pg_temp.log_drink(7, 2, 1, now() - interval '1 day');
SELECT is(pg_temp.age_of(7), interval '1 day', 'an organizer sends the time of a drink for a member');

RESET ROLE;
INSERT INTO public.beer_stamps (id, user_id, event_id, issued_by, expires_at) VALUES
  ('54000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000002', 'e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000001', now() + interval '1 hour');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
SELECT throws_ok($$SELECT pg_temp.log_drink(8, 2, 3, now() - interval '1 day')$$, '42501', NULL, 'members do not log for others without a stamp');
UPDATE public.beer_stamps SET consumed_by = 'b4000000-0000-4000-8000-000000000003' WHERE id = '54000000-0000-4000-8000-000000000001';
SELECT pg_temp.log_drink(9, 2, 3, now() - interval '1 day');
SELECT is(pg_temp.age_of(9), interval '0', 'a drink by stamp gets the server time');
SELECT throws_ok($$SELECT pg_temp.log_drink(10, 2, 3, now() - interval '1 day')$$, '42501', NULL, 'one stamp stays one drink, whatever time is sent');

-- 3. The last drink of a person is the newest, not the one sent last -----------------
SELECT pg_temp.log_drink(11, 3, 3, now() - interval '1 hour');
SELECT is(pg_temp.last_drink_age(3), interval '1 hour', 'the first drink is the last one so far');
SELECT pg_temp.log_drink(12, 3, 3, now() - interval '2 days');
SELECT is(pg_temp.last_drink_age(3), interval '1 hour', 'a late drink does not move the last drink back');
SELECT pg_temp.log_drink(13, 3, 3, now() - interval '30 minutes');
SELECT is(pg_temp.last_drink_age(3), interval '30 minutes', 'a newer drink is the last one');
DELETE FROM public.beers WHERE id = 'f4000000-0000-4000-8000-000000000013';
SELECT is(pg_temp.last_drink_age(3), interval '1 hour', 'also when the ranking is computed again after a removal');

-- 4. The ranking uses the real times -------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT pg_temp.log_drink(14, 1, 1, now() - interval '20 minutes');
SELECT is(pg_temp.last_drink_age(1), interval '20 minutes', 'the host has a drink of their own');
RESET ROLE;
DELETE FROM public.beers WHERE user_id = 'b4000000-0000-4000-8000-000000000002';
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  'b4000000-0000-4000-8000-000000000003'::uuid, 'more drinks lead');
SET LOCAL ROLE authenticated;
SELECT pg_temp.log_drink(15, 1, 1, now() - interval '2 days');
RESET ROLE;
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e4000000-0000-4000-8000-000000000001'),
  'b4000000-0000-4000-8000-000000000003'::uuid, 'at a tie a late drink does not pass whoever had their last drink earlier');

SELECT * FROM finish();
ROLLBACK;
