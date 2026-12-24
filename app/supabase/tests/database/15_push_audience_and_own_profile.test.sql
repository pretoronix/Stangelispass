-- Push recipients and the private fields of the own profile
-- (migration 20261221001100). Everything is rolled back.

BEGIN;
SELECT plan(45);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', true),
  ('cccccccc-0000-4000-8000-000000000003', true),
  ('dddddddd-0000-4000-8000-000000000004', true),
  ('eeeeeeee-0000-4000-8000-000000000005', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id, notification_prefs, weight_kg, gender) VALUES
  ('a0000000-0000-4000-8000-000000000001', 'host',        false, 'aaaaaaaa-0000-4000-8000-000000000001', NULL, 71, 'female'),
  ('a0000000-0000-4000-8000-000000000002', 'member',      false, 'dddddddd-0000-4000-8000-000000000004', '{"admin_broadcasts": false, "new_round": true}', 91, 'male'),
  ('a0000000-0000-4000-8000-000000000003', 'drinker',     false, NULL, '{}', 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000004', 'stranger',    false, NULL, NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000005', 'removed',     false, NULL, NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000006', 'opted_out',   false, NULL, '{"admin_broadcasts": true, "new_round": false}', 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000007', 'blocker',     false, 'bbbbbbbb-0000-4000-8000-000000000002', NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000008', 'blocked',     false, 'cccccccc-0000-4000-8000-000000000003', NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000009', 'invited',     false, NULL, NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000010', 'other_round', false, NULL, NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000011', 'newcomer',    false, NULL, NULL, 80, 'neutral'),
  ('a0000000-0000-4000-8000-000000000012', 'self',        false, 'eeeeeeee-0000-4000-8000-000000000005', NULL, 80, 'neutral');

INSERT INTO public.events (id, name, created_by, is_active, pass_type, expires_at) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'past',        'a0000000-0000-4000-8000-000000000001', false, 'day', now()),
  ('e0000000-0000-4000-8000-000000000002', 'without_host','a0000000-0000-4000-8000-000000000004', false, 'day', now()),
  ('e0000000-0000-4000-8000-000000000003', 'host_removed','a0000000-0000-4000-8000-000000000010', false, 'day', now()),
  ('e0000000-0000-4000-8000-000000000004', 'new',         'a0000000-0000-4000-8000-000000000001', true,  'day', now() + interval '1 day');

INSERT INTO public.beers (user_id, event_id) VALUES
  ('a0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001'),
  ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000001'),
  ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003'),
  ('a0000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000004'),
  ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000004');
-- Beers create memberships; "drinker" stands for an old participant without one.
DELETE FROM public.event_memberships WHERE user_id = 'a0000000-0000-4000-8000-000000000003';
INSERT INTO public.event_self_joins (event_id, user_id)
  SELECT event_id, user_id FROM public.beers WHERE user_id = 'a0000000-0000-4000-8000-000000000003';
UPDATE public.event_memberships SET status = 'removed'
 WHERE (user_id, event_id) IN (
   ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000001'),
   ('a0000000-0000-4000-8000-000000000005', 'e0000000-0000-4000-8000-000000000004'),
   ('a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000003'));
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000006', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000007', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000008', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000009', 'member', 'invited'),
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000002', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000011', 'member', 'active');
INSERT INTO public.user_blocks (owner_auth_id, blocked_user_id) VALUES
  ('bbbbbbbb-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001'),
  ('aaaaaaaa-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000008');

CREATE FUNCTION pg_temp.everybody() RETURNS UUID[] LANGUAGE sql SECURITY DEFINER AS $$
  SELECT array_agg(id) FROM public.users
$$;
-- Names of the queued recipients; empties the queue.
CREATE FUNCTION pg_temp.queued() RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE v_names TEXT;
BEGIN
  SELECT string_agg(u.name, ',' ORDER BY u.name) INTO v_names
    FROM public.notifications n JOIN public.users u ON u.id = n.target_user;
  DELETE FROM public.notifications;
  RETURN v_names;
END $$;
CREATE FUNCTION pg_temp.send(p_type TEXT, p_targets UUID[]) RETURNS INTEGER LANGUAGE sql AS $$
  SELECT public.enqueue_event_notifications('a0000000-0000-4000-8000-000000000001',
    'e0000000-0000-4000-8000-000000000004', p_type, p_targets, '{"title": "T", "body": "B", "type": "x"}')
