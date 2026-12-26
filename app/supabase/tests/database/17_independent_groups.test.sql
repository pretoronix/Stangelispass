-- Every round is a group of its own (migration 20261224000500, ADR 0013).
--
-- Fixtures: group A (host, member, guest) and group B (host, member) do not
-- know each other; F is a phone that has just installed the app; O is the
-- operator (is_admin). Ids of group A start with aa, those of group B with bb.
-- Everything is rolled back.

BEGIN;
SELECT plan(217);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('a1000000-0000-4000-8000-000000000001', true),
  ('a1000000-0000-4000-8000-000000000002', true),
  ('a1000000-0000-4000-8000-000000000003', true),
  ('b1000000-0000-4000-8000-000000000001', true),
  ('b1000000-0000-4000-8000-000000000002', true),
  ('f1000000-0000-4000-8000-000000000001', true),
  ('c1000000-0000-4000-8000-000000000001', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id, weight_kg, gender) VALUES
  ('aa000000-0000-4000-8000-000000000001', 'tap_a_host',   false, 'a1000000-0000-4000-8000-000000000001', 71, 'female'),
  ('aa000000-0000-4000-8000-000000000002', 'tap_a_member', false, 'a1000000-0000-4000-8000-000000000002', 82, 'male'),
  ('aa000000-0000-4000-8000-000000000003', 'tap_a_guest',  false, 'a1000000-0000-4000-8000-000000000003', 93, 'male'),
  ('bb000000-0000-4000-8000-000000000001', 'tap_b_host',   false, 'b1000000-0000-4000-8000-000000000001', 64, 'female'),
  ('bb000000-0000-4000-8000-000000000002', 'tap_b_member', false, 'b1000000-0000-4000-8000-000000000002', 75, 'male'),
  ('cc000000-0000-4000-8000-000000000001', 'tap_operator', true,  'c1000000-0000-4000-8000-000000000001', 80, 'neutral');

INSERT INTO public.events (id, name, created_by, is_active, expires_at) VALUES
  ('aa000000-0000-4000-8000-0000000000e1', 'tap_round_a', 'aa000000-0000-4000-8000-000000000001', true, now() + interval '1 day'),
  ('bb000000-0000-4000-8000-0000000000e1', 'tap_round_b', 'bb000000-0000-4000-8000-000000000001', true, now() + interval '1 day');
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000002', 'member', 'active'),
  ('aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000003', 'member', 'active'),
  ('bb000000-0000-4000-8000-0000000000e1', 'bb000000-0000-4000-8000-000000000002', 'member', 'active');
INSERT INTO public.beers (id, user_id, event_id, added_by) VALUES
  ('aa000000-0000-4000-8000-0000000000b1', 'aa000000-0000-4000-8000-000000000001', 'aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000001'),
  ('aa000000-0000-4000-8000-0000000000b2', 'aa000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000002'),
  ('bb000000-0000-4000-8000-0000000000b1', 'bb000000-0000-4000-8000-000000000001', 'bb000000-0000-4000-8000-0000000000e1', 'bb000000-0000-4000-8000-000000000001'),
  ('bb000000-0000-4000-8000-0000000000b2', 'bb000000-0000-4000-8000-000000000002', 'bb000000-0000-4000-8000-0000000000e1', 'bb000000-0000-4000-8000-000000000002');
INSERT INTO public.comments (id, beer_id, user_id, text)
  SELECT (left(b.id::text, 34) || 'c1')::uuid, b.id, b.user_id, 'cheers' FROM public.beers b
   WHERE b.id::text LIKE '%b1';
INSERT INTO public.beer_stamps (event_id, user_id, issued_by, expires_at)
  SELECT id, created_by, created_by, now() + interval '1 hour' FROM public.events;
INSERT INTO public.wall_of_fame (id, event_id, winner_id, "total_stängeli")
  SELECT (left(id::text, 34) || 'f1')::uuid, id, created_by, 1 FROM public.events;
INSERT INTO public.toasts (wall_id, user_id) SELECT id, winner_id FROM public.wall_of_fame;
INSERT INTO public.event_leader_snapshots (event_id, leader_id) SELECT id, created_by FROM public.events;
INSERT INTO public.achievements (user_id, badge_type)
  SELECT id, 'tap_badge' FROM public.users WHERE id::text ~ '^(aa|bb)';
