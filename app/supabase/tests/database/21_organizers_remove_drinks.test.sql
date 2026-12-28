-- Organizers correct the drinks of their round (migration 20261226000300).
--
-- Fixtures: H hosts round 1, A is admin there, M and N are members. X hosts
-- round 2, where H is a plain member. Every drink was logged by the person who
-- had it. Everything is rolled back.

BEGIN;
SELECT plan(13);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('a3000000-0000-4000-8000-000000000001', true),
  ('a3000000-0000-4000-8000-000000000002', true),
  ('a3000000-0000-4000-8000-000000000003', true),
  ('a3000000-0000-4000-8000-000000000004', true),
  ('a3000000-0000-4000-8000-000000000005', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('b3000000-0000-4000-8000-000000000001', 'tap_host',   false, 'a3000000-0000-4000-8000-000000000001'),
  ('b3000000-0000-4000-8000-000000000002', 'tap_admin',  false, 'a3000000-0000-4000-8000-000000000002'),
  ('b3000000-0000-4000-8000-000000000003', 'tap_member', false, 'a3000000-0000-4000-8000-000000000003'),
  ('b3000000-0000-4000-8000-000000000004', 'tap_other',  false, 'a3000000-0000-4000-8000-000000000004'),
  ('b3000000-0000-4000-8000-000000000005', 'tap_host_2', false, 'a3000000-0000-4000-8000-000000000005');
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'tap_round_1', 'b3000000-0000-4000-8000-000000000001', true),
  ('e3000000-0000-4000-8000-000000000002', 'tap_round_2', 'b3000000-0000-4000-8000-000000000005', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000002', 'admin',  'active'),
  ('e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003', 'member', 'active'),
  ('e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000004', 'member', 'active'),
  ('e3000000-0000-4000-8000-000000000002', 'b3000000-0000-4000-8000-000000000001', 'member', 'active');
INSERT INTO public.beers (id, user_id, event_id, added_by) VALUES
  ('f3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003', 'e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003'),
  ('f3000000-0000-4000-8000-000000000002', 'b3000000-0000-4000-8000-000000000003', 'e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003'),
  ('f3000000-0000-4000-8000-000000000003', 'b3000000-0000-4000-8000-000000000003', 'e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003'),
  ('f3000000-0000-4000-8000-000000000004', 'b3000000-0000-4000-8000-000000000003', 'e3000000-0000-4000-8000-000000000001', 'b3000000-0000-4000-8000-000000000003'),
  ('f3000000-0000-4000-8000-000000000005', 'b3000000-0000-4000-8000-000000000005', 'e3000000-0000-4000-8000-000000000002', 'b3000000-0000-4000-8000-000000000005');

CREATE FUNCTION pg_temp.act_as(p_sub TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_sub), true)
$$;
CREATE FUNCTION pg_temp.is_there(p_beer TEXT) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.beers WHERE id = p_beer::uuid)
$$;
CREATE FUNCTION pg_temp.beers_of(p_user TEXT) RETURNS INT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT beer_count FROM public.event_game_stats
   WHERE event_id = 'e3000000-0000-4000-8000-000000000001' AND user_id = p_user::uuid
$$;

SET LOCAL ROLE authenticated;

-- 1. Who may not ------------------------------------------------------------------
SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000004');
DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000001';
SELECT ok(pg_temp.is_there('f3000000-0000-4000-8000-000000000001'), 'a member keeps the drinks of others as they are');

SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000005');
DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000001';
SELECT ok(pg_temp.is_there('f3000000-0000-4000-8000-000000000001'), 'the host of another round changes nothing here');

SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000001');
DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000005';
SELECT ok(pg_temp.is_there('f3000000-0000-4000-8000-000000000005'), 'a host is a plain member in the round of somebody else');

-- 2. Who may ----------------------------------------------------------------------
SELECT is(pg_temp.beers_of('b3000000-0000-4000-8000-000000000003'), 4, 'the member starts with 4 drinks');
SELECT results_eq($$DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000001' RETURNING id$$,
  $$VALUES ('f3000000-0000-4000-8000-000000000001'::uuid)$$, 'the host removes a drink of a member and gets told so');
SELECT is(pg_temp.beers_of('b3000000-0000-4000-8000-000000000003'), 3, 'the count of the member follows');

SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000002');
SELECT results_eq($$DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000002' RETURNING id$$,
  $$VALUES ('f3000000-0000-4000-8000-000000000002'::uuid)$$, 'an admin of the round does the same');
SELECT is(pg_temp.beers_of('b3000000-0000-4000-8000-000000000003'), 2, 'and the count follows again');

SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000003');
SELECT results_eq($$DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000003' RETURNING id$$,
  $$VALUES ('f3000000-0000-4000-8000-000000000003'::uuid)$$, 'everybody removes a drink of their own');

-- 3. The right ends with the role ---------------------------------------------------
RESET ROLE;
UPDATE public.event_memberships SET role = 'member'
 WHERE event_id = 'e3000000-0000-4000-8000-000000000001' AND user_id = 'b3000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000002');
DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000004';
SELECT ok(pg_temp.is_there('f3000000-0000-4000-8000-000000000004'), 'a former admin is a member like the others');

RESET ROLE;
UPDATE public.event_memberships SET role = 'admin', status = 'removed'
 WHERE event_id = 'e3000000-0000-4000-8000-000000000001' AND user_id = 'b3000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000002');
DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000004';
SELECT ok(pg_temp.is_there('f3000000-0000-4000-8000-000000000004'), 'an admin removed from the round has no say in it');

-- 4. After the end ------------------------------------------------------------------
RESET ROLE;
UPDATE public.events SET is_active = false WHERE id = 'e3000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a3000000-0000-4000-8000-000000000001');
SELECT results_eq($$DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000004' RETURNING id$$,
  $$VALUES ('f3000000-0000-4000-8000-000000000004'::uuid)$$, 'the host can still correct a round that has ended');

RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok($$DELETE FROM public.beers WHERE id = 'f3000000-0000-4000-8000-000000000005'$$,
  '42501', NULL, 'without a session nothing is removed');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
