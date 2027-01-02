-- One can join a round until it is over (migration 20270102000200).
--
-- Fixtures: H hosts the rounds, J joins, M is a member, R was removed.
-- now() is the same in the whole test. Everything is rolled back.

BEGIN;
SELECT plan(17);

INSERT INTO auth.users (id, is_anonymous)
SELECT ('a6000000-0000-4000-8000-00000000000' || n)::uuid, true FROM generate_series(1, 4) n;
INSERT INTO public.users (id, name, is_admin, owner_auth_id)
SELECT ('b6000000-0000-4000-8000-00000000000' || n)::uuid, name, false, ('a6000000-0000-4000-8000-00000000000' || n)::uuid
  FROM (VALUES (1, 'tap_host'), (2, 'tap_joiner'), (3, 'tap_member'), (4, 'tap_removed')) AS u(n, name);

INSERT INTO public.events (id, name, created_by, is_active, pass_type, expires_at)
SELECT ('e6000000-0000-4000-8000-00000000000' || n)::uuid, name, 'b6000000-0000-4000-8000-000000000001', is_active, 'day', expires_at
  FROM (VALUES
    (1, 'tap_running',  true,  now() + interval '1 hour'),
    (2, 'tap_time_over', true, now() - interval '1 hour'),
    (3, 'tap_ended',    false, now() + interval '1 hour'),
    (4, 'tap_open_end', true,  NULL)
  ) AS r(n, name, is_active, expires_at);
INSERT INTO public.event_memberships (event_id, user_id, role, status)
SELECT e.id, m.user_id::uuid, 'member', m.status
  FROM public.events e,
       (VALUES ('b6000000-0000-4000-8000-000000000003', 'active'), ('b6000000-0000-4000-8000-000000000004', 'removed')) AS m(user_id, status)
 WHERE e.name IN ('tap_running', 'tap_time_over', 'tap_ended');

CREATE FUNCTION pg_temp.act_as(p_person INT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"a6000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_person), true)
$$;
-- As the app joins: nothing happens to an existing membership.
CREATE FUNCTION pg_temp.join_round(p_round INT, p_person INT) RETURNS VOID LANGUAGE sql AS $$
  INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES (('e6000000-0000-4000-8000-00000000000' || p_round)::uuid, ('b6000000-0000-4000-8000-00000000000' || p_person)::uuid, 'member', 'active')
  ON CONFLICT (event_id, user_id) DO NOTHING
$$;
CREATE FUNCTION pg_temp.membership(p_round INT, p_person INT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT role || '/' || status FROM public.event_memberships
   WHERE event_id = ('e6000000-0000-4000-8000-00000000000' || p_round)::uuid
     AND user_id = ('b6000000-0000-4000-8000-00000000000' || p_person)::uuid
$$;

SET LOCAL ROLE authenticated;

-- 1. Joining ---------------------------------------------------------------------------
SELECT pg_temp.act_as(2);
SELECT lives_ok($$SELECT pg_temp.join_round(1, 2)$$, 'one can join a running round');
SELECT is(pg_temp.membership(1, 2), 'member/active', 'and is a member then');
SELECT lives_ok($$SELECT pg_temp.join_round(4, 2)$$, 'a round without an end is running');
SELECT throws_ok($$SELECT pg_temp.join_round(2, 2)$$, 'P0001', 'round_over', 'not when its time is over');
SELECT throws_ok($$SELECT pg_temp.join_round(3, 2)$$, 'P0001', 'round_over', 'not when it was ended');
SELECT is(pg_temp.membership(2, 2), NULL, 'nothing was saved');
SELECT is(pg_temp.membership(3, 2), NULL, 'in neither of them');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES (gen_random_uuid(), 'b6000000-0000-4000-8000-000000000002', 'member', 'active')$$,
  'P0001', 'round_over', 'a round that does not exist looks the same');

-- 2. Members and removed people ----------------------------------------------------------
SELECT pg_temp.act_as(3);
SELECT lives_ok($$SELECT pg_temp.join_round(1, 3)$$, 'a member may scan the code again');
SELECT lives_ok($$SELECT pg_temp.join_round(2, 3)$$, 'also when the time is over');
SELECT is(pg_temp.membership(2, 3), 'member/active', 'and stays a member');
SELECT pg_temp.act_as(4);
SELECT throws_ok($$SELECT pg_temp.join_round(1, 4)$$, '42501', NULL, 'a removed person does not come back with the code');

-- 3. Extended rounds and organizers ------------------------------------------------------
SELECT pg_temp.act_as(1);
SELECT lives_ok($$SELECT public.extend_round('e6000000-0000-4000-8000-000000000002')$$, 'the host extends the round');
SELECT pg_temp.act_as(2);
SELECT lives_ok($$SELECT pg_temp.join_round(2, 2)$$, 'then one can join it again');
SELECT pg_temp.act_as(1);
SELECT lives_ok($$SELECT pg_temp.join_round(3, 2)$$, 'an organizer can add somebody afterwards');
SELECT is(pg_temp.membership(3, 2), 'member/active', 'who is in the round then');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT throws_ok($$SELECT public.is_round_over('e6000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'a session is needed');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