INSERT INTO public.event_polls (id, event_id, created_by, question, options)
  SELECT (left(id::text, 34) || 'd1')::uuid, id, created_by, 'Next bar?', '["a","b"]' FROM public.events;
INSERT INTO public.event_poll_votes (poll_id, user_id, option_index) SELECT id, created_by, 0 FROM public.event_polls;
INSERT INTO public.event_vip_quotes (event_id, author_id, quote) SELECT id, created_by, 'hi' FROM public.events;
INSERT INTO public.event_moments (event_id, user_id, storage_path) SELECT id, created_by, id || '/p.jpg' FROM public.events;

-- Every table a client reads, with the column that tells the group.
CREATE TEMP TABLE tap_tables (t TEXT, col TEXT, rows_a INT, rows_b INT, anon_reads BOOLEAN);
INSERT INTO tap_tables (t, col, anon_reads) VALUES
  ('users', 'id', true), ('events', 'id', true), ('event_memberships', 'event_id', true),
  ('beers', 'event_id', true), ('beer_stamps', 'event_id', true), ('comments', 'beer_id', true),
  ('achievements', 'user_id', true), ('wall_of_fame', 'event_id', true), ('toasts', 'wall_id', true),
  ('event_game_stats', 'event_id', true), ('event_leader_state', 'event_id', true),
  ('event_leader_snapshots', 'event_id', true), ('event_polls', 'event_id', false),
  ('event_poll_votes', 'poll_id', false), ('event_vip_quotes', 'event_id', false),
  ('event_moments', 'event_id', false);
-- Rows of a group the current role can read. The whole first block of the id: a
-- random id (of the round F starts) can begin with aa or bb as well.
CREATE FUNCTION pg_temp.seen(p_table TEXT, p_col TEXT, p_group TEXT) RETURNS INT LANGUAGE plpgsql AS $$
DECLARE v_count INT;
BEGIN
  EXECUTE format('SELECT count(*)::int FROM public.%I WHERE %I::text LIKE %L', p_table, p_col,
    CASE p_group WHEN '' THEN '%' ELSE p_group || '000000-%' END) INTO v_count;
  RETURN v_count;
END $$;
-- Tables of a group that show the current role at least one row.
CREATE FUNCTION pg_temp.tables_seen(p_group TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT string_agg(t, ',' ORDER BY t) FROM tap_tables WHERE pg_temp.seen(t, col, p_group) > 0
$$;
CREATE FUNCTION pg_temp.act_as(p_sub TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_sub), true)
$$;
CREATE FUNCTION pg_temp.membership(p_event TEXT, p_user TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT role || '/' || status FROM public.event_memberships
   WHERE event_id = p_event::uuid AND user_id = p_user::uuid
$$;
CREATE FUNCTION pg_temp.self_joined(p_event TEXT, p_user TEXT) RETURNS BOOLEAN LANGUAGE sql SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM public.event_self_joins WHERE event_id = p_event::uuid AND user_id = p_user::uuid)
$$;
UPDATE tap_tables SET rows_a = pg_temp.seen(t, col, 'aa'), rows_b = pg_temp.seen(t, col, 'bb');
GRANT SELECT ON tap_tables TO anon, authenticated;
SELECT is((SELECT count(*)::int FROM tap_tables WHERE rows_a > 0 AND rows_b > 0), 16, 'both groups have rows in every table');

-- 1. Without a session ---------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT is(pg_temp.seen(t, col, ''), 0, 'anon gets an empty list from ' || t) FROM tap_tables WHERE anon_reads;
SELECT throws_ok($$SELECT weight_kg FROM public.users$$, '42501', NULL, 'anon cannot ask for private columns');
SELECT throws_ok($$SELECT * FROM public.my_event_ids()$$, '42501', NULL, 'anon cannot call my_event_ids');
SELECT throws_ok($$SELECT * FROM public.my_profile_ids()$$, '42501', NULL, 'anon cannot call my_profile_ids');
SELECT throws_ok($$SELECT * FROM public.my_visible_profile_ids()$$, '42501', NULL, 'anon cannot call my_visible_profile_ids');

