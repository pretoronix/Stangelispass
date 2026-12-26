-- A round and its memberships follow the same rules on every way of writing
-- them (migration 20261226000200).
--
-- Fixtures: H hosts the round, M is a member, S is a second profile on the phone
-- of M, J joins later, X is a stranger, O is the operator (is_admin).
-- Everything is rolled back.

BEGIN;
SELECT plan(58);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('a2000000-0000-4000-8000-000000000001', true),
  ('a2000000-0000-4000-8000-000000000002', true),
  ('a2000000-0000-4000-8000-000000000003', true),
  ('a2000000-0000-4000-8000-000000000004', true),
  ('a2000000-0000-4000-8000-000000000005', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id, free_event_credits) VALUES
  ('b2000000-0000-4000-8000-000000000001', 'tap_host',     false, 'a2000000-0000-4000-8000-000000000001', 1),
  ('b2000000-0000-4000-8000-000000000002', 'tap_member',   false, 'a2000000-0000-4000-8000-000000000002', 1),
  ('b2000000-0000-4000-8000-000000000003', 'tap_second',   false, 'a2000000-0000-4000-8000-000000000002', 1),
  ('b2000000-0000-4000-8000-000000000004', 'tap_joiner',   false, 'a2000000-0000-4000-8000-000000000003', 1),
  ('b2000000-0000-4000-8000-000000000005', 'tap_stranger', false, 'a2000000-0000-4000-8000-000000000004', 1),
  ('b2000000-0000-4000-8000-000000000006', 'tap_operator', true,  'a2000000-0000-4000-8000-000000000005', 1);
INSERT INTO public.events (id, name, created_by, is_active, pass_type, expires_at) VALUES
  ('e2000000-0000-4000-8000-000000000001', 'tap_round', 'b2000000-0000-4000-8000-000000000001', true, 'day', now() + interval '1 day');
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'member', 'active'),
  ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000003', 'member', 'active');

