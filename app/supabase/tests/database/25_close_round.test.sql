-- The champion of a round comes from the server (migration 20261231001100).
--
-- Fixtures: H hosts, A is admin, M and N are members, X is not in the rounds.
-- Drinks get fixed times, so that ties can be told apart. Everything is rolled back.

BEGIN;
SELECT plan(44);

INSERT INTO auth.users (id, is_anonymous)
  SELECT ('a6000000-0000-4000-8000-00000000000' || n)::uuid, true FROM generate_series(1, 5) n;
INSERT INTO public.users (id, name, owner_auth_id) VALUES
  ('b6000000-0000-4000-8000-000000000001', 'tap_host',   'a6000000-0000-4000-8000-000000000001'),
  ('b6000000-0000-4000-8000-000000000002', 'tap_admin',  'a6000000-0000-4000-8000-000000000002'),
  ('b6000000-0000-4000-8000-000000000003', 'tap_member', 'a6000000-0000-4000-8000-000000000003'),
  ('b6000000-0000-4000-8000-000000000004', 'tap_nina',   'a6000000-0000-4000-8000-000000000004'),
  ('b6000000-0000-4000-8000-000000000005', 'tap_other',  'a6000000-0000-4000-8000-000000000005');
INSERT INTO public.events (id, name, created_by, is_active)
  SELECT ('e6000000-0000-4000-8000-00000000000' || n)::uuid, 'tap_round_' || n, 'b6000000-0000-4000-8000-000000000001', true
    FROM generate_series(1, 8) n;
INSERT INTO public.event_memberships (event_id, user_id, role, status)
  SELECT e.id, u.id, CASE u.name WHEN 'tap_admin' THEN 'admin' ELSE 'member' END, 'active'
    FROM public.events e, public.users u
   WHERE e.id::text LIKE 'e6000000-%' AND u.name IN ('tap_admin', 'tap_member', 'tap_nina');