-- 2. Members read their own round and nothing of the other one -------------------
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
SELECT is(pg_temp.seen(t, col, 'aa'), rows_a, 'the host reads all of the own round: ' || t) FROM tap_tables;
SELECT is(pg_temp.seen(t, col, 'bb'), 0, 'the host reads nothing of another group: ' || t) FROM tap_tables;
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000002');
SELECT is(pg_temp.seen(t, col, 'aa'), rows_a, 'a member reads all of the round: ' || t) FROM tap_tables;
SELECT is(pg_temp.seen(t, col, 'bb'), 0, 'a member reads nothing of another group: ' || t) FROM tap_tables;
SELECT pg_temp.act_as('b1000000-0000-4000-8000-000000000002');
SELECT is(pg_temp.seen(t, col, 'aa'), 0, 'and the other way round: ' || t) FROM tap_tables;
SELECT is((SELECT string_agg(id::text, ',') FROM public.events), 'bb000000-0000-4000-8000-0000000000e1',
  'without a filter only the own round is listed');

-- 3. Private columns ---------------------------------------------------------------
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
SELECT throws_ok(format('SELECT %I FROM public.users', c), '42501', NULL, c || ' cannot be selected')
  FROM unnest(ARRAY['weight_kg', 'gender', 'notification_prefs', 'owner_auth_id', 'lifetime_pass_code', 'lifetime_pass_granted_at']) AS c;
SELECT throws_ok($$SELECT id FROM public.users WHERE weight_kg > 90$$, '42501', NULL, 'private columns cannot be filtered on');
SELECT lives_ok($$SELECT id, name, is_admin, subscription_tier, lifetime_pass, free_event_credits,
    paid_event_credits_day, paid_event_credits_weekend, created_at FROM public.users$$, 'the columns of the app can be selected');
SELECT is(public.get_own_profile_private('aa000000-0000-4000-8000-000000000001') ->> 'weight_kg', '71', 'the own private values come from the RPC');
SELECT is((SELECT string_agg(attname::text, ',' ORDER BY attname::text COLLATE "C") FROM pg_attribute
    WHERE attrelid = 'public.users'::regclass AND attnum > 0 AND NOT attisdropped
      AND has_column_privilege('anon', attrelid, attnum, 'SELECT')),
  'created_at,free_event_credits,id,is_admin,lifetime_pass,name,paid_event_credits_day,paid_event_credits_weekend,subscription_tier',
  'anon has the same columns');

-- 4. A phone that has just installed the app -----------------------------------------
SELECT pg_temp.act_as('f1000000-0000-4000-8000-000000000001');
SELECT is(pg_temp.tables_seen(''), NULL, 'a fresh phone sees nobody');
-- Writes that hand the row back, as the app does (PostgREST wraps them like this).
WITH r AS (INSERT INTO public.users (id, name, is_admin)
    VALUES ('ff000000-0000-4000-8000-000000000001', 'tap_fresh', true) RETURNING is_admin, free_event_credits)
SELECT is((SELECT is_admin || '/' || free_event_credits FROM r), 'false/1', 'creating a profile returns the row: no operator, one free pass');
SELECT is(public.is_admin_identity(), false, 'an empty member list does not make the first profile of a phone the operator');
SELECT is(pg_temp.tables_seen(''), 'users', 'it sees itself');
WITH r AS (UPDATE public.users SET name = 'tap_fresh_2' WHERE id = 'ff000000-0000-4000-8000-000000000001' RETURNING name)
SELECT is((SELECT name FROM r), 'tap_fresh_2', 'updating the own profile returns the row');
SELECT throws_ok($$INSERT INTO public.events (name, created_by) VALUES ('Friday', 'ff000000-0000-4000-8000-000000000001')$$,
  '42501', NULL, 'a round cannot be inserted directly');
SELECT is(public.start_round('ff000000-0000-4000-8000-000000000001', 'tap_round_f', 'day', '10000000-0000-4000-8000-000000000001') - 'event',
  '{"ok": true, "created": true, "used": "free"}'::jsonb, 'a new profile starts a round with its free pass');
SELECT is(public.start_round('ff000000-0000-4000-8000-000000000001', 'tap_round_f', 'day', '10000000-0000-4000-8000-000000000002'),
  '{"ok": false, "reason": "no_credits"}'::jsonb, 'the next one needs a pass');