CREATE FUNCTION pg_temp.act_as(p_sub TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_sub), true)
$$;
-- role/status and whether the person checked in as home safe
CREATE FUNCTION pg_temp.membership(p_user TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT role || '/' || status || CASE WHEN safe_home_at IS NULL THEN '' ELSE '/home' END
    FROM public.event_memberships
   WHERE event_id = 'e2000000-0000-4000-8000-000000000001' AND user_id = p_user::uuid
$$;

-- 1. VIP and meeting point ------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000001');
SELECT is(public.set_event_vip('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001',
    'b2000000-0000-4000-8000-000000000002', 'Groom') ->> 'vip_title', 'Groom', 'the host sets the VIP');
SELECT is(public.set_event_meeting_point('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001',
    'Old Fountain', 'at 22:00') ->> 'meeting_point', 'Old Fountain', 'the host sets the meeting point');

SELECT throws_ok($$UPDATE public.events SET vip_title = 'dickhead' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the VIP title follows the same text rules everywhere');
SELECT throws_ok($$UPDATE public.events SET vip_title = repeat(' ', 500) || 'VIP' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the VIP title has the same length limit everywhere');
SELECT throws_ok($$UPDATE public.events SET vip_user_id = 'b2000000-0000-4000-8000-000000000005' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the VIP is always a member of the round');
SELECT throws_ok($$UPDATE public.events SET meeting_point = 'total asshole' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the meeting point follows the same text rules everywhere');
SELECT throws_ok($$UPDATE public.events SET meeting_point_note = 'total asshole' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'and so does its note');
SELECT throws_ok($$UPDATE public.events SET meeting_point_note = repeat(' ', 500) || 'x' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'which has the same length limit everywhere');
SELECT throws_ok($$UPDATE public.events SET meeting_point_updated_at = now() + interval '1 year' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the server knows when the meeting point was set');
SELECT is((SELECT concat_ws('|', vip_user_id, vip_title, meeting_point, meeting_point_note) FROM public.events),
  'b2000000-0000-4000-8000-000000000002|Groom|Old Fountain|at 22:00', 'the round shows what the host has set');

-- 2. Pass, end and leader of a round -----------------------------------------------
SELECT throws_ok($$UPDATE public.events SET expires_at = now() + interval '1 year' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the pass decides how long a round runs');
SELECT throws_ok($$UPDATE public.events SET expires_at = NULL WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'every round of a pass has an end');
SELECT throws_ok($$UPDATE public.events SET pass_type = 'week' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the kind of pass is fixed at the start');
SELECT throws_ok($$UPDATE public.events SET current_leader = 'b2000000-0000-4000-8000-000000000001' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'the leader comes from the beers');
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('b2000000-0000-4000-8000-000000000001',
    'e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001')$$, 'the host logs a beer');
SELECT is((SELECT current_leader FROM public.events), 'b2000000-0000-4000-8000-000000000001'::uuid, 'and leads');

-- 3. Name ----------------------------------------------------------------------------
SELECT throws_ok($$UPDATE public.events SET name = E' \t\n' WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '22023', NULL, 'a round always has a name');
SELECT throws_ok($$UPDATE public.events SET name = repeat('x', 121) WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  '22023', NULL, 'the name has the same length limit as at the start');
SELECT lives_ok($$UPDATE public.events SET name = repeat('x', 120) WHERE id = 'e2000000-0000-4000-8000-000000000001'$$,
  'a name of 120 characters is fine');

-- 4. Home safe -------------------------------------------------------------------------
SELECT throws_ok($$SELECT public.set_member_safe_home('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', true)$$,
  '42501', NULL, 'the host cannot check in for a member');
SELECT throws_ok($$UPDATE public.event_memberships SET safe_home_at = now() WHERE user_id = 'b2000000-0000-4000-8000-000000000002'$$,
  '42501', NULL, 'only the person itself says that it is home safe');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'member/active', 'the member is not home yet');

SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000002');
SELECT throws_ok($$UPDATE public.event_memberships SET safe_home_at = now() + interval '1 year' WHERE user_id = 'b2000000-0000-4000-8000-000000000002'$$,
  '42501', NULL, 'the time of a check-in comes from the server');
SELECT is((public.set_member_safe_home('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', true) ->> 'safe_home_at')::timestamptz,
  now(), 'the member checks in');
SELECT lives_ok($$SELECT public.set_member_safe_home('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000003', true)$$,
  'also with a second profile on the same phone');
SELECT is(public.set_member_safe_home('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000003', false) ->> 'safe_home_at',
  NULL, 'and takes that back');

SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000001');
SELECT throws_ok($$UPDATE public.event_memberships SET safe_home_at = NULL WHERE user_id = 'b2000000-0000-4000-8000-000000000002'$$,
  '42501', NULL, 'nobody else takes a check-in back');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'member', 'active')
  ON CONFLICT (event_id, user_id) DO UPDATE SET safe_home_at = NULL$$, '42501', NULL, 'not with a new role either');
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000005');
SELECT throws_ok($$UPDATE public.event_memberships SET safe_home_at = NULL WHERE user_id = 'b2000000-0000-4000-8000-000000000002'$$,
  '42501', NULL, 'nor does the operator');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'member/active/home', 'the check-in of the member stands');

-- 5. Joining, roles, removing, leaving -----------------------------------------------------
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000003');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, safe_home_at)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000004', 'member', 'active', now())$$,
  '42501', NULL, 'nobody joins already checked in');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000004', 'member', 'active', NULL)
  ON CONFLICT (event_id, user_id) DO NOTHING$$, 'joining works');
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000002');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'member', 'active', NULL)
  ON CONFLICT (event_id, user_id) DO NOTHING$$, 'joining again works after a check-in');

SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000001');
WITH r AS (INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'admin', 'active', 'b2000000-0000-4000-8000-000000000001')
  ON CONFLICT (event_id, user_id) DO UPDATE SET event_id = EXCLUDED.event_id, user_id = EXCLUDED.user_id,
    role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by RETURNING role)