CREATE FUNCTION pg_temp.act_as(p_person INT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"a6000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_person), true)
$$;
CREATE FUNCTION pg_temp.round(p_nr INT) RETURNS UUID LANGUAGE sql AS $$
  SELECT ('e6000000-0000-4000-8000-00000000000' || p_nr)::uuid
$$;
-- A drink at `p_minute` past noon, whatever time the server would set.
CREATE FUNCTION pg_temp.drink(p_round INT, p_user INT, p_minute INT) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  ALTER TABLE public.beers DISABLE TRIGGER beers_server_created_at_trg;
  INSERT INTO public.beers (user_id, event_id, created_at) VALUES
    (('b6000000-0000-4000-8000-00000000000' || p_user)::uuid, pg_temp.round(p_round), '2026-07-01 12:00+02'::timestamptz + make_interval(mins => p_minute));
  ALTER TABLE public.beers ENABLE TRIGGER beers_server_created_at_trg;
END$$;
CREATE FUNCTION pg_temp.wall(p_round INT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT string_agg(u.name || ' ' || w."total_stängeli", ',') FROM public.wall_of_fame w JOIN public.users u ON u.id = w.winner_id
   WHERE w.event_id = pg_temp.round(p_round)
$$;
CREATE FUNCTION pg_temp.is_open(p_round INT) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS $$
  SELECT is_active FROM public.events WHERE id = pg_temp.round(p_round)
$$;

SET LOCAL ROLE authenticated;

-- 1. Who may end a round ---------------------------------------------------------------
SELECT pg_temp.drink(1, 3, 1), pg_temp.drink(1, 3, 2), pg_temp.drink(1, 1, 3);
SELECT pg_temp.act_as(3);
SELECT throws_ok($$SELECT public.close_round(pg_temp.round(1))$$, '42501', NULL, 'a member cannot end the round');
SELECT pg_temp.act_as(5);
SELECT throws_ok($$SELECT public.close_round(pg_temp.round(1))$$, '42501', NULL, 'nor can somebody else');
SELECT pg_temp.act_as(1);
SELECT throws_ok($$SELECT public.close_round(NULL)$$, '42501', NULL, 'a round has to be named');
SELECT throws_ok($$SELECT public.close_round('e6000000-0000-4000-8000-0000000000ff')$$, '42501', NULL, 'and to exist');
SELECT is(pg_temp.is_open(1), true, 'the round is still open');
SELECT is(pg_temp.wall(1), NULL, 'without a champion');
SELECT is(public.close_round(pg_temp.round(1)), '{"ok": true, "closed": true}'::jsonb, 'the host ends the round');
SELECT is(pg_temp.is_open(1), false, 'it is closed');
SELECT is(pg_temp.wall(1), 'tap_member 2', 'whoever has most drinks is the champion');
SELECT is(public.close_round(pg_temp.round(1)), '{"ok": true, "closed": false}'::jsonb, 'ending it again changes nothing');
SELECT is(pg_temp.wall(1), 'tap_member 2', 'the champion stays');
RESET ROLE;
SELECT ok(NOT has_function_privilege('anon', 'public.close_round(uuid)', 'EXECUTE'), 'a login is needed');
SET LOCAL ROLE authenticated;

-- 2. Ties and empty rounds -----------------------------------------------------------------
SELECT pg_temp.drink(2, 1, 1), pg_temp.drink(2, 3, 2), pg_temp.drink(2, 3, 3), pg_temp.drink(2, 1, 4);
SELECT pg_temp.act_as(2);
SELECT is(public.close_round(pg_temp.round(2)) ->> 'closed', 'true', 'an admin of the round can end it');
SELECT is(pg_temp.wall(2), 'tap_member 2', 'a tie goes to whoever got there first');
SELECT pg_temp.drink(3, 4, 5), pg_temp.drink(3, 3, 5);
SELECT public.close_round(pg_temp.round(3));
SELECT is(pg_temp.wall(3), 'tap_member 1', 'at the same time: the same order as the ranking');
SELECT is((SELECT current_leader FROM public.events WHERE id = pg_temp.round(3)), 'b6000000-0000-4000-8000-000000000003',
  'which shows the same person');
SELECT is(public.close_round(pg_temp.round(4)) ->> 'closed', 'true', 'a round without drinks can be ended');
SELECT is(pg_temp.is_open(4), false, 'it is closed as well');
SELECT is(pg_temp.wall(4), NULL, 'without a champion');

-- 3. App versions that store the champion themselves ----------------------------------------
SELECT pg_temp.drink(5, 3, 1), pg_temp.drink(5, 3, 2), pg_temp.drink(5, 4, 3);
SELECT pg_temp.act_as(1);
SELECT lives_ok($$INSERT INTO public.wall_of_fame (event_id, winner_id, "total_stängeli")
  VALUES (pg_temp.round(5), 'b6000000-0000-4000-8000-000000000004', 1)$$, 'they can store it');
SELECT is(pg_temp.wall(5), 'tap_member 2', 'with the champion of the server');
SELECT pg_temp.drink(5, 4, 4), pg_temp.drink(5, 4, 5);
SELECT is(pg_temp.wall(5), 'tap_nina 3', 'a drink in between is counted');
SELECT lives_ok($$UPDATE public.events SET is_active = false WHERE id = pg_temp.round(5)$$, 'they can end the round');
SELECT is(pg_temp.is_open(5), false, 'it is closed');
SELECT is(public.close_round(pg_temp.round(5)) ->> 'closed', 'false', 'for newer versions as well');
SELECT lives_ok($$INSERT INTO public.wall_of_fame (event_id, winner_id, "total_stängeli")
  VALUES (pg_temp.round(6), 'b6000000-0000-4000-8000-000000000001', 7)$$, 'a round without drinks keeps what was sent');
SELECT is(pg_temp.wall(6), 'tap_host 7', 'as before');
SELECT pg_temp.act_as(3);
SELECT throws_ok($$INSERT INTO public.wall_of_fame (event_id, winner_id, "total_stängeli")
  VALUES (pg_temp.round(7), 'b6000000-0000-4000-8000-000000000003', 1)$$, '42501', NULL, 'a member still cannot store a champion');
-- Half ended: the champion is stored, the round still open.
SELECT pg_temp.drink(7, 4, 1);
SELECT pg_temp.act_as(1);
INSERT INTO public.wall_of_fame (event_id, winner_id, "total_stängeli") VALUES (pg_temp.round(7), 'b6000000-0000-4000-8000-000000000004', 1);
SELECT is(public.close_round(pg_temp.round(7)) ->> 'closed', 'true', 'a half ended round can be ended');
SELECT is(pg_temp.wall(7), 'tap_nina 1', 'with one champion');

-- 4. Drinks that arrive or go after the end ----------------------------------------------------
RESET ROLE;
UPDATE public.wall_of_fame SET image_url = 'tap.jpg' WHERE event_id = pg_temp.round(1);
INSERT INTO public.toasts (wall_id, user_id)
  SELECT id, 'b6000000-0000-4000-8000-000000000004' FROM public.wall_of_fame WHERE event_id = pg_temp.round(1);
CREATE TEMP TABLE tap_wall AS SELECT id, created_at FROM public.wall_of_fame WHERE event_id = pg_temp.round(1);
GRANT SELECT ON tap_wall TO authenticated;
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(1);
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by)
  SELECT 'b6000000-0000-4000-8000-000000000001', pg_temp.round(1), 'b6000000-0000-4000-8000-000000000001' FROM generate_series(1, 2)$$,
  'drinks logged without a connection are accepted later');