SELECT is((SELECT string_agg(name, ',') FROM public.events WHERE is_active), 'tap_round_f', 'the own round is the only one it sees');
SELECT is((SELECT string_agg(role || '/' || status, ',') FROM public.event_memberships), 'owner/active', 'and it owns that round');

-- 5. Joining with the id from the QR code -----------------------------------------------
SELECT is((SELECT count(*)::int FROM public.events WHERE id = 'bb000000-0000-4000-8000-0000000000e1'), 0, 'knowing the id is not enough to read');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, joined_at)
  VALUES ('bb000000-0000-4000-8000-0000000000e1', 'ff000000-0000-4000-8000-000000000001', 'member', 'active', now())
  ON CONFLICT (event_id, user_id) DO NOTHING$$, 'joining by event id');
SELECT is(pg_temp.seen(t, col, 'bb'), rows_b, 'joining makes the round readable: ' || t) FROM tap_tables WHERE t <> 'event_memberships';
SELECT is(pg_temp.seen('event_memberships', 'event_id', 'bb'), 3, 'joining makes the round readable: event_memberships');
SELECT is(pg_temp.tables_seen('aa'), NULL, 'and no other round');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, joined_at)
  VALUES ('bb000000-0000-4000-8000-0000000000e1', 'ff000000-0000-4000-8000-000000000001', 'member', 'active', now())
  ON CONFLICT (event_id, user_id) DO NOTHING$$, 'scanning the code again is harmless');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('aa000000-0000-4000-8000-0000000000e1', 'ff000000-0000-4000-8000-000000000001', 'owner', 'active')$$,
  '42501', NULL, 'nobody joins as an organizer');

-- 6. What the app writes in a round -------------------------------------------------------
SELECT pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
WITH r AS (INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by)
  VALUES ('bb000000-0000-4000-8000-0000000000e1', 'ff000000-0000-4000-8000-000000000001', 'admin', 'active', 'bb000000-0000-4000-8000-000000000001')
  ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by
  RETURNING role)
SELECT is((SELECT role FROM r), 'admin', 'the host changes a role and gets the row back');
WITH r AS (INSERT INTO public.beer_stamps (id, user_id, event_id, issued_by, expires_at)
  VALUES ('bb000000-0000-4000-8000-0000000000a1', 'bb000000-0000-4000-8000-000000000001', 'bb000000-0000-4000-8000-0000000000e1',
    'bb000000-0000-4000-8000-000000000001', now() + interval '1 hour') RETURNING id)
SELECT is((SELECT count(*)::int FROM r), 1, 'issuing a stamp returns the row');
SELECT pg_temp.act_as('b1000000-0000-4000-8000-000000000002');
WITH r AS (UPDATE public.beer_stamps SET consumed_at = now(), consumed_by = 'bb000000-0000-4000-8000-000000000002'
   WHERE id = 'bb000000-0000-4000-8000-0000000000a1' AND consumed_at IS NULL AND expires_at > now() RETURNING user_id)
SELECT is((SELECT user_id FROM r), 'bb000000-0000-4000-8000-000000000001'::uuid, 'a member redeems the stamp of another member');
WITH r AS (INSERT INTO public.beers (user_id, event_id, added_by)
    VALUES ('bb000000-0000-4000-8000-000000000001', 'bb000000-0000-4000-8000-0000000000e1', 'bb000000-0000-4000-8000-000000000002') RETURNING *)
SELECT is((SELECT u.name || ' by ' || a.name FROM r JOIN public.users u ON u.id = r.user_id JOIN public.users a ON a.id = r.added_by),
  'tap_b_host by tap_b_member', 'and logs the beer; the answer names both people');
WITH r AS (INSERT INTO public.comments (beer_id, user_id, text)
    VALUES ('bb000000-0000-4000-8000-0000000000b1', 'bb000000-0000-4000-8000-000000000002', 'Prost') RETURNING *)
SELECT is((SELECT r.text || ' by ' || u.name FROM r JOIN public.users u ON u.id = r.user_id), 'Prost by tap_b_member', 'a comment comes back with its author');
SELECT lives_ok($$UPDATE public.comments SET text = 'Prost!' WHERE text = 'Prost' RETURNING id$$, 'it can be edited');
SELECT is((SELECT count(*)::int FROM public.comments WHERE text = 'Prost!'), 1, 'and shows the new text');
SELECT lives_ok($$INSERT INTO public.toasts (wall_id, user_id) VALUES ('bb000000-0000-4000-8000-0000000000f1', 'bb000000-0000-4000-8000-000000000002')$$,
  'a member toasts in the own round');
