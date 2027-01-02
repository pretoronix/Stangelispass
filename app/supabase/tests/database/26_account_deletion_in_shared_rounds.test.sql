-- Deleting an account in rounds shared with others (migration 20261231001200).
--
-- Fixtures: U deletes the account. A is an admin and M, N are members of some
-- rounds, L has no login, V is a viewer. Everything is rolled back.

BEGIN;
SELECT plan(35);

INSERT INTO auth.users (id, is_anonymous)
  SELECT ('a7000000-0000-4000-8000-00000000000' || n)::uuid, true FROM generate_series(1, 6) n;
INSERT INTO public.users (id, name, owner_auth_id) VALUES
  ('b7000000-0000-4000-8000-000000000001', 'tap_leaving', 'a7000000-0000-4000-8000-000000000001'),
  ('b7000000-0000-4000-8000-000000000002', 'tap_admin',   'a7000000-0000-4000-8000-000000000002'),
  ('b7000000-0000-4000-8000-000000000003', 'tap_member',  'a7000000-0000-4000-8000-000000000003'),
  ('b7000000-0000-4000-8000-000000000004', 'tap_nina',    'a7000000-0000-4000-8000-000000000004'),
  ('b7000000-0000-4000-8000-000000000005', 'tap_viewer',  'a7000000-0000-4000-8000-000000000005'),
  ('b7000000-0000-4000-8000-000000000006', 'tap_nologin', NULL);

CREATE FUNCTION pg_temp.person(p_nr INT) RETURNS UUID LANGUAGE sql AS $$
  SELECT ('b7000000-0000-4000-8000-00000000000' || p_nr)::uuid
$$;
CREATE FUNCTION pg_temp.round(p_nr INT) RETURNS UUID LANGUAGE sql AS $$
  SELECT ('e7000000-0000-4000-8000-00000000000' || p_nr)::uuid