$$;
DELETE FROM public.notifications;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

-- New round ------------------------------------------------------------------
SELECT is(pg_temp.send('new_round', NULL), 2, 'the server resolves the audience and returns its size');
SELECT is(pg_temp.queued(), 'drinker,member', 'members and beer participants of an earlier event are told');
SELECT is(pg_temp.send('new_round', pg_temp.everybody()), 2, 'a list of everybody is accepted');
SELECT is(pg_temp.queued(), 'drinker,member', 'and reaches the same audience');
SELECT is(pg_temp.send('new_round', ARRAY['a0000000-0000-4000-8000-000000000002']::uuid[]), 1, 'a list can narrow the audience');
SELECT is(pg_temp.queued(), 'member', 'to the people in it');
SELECT is(pg_temp.send('new_round', ARRAY[
    'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004',
    'a0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000006']::uuid[]),
  0, 'host, stranger, removed member and opted-out person cannot be added');
SELECT is(pg_temp.send('new_round', ARRAY[
    'a0000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000008']::uuid[]),
  0, 'a block in either direction excludes the pair');
SELECT is(pg_temp.send('new_round', ARRAY['a0000000-0000-4000-8000-000000000009']::uuid[]),
  0, 'an invitation alone is not a shared event');
SELECT is(pg_temp.send('new_round', ARRAY['a0000000-0000-4000-8000-000000000010']::uuid[]),
  0, 'an event the host was removed from does not count');
SELECT is(pg_temp.send('new_round', ARRAY['a0000000-0000-4000-8000-000000000011']::uuid[]),
  0, 'the new round itself does not count');
SELECT is(pg_temp.send('new_round', ARRAY[]::uuid[]), 0, 'an empty list reaches nobody');

RESET ROLE;
DELETE FROM public.user_blocks;
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000008', 'member', 'removed');
SET LOCAL ROLE authenticated;
SELECT is(pg_temp.send('new_round', NULL), 3, 'without the blocks the audience grows');
SELECT is(pg_temp.queued(), 'blocker,drinker,member', 'but not by a person removed from the new round');

-- Broadcast --------------------------------------------------------------------
SELECT is(pg_temp.send('admin_broadcast', ARRAY[
    'a0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000005',
    'a0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000011']::uuid[]),
  2, 'a broadcast returns the number of queued pushes');
SELECT is(pg_temp.queued(), 'drinker,newcomer',
  'a broadcast skips the sender, outsiders, removed members and people without broadcasts');
SELECT is(pg_temp.send('admin_broadcast', NULL), 0, 'a broadcast needs recipients');

-- Being put on the list by somebody else ------------------------------------------
CREATE FUNCTION pg_temp.act_as(p_sub TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_sub), true)
$$;
-- Organizers add only people from a shared round, so the first row is a fixture.
-- It is written with the claims of the host and does not count as an own join.
RESET ROLE;
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000012', 'member', 'active');
SET LOCAL ROLE authenticated;
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000012', 'member', 'active');
INSERT INTO public.beers (user_id, added_by, event_id) VALUES
  ('a0000000-0000-4000-8000-000000000012', 'a0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001');
CREATE FUNCTION pg_temp.reach_self(p_type TEXT) RETURNS INTEGER LANGUAGE sql AS $$
  SELECT pg_temp.send(p_type, ARRAY['a0000000-0000-4000-8000-000000000012']::uuid[])
$$;
SELECT is(pg_temp.reach_self('new_round'), 0, 'being added to an event is not taking part');
SELECT is(pg_temp.reach_self('admin_broadcast'), 0, 'a broadcast does not reach people who were only added');
SELECT is(pg_temp.send('admin_broadcast', ARRAY['a0000000-0000-4000-8000-000000000004']::uuid[]), 0, 'nor people outside the event');
SELECT lives_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-000000000004',
  'a0000000-0000-4000-8000-000000000001', 'Q', '["a","b"]')$$, 'a poll is created');