SELECT throws_ok($$INSERT INTO public.toasts (wall_id, user_id) VALUES ('aa000000-0000-4000-8000-0000000000f1', 'bb000000-0000-4000-8000-000000000002')$$,
  '42501', NULL, 'but not in another group');
SELECT throws_ok($$INSERT INTO public.comments (beer_id, user_id, text) VALUES ('aa000000-0000-4000-8000-0000000000b1', 'bb000000-0000-4000-8000-000000000002', 'hey')$$,
  '42501', NULL, 'nor comments there');
SELECT is(public.report_content('bb000000-0000-4000-8000-000000000002', 'comment', 'aa000000-0000-4000-8000-0000000000c1', 'spam', NULL) ->> 'reason',
  'target_not_found', 'a comment of another group cannot be reported');
SELECT is(public.report_content('bb000000-0000-4000-8000-000000000002', 'profile', 'aa000000-0000-4000-8000-000000000001', 'spam', NULL) ->> 'reason',
  'target_not_found', 'nor a profile');
SELECT is(public.report_content('bb000000-0000-4000-8000-000000000002', 'comment', 'bb000000-0000-4000-8000-0000000000c1', 'spam', NULL) ->> 'ok',
  'true', 'a comment of the own round can');
SELECT is(public.report_content('bb000000-0000-4000-8000-000000000002', 'profile', 'bb000000-0000-4000-8000-000000000001', 'spam', NULL) ->> 'ok',
  'true', 'and a profile of the own round');

-- 7. Closing a round (the round F started) -------------------------------------------------
SELECT pg_temp.act_as('f1000000-0000-4000-8000-000000000001');
CREATE TEMP TABLE tap_f AS SELECT id FROM public.events WHERE name = 'tap_round_f';
WITH r AS (INSERT INTO public.beers (user_id, event_id, added_by)
    SELECT 'ff000000-0000-4000-8000-000000000001', id, 'ff000000-0000-4000-8000-000000000001' FROM tap_f RETURNING *)
SELECT is((SELECT u.name FROM r JOIN public.users u ON u.id = r.user_id), 'tap_fresh_2', 'the host logs a beer and gets it back');
SELECT lives_ok($$INSERT INTO public.wall_of_fame (event_id, winner_id, "total_stängeli")
  SELECT id, 'ff000000-0000-4000-8000-000000000001', 1 FROM tap_f RETURNING id$$, 'closing stores the winner');
SELECT lives_ok($$INSERT INTO public.event_leader_snapshots (event_id, leader_id)
  SELECT id, 'ff000000-0000-4000-8000-000000000001' FROM tap_f RETURNING id$$, 'closing stores the ranking');
WITH r AS (UPDATE public.events SET is_active = false WHERE id = (SELECT id FROM tap_f) RETURNING is_active)
SELECT is((SELECT is_active FROM r), false, 'and ends the round');
SELECT is((SELECT count(*)::int FROM public.wall_of_fame w JOIN tap_f f ON f.id = w.event_id), 1, 'a finished round stays readable');

-- 8. A beer makes a member ---------------------------------------------------------------------
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000003');
SELECT lives_ok($$INSERT INTO public.beers (id, user_id, event_id, added_by) VALUES ('bb000000-0000-4000-8000-0000000000b3',
    'aa000000-0000-4000-8000-000000000003', 'bb000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000003') RETURNING id$$,
  'an own beer in a round joins it');
SELECT is(pg_temp.membership('bb000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000003'), 'member/active', 'as an active member');
SELECT is(pg_temp.self_joined('bb000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000003'), true, 'by the own action');
SELECT is((SELECT count(*)::int FROM public.events WHERE id = 'bb000000-0000-4000-8000-0000000000e1'), 1, 'the round is readable now');
SELECT is(pg_temp.seen('beers', 'event_id', 'bb'), 4, 'with the beers of the others');