$$;
CREATE FUNCTION pg_temp.act_as(p_person INT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"a7000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_person), true)
$$;
-- "name of the owner / everybody with their role"
CREATE FUNCTION pg_temp.people(p_round INT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT COALESCE((SELECT u.name FROM public.events e JOIN public.users u ON u.id = e.created_by WHERE e.id = pg_temp.round(p_round)), 'nobody')
      || ' / ' || COALESCE((SELECT string_agg(u.name || ' ' || m.role, ', ' ORDER BY u.id) FROM public.event_memberships m
           JOIN public.users u ON u.id = m.user_id WHERE m.event_id = pg_temp.round(p_round)), '')
$$;
CREATE FUNCTION pg_temp.wall(p_round INT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT string_agg(u.name || ' ' || w."total_stängeli", ',') FROM public.wall_of_fame w JOIN public.users u ON u.id = w.winner_id
   WHERE w.event_id = pg_temp.round(p_round)
$$;

-- Rounds 1-6 are started by U, 7 and 8 by M, 9 by L.
INSERT INTO public.events (id, name, created_by, is_active)
  SELECT pg_temp.round(n), 'tap_round_' || n, pg_temp.person(CASE WHEN n < 7 THEN 1 WHEN n < 9 THEN 3 ELSE 6 END), true
    FROM generate_series(1, 9) n;
INSERT INTO public.event_memberships (event_id, user_id, role, status, joined_at) VALUES
  -- 1: the admin follows, although a member has been there longer
  (pg_temp.round(1), pg_temp.person(3), 'member', 'active', '2026-07-01 12:00+02'),
  (pg_temp.round(1), pg_temp.person(2), 'admin',  'active', '2026-07-01 13:00+02'),
  -- 2: no admin, the longest-standing member follows
  (pg_temp.round(2), pg_temp.person(3), 'member', 'active', '2026-07-01 14:00+02'),
  (pg_temp.round(2), pg_temp.person(4), 'member', 'active', '2026-07-01 13:00+02'),
  -- 3: whoever was removed, only watches or has no login does not follow
  (pg_temp.round(3), pg_temp.person(3), 'admin',  'removed', '2026-07-01 12:00+02'),
  (pg_temp.round(3), pg_temp.person(5), 'viewer', 'active', '2026-07-01 12:00+02'),
  (pg_temp.round(3), pg_temp.person(6), 'member', 'active', '2026-07-01 12:00+02'),
  (pg_temp.round(3), pg_temp.person(4), 'member', 'active', '2026-07-01 15:00+02'),
  -- 5: others with drinks
  (pg_temp.round(5), pg_temp.person(3), 'member', 'active', '2026-07-01 12:00+02'),
  -- 6: another owner is there already
  (pg_temp.round(6), pg_temp.person(3), 'admin',  'active', '2026-07-01 12:00+02'),
  (pg_temp.round(6), pg_temp.person(4), 'owner',  'active', '2026-07-01 13:00+02'),
  -- 7: U is admin, 8: U is member, 9: U is the only organizer with a login
  (pg_temp.round(7), pg_temp.person(1), 'admin',  'active', '2026-07-01 12:00+02'),
  (pg_temp.round(7), pg_temp.person(4), 'member', 'active', '2026-07-01 12:00+02'),
  (pg_temp.round(8), pg_temp.person(1), 'member', 'active', '2026-07-01 12:00+02'),
  (pg_temp.round(9), pg_temp.person(1), 'admin',  'active', '2026-07-01 12:00+02'),
  (pg_temp.round(9), pg_temp.person(4), 'member', 'active', '2026-07-01 12:00+02');

-- U leads rounds 1 and 5 and is alone in 4; M leads 8.
INSERT INTO public.beers (user_id, event_id, added_by)
  SELECT pg_temp.person(u), pg_temp.round(r), pg_temp.person(u)
    FROM (VALUES (1, 1), (1, 1), (1, 1), (3, 1), (3, 1), (2, 1), (1, 4), (1, 5), (1, 5), (3, 5), (3, 8), (3, 8), (1, 8)) d(u, r);
INSERT INTO public.wall_of_fame (event_id, winner_id, "total_stängeli") VALUES
  (pg_temp.round(1), pg_temp.person(1), 3), (pg_temp.round(4), pg_temp.person(1), 1),
  (pg_temp.round(8), pg_temp.person(3), 2), (pg_temp.round(2), pg_temp.person(1), 1);
UPDATE public.events SET is_active = false WHERE id IN (pg_temp.round(1), pg_temp.round(2), pg_temp.round(4), pg_temp.round(8));
INSERT INTO public.toasts (wall_id, user_id)
  SELECT id, pg_temp.person(4) FROM public.wall_of_fame WHERE event_id = pg_temp.round(1);

INSERT INTO public.event_moments (event_id, user_id, storage_path, created_at) VALUES
  (pg_temp.round(1), pg_temp.person(1), 'one.jpg',    '2026-07-01 12:00+02'),
  (pg_temp.round(3), pg_temp.person(1), 'two.jpg',    '2026-07-01 13:00+02'),
  (pg_temp.round(1), pg_temp.person(3), 'others.jpg', '2026-07-01 13:00+02');
UPDATE public.event_memberships SET status = 'removed' WHERE event_id = pg_temp.round(8) AND user_id = pg_temp.person(1);
INSERT INTO public.event_moments (event_id, user_id, storage_path, created_at) VALUES
  (pg_temp.round(8), pg_temp.person(1), 'removed.jpg', '2026-07-01 14:00+02');

INSERT INTO public.event_leader_snapshots (event_id, leader_id, leaderboard) VALUES
  (pg_temp.round(8), pg_temp.person(3), jsonb_build_array(
    jsonb_build_object('user_id', pg_temp.person(3), 'name', 'tap_member', 'beer_count', 2),
    jsonb_build_object('user_id', pg_temp.person(1), 'name', 'tap_leaving', 'beer_count', 1),
    jsonb_build_object('user_id', pg_temp.person(4), 'name', 'tap_nina', 'beer_count', 0))),
  (pg_temp.round(5), pg_temp.person(3), jsonb_build_array(
    jsonb_build_object('user_id', pg_temp.person(3), 'name', 'tap_member', 'beer_count', 1))),
  (pg_temp.round(5), pg_temp.person(3), NULL);

INSERT INTO public.event_polls (id, event_id, created_by, question, options) VALUES
  ('c7000000-0000-4000-8000-000000000001', pg_temp.round(1), pg_temp.person(1), 'of the leaving', '["a","b"]'),
  ('c7000000-0000-4000-8000-000000000003', pg_temp.round(1), pg_temp.person(3), 'of the member',  '["a","b"]');
INSERT INTO public.notifications (event_id, target_user, payload, processed) VALUES
  (pg_temp.round(1), pg_temp.person(3), jsonb_build_object('type', 'admin_broadcast', 'sender_id', pg_temp.person(1), 'body', 'tap_leaving says hi'), true),
  (pg_temp.round(1), pg_temp.person(3), '{"type":"event_poll","poll_id":"c7000000-0000-4000-8000-000000000001","title":"New Poll from tap_leaving"}', true),
  (pg_temp.round(1), pg_temp.person(1), '{"type":"event_poll","poll_id":"c7000000-0000-4000-8000-000000000003","title":"to the leaving"}', true),
  (pg_temp.round(1), pg_temp.person(4), '{"type":"event_poll","poll_id":"c7000000-0000-4000-8000-000000000003","title":"kept poll"}', true),
  (pg_temp.round(1), pg_temp.person(4), jsonb_build_object('type', 'admin_broadcast', 'sender_id', pg_temp.person(2), 'title', 'kept message'), true),
  (pg_temp.round(1), pg_temp.person(4), NULL, true);

-- 1. The account goes ---------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
SELECT throws_ok($$SELECT public.delete_user_account(pg_temp.person(1))$$, '42501', NULL, 'nobody deletes the account of another');
SELECT pg_temp.act_as(1);
CREATE TEMP TABLE tap_result AS SELECT public.delete_user_account(pg_temp.person(1)) AS r;
SELECT is((SELECT r ->> 'ok' FROM tap_result), 'true', 'the account is deleted');
SELECT is((SELECT r -> 'moment_paths' FROM tap_result), '["one.jpg", "two.jpg", "removed.jpg"]'::jsonb,
  'the paths of all own photos are returned, also of rounds left before');
SELECT is(public.delete_user_account(pg_temp.person(1)), '{"ok": true, "reason": "already_deleted"}'::jsonb, 'doing it again is fine');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.users WHERE id = pg_temp.person(1)), 0, 'the profile is gone');
SELECT is((SELECT count(*)::int FROM public.beers WHERE event_id::text LIKE 'e7000000-%'), 6, 'so are its drinks, those of others stay');

-- 2. Saved standings and messages -----------------------------------------------------------
SELECT is((SELECT string_agg(e ->> 'name', ',' ORDER BY nr) FROM public.event_leader_snapshots s,
    jsonb_array_elements(s.leaderboard) WITH ORDINALITY x(e, nr) WHERE s.event_id = pg_temp.round(8)),
  'tap_member,tap_nina', 'saved standings lose the person and keep the order');
SELECT is((SELECT count(*)::int FROM public.event_leader_snapshots WHERE event_id = pg_temp.round(5)), 2, 'other standings stay');
SELECT is((SELECT string_agg(COALESCE(payload ->> 'title', '-'), ',' ORDER BY payload ->> 'title') FROM public.notifications WHERE event_id = pg_temp.round(1)),
  'kept message,kept poll,-', 'messages from, about polls of and to the person are gone, others stay');

-- 3. Somebody follows as owner ----------------------------------------------------------------
SELECT is(pg_temp.people(1), 'tap_admin / tap_admin owner, tap_member member', 'the admin follows');
SELECT is(pg_temp.people(2), 'tap_nina / tap_member member, tap_nina owner', 'otherwise the longest-standing member');
SELECT is(pg_temp.people(3), 'tap_nina / tap_member admin, tap_nina owner, tap_viewer viewer, tap_nologin member',
  'but nobody who was removed, only watches or has no login');
SELECT is(pg_temp.people(4), 'nobody / ', 'a round without anyone else stays without an owner');
SELECT is(pg_temp.people(6), 'tap_nina / tap_member admin, tap_nina owner', 'a second owner comes before an admin');
SELECT is(pg_temp.people(7), 'tap_member / tap_member owner, tap_nina member', 'an admin who leaves is not replaced while the owner is there');
SELECT is(pg_temp.people(8), 'tap_member / tap_member owner', 'nor is a member');
SELECT is(pg_temp.people(9), 'tap_nina / tap_nina owner, tap_nologin owner', 'the last organizer with a login is replaced');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(4);
SELECT is(public.can_manage_event(pg_temp.round(2)), true, 'the new owner manages the round');
SELECT is(public.close_round(pg_temp.round(9)) ->> 'closed', 'true', 'and can end it');
SELECT is(public.can_manage_event(pg_temp.round(1)), false, 'but no other round');
RESET ROLE;

-- 4. Champions -----------------------------------------------------------------------------------
SELECT is(pg_temp.wall(1), 'tap_member 2', 'the next in the ranking is the champion');
SELECT is((SELECT count(*)::int FROM public.toasts t JOIN public.wall_of_fame w ON w.id = t.wall_id WHERE w.event_id = pg_temp.round(1)), 1, 'the toasts stay');
SELECT is(pg_temp.wall(4), NULL, 'a round of the person alone has no champion');
SELECT is((SELECT count(*)::int FROM public.events WHERE id = pg_temp.round(4)), 1, 'the round itself stays');
SELECT is(pg_temp.wall(2), NULL, 'nor has a round without drinks');
SELECT is(pg_temp.wall(8), 'tap_member 2', 'another champion stays');
SELECT is((SELECT current_leader FROM public.events WHERE id = pg_temp.round(5)), pg_temp.person(3), 'open rounds get the next leader');
SELECT is((SELECT count(*)::int FROM public.event_leader_state WHERE user_id = pg_temp.person(1)), 0, 'no ranking names the person');
SELECT is((SELECT count(*)::int FROM public.event_game_stats WHERE user_id = pg_temp.person(1)), 0, 'no statistics either');

-- 5. The others can leave as well -----------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
SELECT is(public.delete_user_account(pg_temp.person(3)) -> 'moment_paths', '["others.jpg"]'::jsonb, 'the champion deletes the account');
RESET ROLE;
SELECT is(pg_temp.wall(1), 'tap_admin 1', 'the next one follows');
SELECT is(pg_temp.wall(8), NULL, 'or nobody');
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(5);
SELECT is(public.delete_user_account(pg_temp.person(5)), '{"ok": true, "moment_paths": []}'::jsonb, 'without photos the list is empty');
SELECT pg_temp.act_as(4);
SELECT is(public.delete_user_account(pg_temp.person(4)) ->> 'ok', 'true', 'an owner by succession can leave');
RESET ROLE;
SELECT is(pg_temp.people(2), 'nobody / ', 'and the last one leaves an empty round');

SELECT * FROM finish();
ROLLBACK;