SELECT is(pg_temp.queued(), 'newcomer', 'a poll push skips the author, opted-out people and those who were only added');
SELECT throws_ok($$INSERT INTO public.event_self_joins (event_id, user_id) VALUES
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000012')$$, '42501', NULL, 'clients cannot record a join for others');

SELECT pg_temp.act_as('eeeeeeee-0000-4000-8000-000000000005');
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000012', 'member', 'active')
  ON CONFLICT (event_id, user_id) DO NOTHING;
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000012', 'member', 'active')
  ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status;
SELECT pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
SELECT is(pg_temp.reach_self('new_round'), 1, 'joining an event one was added to counts');
SELECT is(pg_temp.reach_self('admin_broadcast'), 1, 'also with the upsert of earlier app versions');

SELECT pg_temp.act_as('eeeeeeee-0000-4000-8000-000000000005');
DELETE FROM public.event_memberships WHERE user_id = 'a0000000-0000-4000-8000-000000000012'
   AND event_id = 'e0000000-0000-4000-8000-000000000004';
SELECT pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000012', 'member', 'active');
SELECT is(pg_temp.reach_self('admin_broadcast'), 0, 'after leaving, being added again does not count');
SELECT pg_temp.act_as('eeeeeeee-0000-4000-8000-000000000005');
INSERT INTO public.beer_stamps (user_id, event_id, issued_by, expires_at) VALUES
  ('a0000000-0000-4000-8000-000000000012', 'e0000000-0000-4000-8000-000000000004',
   'a0000000-0000-4000-8000-000000000012', now() + interval '5 minutes');
SELECT pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000001');
SELECT is(pg_temp.reach_self('admin_broadcast'), 1, 'showing the own beer QR code counts');
SELECT isnt(pg_temp.queued(), NULL, 'the queue is emptied');

-- Rules that stay ----------------------------------------------------------------
SELECT is(pg_temp.send('new_round', ARRAY['a0000000-0000-4000-8000-000000000002']::uuid[]), 1, 'one more push');
RESET ROLE;
SELECT is((SELECT payload FROM public.notifications),
  '{"title": "T", "body": "B", "type": "new_round", "sender_id": "a0000000-0000-4000-8000-000000000001"}'::jsonb,
  'title and body come from the caller, type and sender from the server');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT pg_temp.send('leader_change', NULL)$$, '22023', NULL, 'other types are rejected');
SELECT throws_ok($$SELECT pg_temp.send(NULL, NULL)$$, '22023', NULL, 'the type is required');
SELECT throws_ok($$SELECT pg_temp.send('new_round', array_fill('a0000000-0000-4000-8000-000000000002'::uuid, ARRAY[1001]))$$,
  '22023', NULL, 'the list is limited to 1000 entries');
SELECT throws_ok($$SELECT public.enqueue_event_notifications('a0000000-0000-4000-8000-000000000002',
  'e0000000-0000-4000-8000-000000000004', 'new_round', NULL, '{}')$$, '42501', NULL, 'the sender must be an own profile');
SELECT throws_ok($$SELECT public.enqueue_event_notifications('a0000000-0000-4000-8000-000000000001',
  'e0000000-0000-4000-8000-000000000002', 'new_round', NULL, '{}')$$, '42501', NULL, 'only event managers announce a round');
SELECT throws_ok($$SELECT * FROM public.new_round_audience('a0000000-0000-4000-8000-000000000001', NULL)$$,
  '42501', NULL, 'clients cannot list the audience');

-- Private fields of the own profile --------------------------------------------------
SELECT is(public.get_own_profile_private('a0000000-0000-4000-8000-000000000001'),
  '{"weight_kg": 71, "gender": "female", "notification_prefs": null}'::jsonb, 'the owner reads the private fields');
SELECT throws_ok($$SELECT public.get_own_profile_private('a0000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'the profile of someone else is refused');
SELECT throws_ok($$SELECT public.get_own_profile_private('a0000000-0000-4000-8000-000000000003')$$,
  '42501', NULL, 'an unclaimed profile is refused');
SELECT throws_ok($$SELECT public.get_own_profile_private('f0000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'an unknown profile is refused');
SELECT is(public.claim_profile('a0000000-0000-4000-8000-000000000003') ->> 'claimed', 'true', 'a claimed profile');
SELECT is(public.get_own_profile_private('a0000000-0000-4000-8000-000000000003') ->> 'gender', 'neutral', 'can be read');
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is(public.get_own_profile_private('a0000000-0000-4000-8000-000000000002') ->> 'weight_kg', '91', 'each identity reads its own');
RESET ROLE;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok($$SELECT public.get_own_profile_private('a0000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'anon is refused');

-- Private fields of everybody ------------------------------------------------------------
SELECT throws_ok($$SELECT * FROM public.users$$, '42501', NULL, 'the table does not hand them out');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