-- The host of round A also knows the guest: a beer logged for the guest in a new round.
RESET ROLE;
INSERT INTO public.events (id, name, created_by, is_active, expires_at) VALUES
  ('aa000000-0000-4000-8000-0000000000e2', 'tap_round_a2', 'aa000000-0000-4000-8000-000000000001', true, now() + interval '1 day');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('aa000000-0000-4000-8000-000000000003',
    'aa000000-0000-4000-8000-0000000000e2', 'aa000000-0000-4000-8000-000000000001') RETURNING id$$, 'the host logs a beer for somebody from an earlier round');
SELECT is(pg_temp.membership('aa000000-0000-4000-8000-0000000000e2', 'aa000000-0000-4000-8000-000000000003'), 'member/active', 'who becomes a member');
SELECT is(pg_temp.self_joined('aa000000-0000-4000-8000-0000000000e2', 'aa000000-0000-4000-8000-000000000003'), false, 'but did not join by the own action');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('aa000000-0000-4000-8000-0000000000e2', 'aa000000-0000-4000-8000-000000000002', 'member', 'active') RETURNING id$$, 'the host can add people it knows');

-- Strangers cannot be pulled into a round, not even with their id.
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('aa000000-0000-4000-8000-0000000000e2', 'bb000000-0000-4000-8000-000000000002', 'member', 'active')$$, '42501', NULL, 'a host cannot add a stranger');
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('bb000000-0000-4000-8000-000000000002',
    'aa000000-0000-4000-8000-0000000000e2', 'aa000000-0000-4000-8000-000000000001')$$, '42501', NULL, 'nor log a beer for one');
SELECT throws_ok($$INSERT INTO public.beer_stamps (user_id, event_id, issued_by, expires_at) VALUES ('bb000000-0000-4000-8000-000000000002',
    'aa000000-0000-4000-8000-0000000000e2', 'aa000000-0000-4000-8000-000000000001', now() + interval '1 hour')$$, '42501', NULL, 'nor issue a stamp for one');
SELECT throws_ok($$UPDATE public.event_memberships SET user_id = 'bb000000-0000-4000-8000-000000000002'
  WHERE event_id = 'aa000000-0000-4000-8000-0000000000e2' AND user_id = 'aa000000-0000-4000-8000-000000000002'$$, '42501', NULL, 'nor turn a membership into one of a stranger');
SELECT throws_ok($$UPDATE public.event_memberships SET event_id = 'aa000000-0000-4000-8000-0000000000e2'
  WHERE event_id = 'aa000000-0000-4000-8000-0000000000e1' AND user_id = 'aa000000-0000-4000-8000-000000000001'$$, '42501', NULL, 'nor move a membership to another round');
SELECT is(pg_temp.seen('users', 'id', 'bb'), 0, 'strangers stay unknown');

-- 9. Removed and leaving members ------------------------------------------------------------------
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'removed'
  WHERE event_id = 'aa000000-0000-4000-8000-0000000000e1' AND user_id = 'aa000000-0000-4000-8000-000000000002'$$, 'the host removes a member');
SELECT is(pg_temp.membership('aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000002'), 'member/removed', 'the row stays as removed');
SELECT is((SELECT count(*)::int FROM public.users WHERE id = 'aa000000-0000-4000-8000-000000000002'), 1, 'the round still knows the name');
UPDATE public.event_memberships SET status = 'removed'
 WHERE event_id = 'aa000000-0000-4000-8000-0000000000e2' AND user_id = 'aa000000-0000-4000-8000-000000000002';
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000002');
SELECT is(pg_temp.tables_seen('aa'), 'achievements,beers,event_memberships,users', 'a removed member keeps only own rows');
SELECT is((SELECT string_agg(DISTINCT user_id::text, ',') FROM public.beers), 'aa000000-0000-4000-8000-000000000002', 'own beers');
SELECT is((SELECT string_agg(DISTINCT user_id::text, ',') FROM public.event_memberships), 'aa000000-0000-4000-8000-000000000002', 'own memberships');
SELECT is((SELECT string_agg(id::text, ',') FROM public.users), 'aa000000-0000-4000-8000-000000000002', 'the own profile');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000002', 'member', 'active')
  ON CONFLICT (event_id, user_id) DO NOTHING$$, '42501', NULL, 'scanning the code again does not let a removed member in');
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('aa000000-0000-4000-8000-000000000002',
    'aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000002')$$, '42501', NULL, 'nor does a beer');
