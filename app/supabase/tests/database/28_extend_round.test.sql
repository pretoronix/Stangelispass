-- A one-day round can be extended to 3 days (migration 20270102000100).
--
-- Fixtures: H hosts the rounds, A is an organizer, M a member, X a stranger.
-- now() is the same in the whole test. Everything is rolled back.

BEGIN;
SELECT plan(20);

INSERT INTO auth.users (id, is_anonymous)
SELECT ('a5000000-0000-4000-8000-00000000000' || n)::uuid, true FROM generate_series(1, 4) n;
INSERT INTO public.users (id, name, is_admin, owner_auth_id, free_event_credits, paid_event_credits_day) VALUES
  ('b5000000-0000-4000-8000-000000000001', 'tap_host',      false, 'a5000000-0000-4000-8000-000000000001', 1, 2),
  ('b5000000-0000-4000-8000-000000000002', 'tap_organizer', false, 'a5000000-0000-4000-8000-000000000002', 1, 0),
  ('b5000000-0000-4000-8000-000000000003', 'tap_member',    false, 'a5000000-0000-4000-8000-000000000003', 1, 0),
  ('b5000000-0000-4000-8000-000000000004', 'tap_stranger',  false, 'a5000000-0000-4000-8000-000000000004', 1, 0);

-- Every round was started `age` ago as a round of `length`.
INSERT INTO public.events (id, name, created_by, is_active, pass_type, created_at, expires_at)
SELECT ('e5000000-0000-4000-8000-00000000000' || n)::uuid, name, 'b5000000-0000-4000-8000-000000000001', is_active,
       pass_type, now() - age, now() - age + length
  FROM (VALUES
    (1, 'tap_running', true,  'day',  interval '5 hours',  interval '1 day'),
    (2, 'tap_over',    true,  'day',  interval '30 hours', interval '1 day'),
    (3, 'tap_late',    true,  'day',  interval '73 hours', interval '1 day'),
    (4, 'tap_ended',   false, 'day',  interval '5 hours',  interval '1 day'),
    (5, 'tap_weekend', true,  'week', interval '5 hours',  interval '3 days'),
    (6, 'tap_year',    true,  'year', interval '5 hours',  interval '365 days')
  ) AS r(n, name, is_active, pass_type, age, length);
INSERT INTO public.event_memberships (event_id, user_id, role, status)
SELECT e.id, m.user_id::uuid, m.role, 'active'
  FROM public.events e,
       (VALUES ('b5000000-0000-4000-8000-000000000002', 'admin'), ('b5000000-0000-4000-8000-000000000003', 'member')) AS m(user_id, role)
 WHERE e.name LIKE 'tap_%';

CREATE FUNCTION pg_temp.act_as(p_person INT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"a5000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_person), true)
$$;
CREATE FUNCTION pg_temp.extend(p_round INT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.extend_round(('e5000000-0000-4000-8000-00000000000' || p_round)::uuid)
$$;
-- "pass type/time from start to end"
CREATE FUNCTION pg_temp.round_of(p_round INT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT pass_type || '/' || (expires_at - created_at)::text FROM public.events
   WHERE id = ('e5000000-0000-4000-8000-00000000000' || p_round)::uuid
$$;

SET LOCAL ROLE authenticated;

-- 1. Who may extend ------------------------------------------------------------------
SELECT pg_temp.act_as(3);
SELECT throws_ok($$SELECT pg_temp.extend(1)$$, '42501', NULL, 'members do not extend the round');
SELECT pg_temp.act_as(4);
SELECT throws_ok($$SELECT pg_temp.extend(1)$$, '42501', NULL, 'nor does somebody from outside');
SELECT throws_ok($$SELECT public.extend_round(gen_random_uuid())$$, '42501', NULL, 'an unknown round looks the same');
SELECT is(pg_temp.round_of(1), 'day/1 day', 'the round is unchanged');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.extend_round('e5000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'a session is needed');
RESET ROLE;
SET LOCAL ROLE authenticated;

-- 2. From one day to three -----------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT is(pg_temp.extend(1) ->> 'ok', 'true', 'the host extends a running round');
SELECT is(pg_temp.round_of(1), 'week/3 days', 'it ends 3 days after its start, like a round started for the weekend');
SELECT is(pg_temp.extend(1) ->> 'ok', 'true', 'a repeated request is no error');
SELECT is(pg_temp.round_of(1), 'week/3 days', 'and extends nothing a second time');
SELECT pg_temp.act_as(2);
SELECT is(pg_temp.extend(2) #>> '{event,pass_type}', 'week', 'another organizer extends a round whose first day is over');
SELECT is(pg_temp.round_of(2), 'week/3 days', 'it goes on until the third day is over');
RESET ROLE;
SELECT is((SELECT free_event_credits || '/' || paid_event_credits_day FROM public.users WHERE name = 'tap_host'), '1/2',
  'a round costs one pass, however long it is');
SET LOCAL ROLE authenticated;

-- 3. What cannot be extended ---------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT is(pg_temp.extend(3) ->> 'reason', 'not_extendable', 'not after the third day');
SELECT is(pg_temp.round_of(3), 'day/1 day', 'that round is unchanged');
SELECT is(pg_temp.extend(4) ->> 'reason', 'not_extendable', 'not after it was ended');
SELECT is(pg_temp.round_of(4), 'day/1 day', 'that round is unchanged, too');
SELECT is(pg_temp.extend(5) ->> 'ok', 'true', 'a weekend round already has its 3 days');
SELECT is(pg_temp.round_of(5), 'week/3 days', 'and gets no more');
SELECT is(pg_temp.extend(6) ->> 'reason', 'not_extendable', 'a longer round of earlier times');
SELECT is(pg_temp.round_of(6), 'year/365 days', 'does not get shorter');

SELECT * FROM finish();
ROLLBACK;