SELECT is(pg_temp.wall(1), 'tap_host 3', 'they count for the champion');
SELECT is(pg_temp.is_open(1), false, 'the round stays closed');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.wall_of_fame w JOIN tap_wall t USING (id, created_at) JOIN public.toasts o ON o.wall_id = w.id WHERE w.image_url = 'tap.jpg'),
  1, 'the entry, its picture and its toasts stay');
DELETE FROM public.beers WHERE id IN (
  SELECT id FROM public.beers WHERE event_id = pg_temp.round(1) AND user_id = 'b6000000-0000-4000-8000-000000000001' ORDER BY log_seq DESC LIMIT 2);
SELECT is(pg_temp.wall(1), 'tap_member 2', 'removed drinks count as well');
SELECT pg_temp.drink(4, 3, 1);
SELECT is(pg_temp.wall(4), NULL, 'a round that ended without a champion gets none');
SELECT is((SELECT current_leader FROM public.events WHERE id = pg_temp.round(4)), 'b6000000-0000-4000-8000-000000000003', 'but a leader');
DELETE FROM public.beers WHERE event_id = pg_temp.round(3);
SELECT is(pg_temp.wall(3), NULL, 'without any drink left there is no champion');

-- 5. One toast per person and entry ---------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(4);
SELECT throws_ok($$INSERT INTO public.toasts (wall_id, user_id) SELECT id, 'b6000000-0000-4000-8000-000000000004' FROM tap_wall$$,
  '23505', NULL, 'nobody toasts the same champion twice');
SELECT pg_temp.act_as(3);
SELECT lives_ok($$INSERT INTO public.toasts (wall_id, user_id) SELECT id, 'b6000000-0000-4000-8000-000000000003' FROM tap_wall$$,
  'others can still toast');
SELECT lives_ok($$INSERT INTO public.toasts (wall_id, user_id)
  SELECT id, 'b6000000-0000-4000-8000-000000000003' FROM public.wall_of_fame WHERE event_id = pg_temp.round(2)$$, 'and toast another champion');

-- 6. The operator clears all rounds ----------------------------------------------------------------
RESET ROLE;
UPDATE public.users SET is_admin = true WHERE name = 'tap_host';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(1);
SELECT is(public.admin_reset_event_data() ->> 'ok', 'true', 'rounds with champions can be cleared');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.wall_of_fame), 0, 'no champion is left');
SELECT is((SELECT count(*)::int FROM public.events), 0, 'and no round');

SELECT * FROM finish();
ROLLBACK;