SELECT throws_ok($$INSERT INTO public.comments (beer_id, user_id, text) VALUES ('aa000000-0000-4000-8000-0000000000b2',
    'aa000000-0000-4000-8000-000000000002', 'hey')$$, '42501', NULL, 'and the own beer there takes no comment');
SELECT is(public.get_event_member_ids('aa000000-0000-4000-8000-0000000000e1'), ARRAY['aa000000-0000-4000-8000-000000000002']::uuid[],
  'the list of participants is closed as well');
RESET ROLE;
INSERT INTO public.beers (user_id, event_id) VALUES ('aa000000-0000-4000-8000-000000000002', 'aa000000-0000-4000-8000-0000000000e1');
SELECT is(pg_temp.membership('aa000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000002'), 'member/removed',
  'a beer stored by the server does not re-admit either');

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000003');
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'removed'
  WHERE event_id = 'bb000000-0000-4000-8000-0000000000e1' AND user_id = 'aa000000-0000-4000-8000-000000000003'$$, 'a member leaves');
SELECT is(pg_temp.tables_seen('bb'), 'beers', 'and reads only the own beer there');
SELECT pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
SELECT is((SELECT u.name FROM public.beers b LEFT JOIN public.users u ON u.id = b.user_id WHERE b.id = 'bb000000-0000-4000-8000-0000000000b3'),
  'tap_a_guest', 'beers of somebody who left keep their name');
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000003');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status)
  VALUES ('bb000000-0000-4000-8000-0000000000e1', 'aa000000-0000-4000-8000-000000000003', 'member', 'active')
  ON CONFLICT (event_id, user_id) DO NOTHING$$, 'somebody who left can come back');
SELECT is((SELECT count(*)::int FROM public.events WHERE id = 'bb000000-0000-4000-8000-0000000000e1'), 1, 'and reads the round again');

-- 10. Names ---------------------------------------------------------------------------------------------
SELECT pg_temp.act_as('a1000000-0000-4000-8000-000000000001');
SELECT lives_ok($$UPDATE public.users SET name = 'tap_sam' WHERE id = 'aa000000-0000-4000-8000-000000000001'$$, 'a name in one group');
SELECT pg_temp.act_as('b1000000-0000-4000-8000-000000000001');
SELECT lives_ok($$UPDATE public.users SET name = 'tap_sam' WHERE id = 'bb000000-0000-4000-8000-000000000001'$$, 'is free in another one');
SELECT lives_ok($$INSERT INTO public.users (name) VALUES ('tap_sam')$$, 'also for a new profile');

-- 11. Ways around the policies ------------------------------------------------------------------------------
SELECT throws_ok(format('SELECT count(*) FROM api.%I', v), '42501', NULL, 'the api schema is closed: ' || v)
  FROM unnest(ARRAY['users', 'beers', 'events', 'achievements', 'wall_of_fame', 'toasts']) AS v;
RESET ROLE;
-- A deleted row is announced to every subscriber with its key columns, whatever
-- the policies say. The id of a round lets people in, so it must not be a key.
SELECT is((SELECT string_agg(pt.tablename::text, ',') FROM pg_publication_tables pt
     JOIN pg_index i ON i.indrelid = format('%I.%I', pt.schemaname, pt.tablename)::regclass AND (i.indisprimary OR i.indisreplident)
     JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey) AND a.attname = 'event_id'
    WHERE pt.pubname = 'supabase_realtime'), NULL, 'no live update carries the id of a round as its key');
SELECT is((SELECT string_agg(tablename || '.' || policyname, ',') FROM pg_policies
    WHERE schemaname = 'public' AND cmd IN ('SELECT', 'ALL') AND (qual = 'true' OR 'anon' = ANY (roles) OR 'public' = ANY (roles))),
  NULL, 'no table is readable for everybody');

-- 12. The operator moderates -----------------------------------------------------------------------------------
UPDATE tap_tables SET rows_a = pg_temp.seen(t, col, 'aa'), rows_b = pg_temp.seen(t, col, 'bb');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('c1000000-0000-4000-8000-000000000001');
SELECT is(pg_temp.seen(t, col, 'aa') || '/' || pg_temp.seen(t, col, 'bb'), rows_a || '/' || rows_b, 'the operator reads every round: ' || t) FROM tap_tables;

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