SELECT is((SELECT role FROM r), 'admin', 'the host changes the role of a member who is home');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'admin/active/home', 'the check-in stays');
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000002');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'member', 'active', NULL, now())
  ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status,
    invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at$$,
  'joining again with an installed older version works');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'admin/active/home', 'and keeps role and check-in');

SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000001');
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'removed'
  WHERE event_id = 'e2000000-0000-4000-8000-000000000001' AND user_id = 'b2000000-0000-4000-8000-000000000002'$$,
  'the host removes a member who is home');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'admin/removed/home', 'the row stays as removed');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'member', 'active', 'b2000000-0000-4000-8000-000000000001')
  ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by$$,
  'the host admits the member again');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'member/active/home', 'as an active member');
SELECT lives_ok($$DELETE FROM public.event_memberships
  WHERE event_id = 'e2000000-0000-4000-8000-000000000001' AND user_id = 'b2000000-0000-4000-8000-000000000004'$$,
  'an installed older version removes a member');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000004'), 'member/removed', 'with the same result');

SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000002');
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'removed'
  WHERE event_id = 'e2000000-0000-4000-8000-000000000001' AND user_id = 'b2000000-0000-4000-8000-000000000002'$$,
  'a member who is home leaves');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), NULL, 'the membership is gone');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000002', 'member', 'active')
  ON CONFLICT (event_id, user_id) DO NOTHING$$, 'and can come back');
SELECT is(pg_temp.membership('b2000000-0000-4000-8000-000000000002'), 'member/active', 'without the old check-in');

-- 6. What the server writes for a client --------------------------------------------------------
SELECT is(public.delete_user_account('b2000000-0000-4000-8000-000000000002') ->> 'ok', 'true', 'the VIP deletes the account');
RESET ROLE;
SELECT is((SELECT vip_user_id FROM public.events WHERE id = 'e2000000-0000-4000-8000-000000000001'), NULL, 'and the round has no VIP any more');

-- 7. Rounds from before these rules stay editable ----------------------------------------------------
UPDATE public.events SET vip_title = 'dickhead', meeting_point = 'total asshole', name = repeat('x', 200)
 WHERE id = 'e2000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000001');
SELECT lives_ok($$UPDATE public.events SET beer_price = 7.50, event_template = 'groom', drink_mode = 'cocktails', accent_theme = 'rose_gold'
  WHERE id = 'e2000000-0000-4000-8000-000000000001'$$, 'price and presets can change during a round');
SELECT is(public.set_event_meeting_point('e2000000-0000-4000-8000-000000000001', 'b2000000-0000-4000-8000-000000000001', NULL) ->> 'meeting_point',
  NULL, 'the meeting point can be cleared');
WITH r AS (UPDATE public.events SET is_active = false WHERE id = 'e2000000-0000-4000-8000-000000000001' RETURNING is_active)
SELECT is((SELECT is_active FROM r), false, 'the round can be ended');

-- 8. Starting the next round and resetting ---------------------------------------------------------------
SELECT is(public.start_round('b2000000-0000-4000-8000-000000000001', 'tap_next', 'day', '10000000-0000-4000-8000-000000000020') ->> 'ok',
  'true', 'the host starts the next round');
SELECT is((SELECT m.role || '/' || m.status FROM public.event_memberships m JOIN public.events e ON e.id = m.event_id WHERE e.name = 'tap_next'),
  'owner/active', 'and owns it');
SELECT is((SELECT expires_at FROM public.events WHERE name = 'tap_next'), now() + interval '1 day', 'for as long as the pass says');
SELECT pg_temp.act_as('a2000000-0000-4000-8000-000000000005');
SELECT is(public.admin_reset_event_data() ->> 'ok', 'true', 'the operator resets all rounds');
SELECT is((SELECT count(*)::int FROM public.events) + (SELECT count(*)::int FROM public.event_memberships), 0, 'nothing is left');

RESET ROLE;
-- The guard functions are for triggers only.
SELECT is(has_function_privilege('authenticated', 'public.guard_events_immutable_columns()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.guard_event_membership_changes()', 'EXECUTE'), false, 'clients cannot call the guards');

SELECT * FROM finish();
ROLLBACK;
