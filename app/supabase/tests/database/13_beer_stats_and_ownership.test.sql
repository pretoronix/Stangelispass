-- Beer triggers, per-event stats, stamps, badges and ownership helpers
-- (migrations 012, 20261219000300-0600, 20261221000200-0400, 20261221000700, 20261221000900).
-- The order of the ranking is tested in 19_rank_by_beers.test.sql.
--
-- Regression guard: 20261221000200 made every event beer INSERT fail with
-- 42702; nothing ran these triggers in a test. Everything is rolled back.

BEGIN;
SELECT plan(47);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', true),
  ('cccccccc-0000-4000-8000-000000000003', true),
  ('dddddddd-0000-4000-8000-000000000004', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'tap_owner',  false, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-0000000000b1', 'tap_member', false, 'bbbbbbbb-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-0000000000c1', 'tap_admin',  true,  'cccccccc-0000-4000-8000-000000000003'),
  ('d0000000-0000-4000-8000-0000000000d1', 'tap_other',  false, 'dddddddd-0000-4000-8000-000000000004');
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'tap_event', 'a0000000-0000-4000-8000-0000000000a1', true);
-- First beer, logged through RLS as a real client ------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.beers (id, user_id, event_id, added_by, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', '2026-06-01 10:00+00')$$,
  'a client can log a beer in an event');
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1'),
  'member/active', 'logging a beer joins the event');
SELECT is((SELECT beer_count || '/' || points || '/' || lead_changes FROM public.event_game_stats WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1'),
  '1/1/0', 'the first beer scores 1 point without a lead bonus');
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e1'),
  'b0000000-0000-4000-8000-0000000000b1'::uuid, 'events.current_leader follows the stats');
SELECT ok(EXISTS (SELECT 1 FROM public.achievements WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1' AND badge_type = 'first_blood'), 'award_achievements grants first_blood');
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'a member cannot log beers for others without a stamp');
SELECT throws_ok($$SELECT public.recompute_event_game_stats_for_user('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'clients cannot call the stats recompute');

-- Takeover, hat trick, deletes --------------------------------------------------
RESET ROLE;
INSERT INTO public.beers (id, user_id, event_id, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000011', 'd0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-01 11:00+00');
INSERT INTO public.beers (id, user_id, event_id, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000012', 'd0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-01 13:00+00');
SELECT is((SELECT beer_count || '/' || points || '/' || lead_changes FROM public.event_game_stats WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1'),
  '2/5/1', 'a real takeover adds the lead bonus once');
SELECT ok(NOT EXISTS (SELECT 1 FROM public.achievements WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1' AND badge_type = 'hat_trick'), 'no hat trick after two beers');
INSERT INTO public.beers (id, user_id, event_id, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000013', 'd0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-03 13:00+00');
SELECT ok(EXISTS (SELECT 1 FROM public.achievements WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1' AND badge_type = 'hat_trick'), 'hat trick ignores elapsed time (ADR 0005)');
DELETE FROM public.beers WHERE id = 'f0000000-0000-4000-8000-000000000013';
SELECT is((SELECT beer_count || '/' || points FROM public.event_game_stats WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1'),
  '2/5', 'deleting a beer recomputes the stats');
DELETE FROM public.beers WHERE user_id = 'd0000000-0000-4000-8000-0000000000d1';
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e1'),
  'b0000000-0000-4000-8000-0000000000b1'::uuid, 'the lead falls back when the leader''s beers are deleted');
DELETE FROM public.beers WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1';
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e1'), NULL, 'no beers, no leader');
SELECT is((SELECT count(*)::int FROM public.event_game_stats WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1'), 0, 'no beers, no stats rows');

-- Points ignore drinking speed (ADR 0010) ----------------------------------------
INSERT INTO public.beers (user_id, event_id, created_at) VALUES
  ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-05 10:00+00'),
  ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-05 10:05+00'),
  ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-05 10:10+00');
SELECT is((SELECT points FROM public.event_game_stats WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1'), 3, 'three quick beers score the same as three slow ones');
INSERT INTO public.beers (id, user_id, event_id, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000021', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', '2026-06-05 10:15+00');
DELETE FROM public.beers WHERE id = 'f0000000-0000-4000-8000-000000000021';
SELECT is((SELECT points FROM public.event_game_stats WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1'), 3, 'the recompute after a delete adds no speed bonus');

SELECT is(public.get_event_member_ids('e0000000-0000-4000-8000-0000000000e1'), ARRAY['b0000000-0000-4000-8000-0000000000b1']::uuid[], 'get_event_member_ids lists participants once');
SELECT is(public.get_event_member_ids(gen_random_uuid()), ARRAY[]::uuid[], 'get_event_member_ids is empty for an unknown event');

-- Stamps: D's stamp redeemed by B ------------------------------------------------
INSERT INTO public.beer_stamps (id, user_id, event_id, issued_by, expires_at) VALUES
  ('50000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', now() + interval '5 minutes');
SET LOCAL ROLE authenticated;
SELECT is(public.has_recent_stamp_redemption('d0000000-0000-4000-8000-0000000000d1'), false, 'no redemption yet');
SELECT is(public.can_log_beer_via_stamp('d0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1'), false, 'an unredeemed stamp gives no right to log');
UPDATE public.beer_stamps SET consumed_by = 'b0000000-0000-4000-8000-0000000000b1', consumed_at = '2000-01-01' WHERE id = '50000000-0000-4000-8000-000000000001';
SELECT is((SELECT consumed_at FROM public.beer_stamps WHERE id = '50000000-0000-4000-8000-000000000001'), now(), 'redemption time comes from the server clock');
SELECT is(public.has_recent_stamp_redemption('d0000000-0000-4000-8000-0000000000d1'), true, 'the redemption is visible to the redeemer');
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('d0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1')$$, 'a redeemed stamp allows one beer');
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('d0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1')$$, '42501', NULL, 'one stamp is one beer');

-- Privilege columns, codes, hand-over ----------------------------------------------
UPDATE public.users SET is_admin = true, lifetime_pass = true, free_event_credits = 99, name = 'renamed' WHERE id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT name || '/' || is_admin || '/' || lifetime_pass || '/' || (free_event_credits = 99) FROM public.users WHERE id = 'b0000000-0000-4000-8000-0000000000b1'),
  'renamed/false/false/false', 'clients can rename but not promote themselves');
SELECT is(public.owns_admin_profile('b0000000-0000-4000-8000-0000000000b1'), false, 'owns_admin_profile is false for a plain profile');
SELECT is((SELECT count(*)::int FROM public.list_promo_codes('c0000000-0000-4000-8000-0000000000c1')), 0, 'promo codes stay hidden from non-admins');
SELECT is((SELECT count(*)::int FROM public.list_lifetime_pass_codes('c0000000-0000-4000-8000-0000000000c1')), 0, 'lifetime codes stay hidden from non-admins');
SELECT throws_ok($$SELECT public.release_profile('d0000000-0000-4000-8000-0000000000d1')$$, '42501', NULL, 'a foreign profile cannot be released');
SELECT is(public.release_profile('b0000000-0000-4000-8000-0000000000b1') ->> 'ok', 'true', 'the owner can release a profile');
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is(public.claim_profile('b0000000-0000-4000-8000-0000000000b1') ->> 'claimed', 'true', 'the next device can claim the released profile');
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is(public.owns_admin_profile('c0000000-0000-4000-8000-0000000000c1'), true, 'owns_admin_profile is true for the admin');

-- Notification scheduling: silent no-op without secrets ----------------------------
SELECT throws_ok($$SELECT * FROM public.process_notifications_config()$$, '42501', NULL, 'clients cannot read the service key config');
SELECT throws_ok($$SELECT public.invoke_process_notifications()$$, '42501', NULL, 'clients cannot trigger the processor');
RESET ROLE;
SELECT is(public.invoke_process_notifications(), NULL, 'without configured secrets nothing is called');
SELECT lives_ok($$INSERT INTO public.notifications (target_user, event_id, payload) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', '{}')$$, 'queueing works without configured secrets');
SELECT ok(EXISTS (
  SELECT 1 FROM pg_trigger
   WHERE tgrelid = 'public.notifications'::regclass
     AND tgname = 'on_notification_insert'
     AND NOT tgisinternal
), 'on_notification_insert trigger is attached');

-- comments.updated_at --------------------------------------------------------------
INSERT INTO public.comments (id, beer_id, user_id, text, updated_at)
  SELECT '90000000-0000-4000-8000-000000000001', id, user_id, 'old', '2000-01-01' FROM public.beers LIMIT 1;
UPDATE public.comments SET text = 'new' WHERE id = '90000000-0000-4000-8000-000000000001';
SELECT is((SELECT updated_at FROM public.comments WHERE id = '90000000-0000-4000-8000-000000000001'), now(), 'editing a comment bumps updated_at');

-- Correcting standings that still contain the former speed bonus --------------------
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e0000000-0000-4000-8000-0000000000e2', 'tap_bonus', 'a0000000-0000-4000-8000-0000000000a1', true),
  ('e0000000-0000-4000-8000-0000000000e3', 'tap_empty', 'a0000000-0000-4000-8000-0000000000a1', true);
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('c0000000-0000-4000-8000-0000000000c1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 10:00+00');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('d0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 11:00+00');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('d0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 12:00+00');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 13:00+00');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 13:05+00');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 13:10+00');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 13:15+00');
-- Owner: 4 quick beers, the lead bonus and 2 old bonus points. The stored leader is stale.
UPDATE public.event_game_stats SET points = 9 WHERE event_id = 'e0000000-0000-4000-8000-0000000000e2' AND user_id = 'a0000000-0000-4000-8000-0000000000a1';
UPDATE public.event_leader_state SET user_id = 'd0000000-0000-4000-8000-0000000000d1', beer_count = 2 WHERE event_id = 'e0000000-0000-4000-8000-0000000000e2';
UPDATE public.events SET current_leader = 'd0000000-0000-4000-8000-0000000000d1' WHERE id = 'e0000000-0000-4000-8000-0000000000e2';
CREATE TEMP TABLE notifications_before AS SELECT count(*) AS n FROM public.notifications;
SELECT is(public.remove_speed_bonus_from_standings(), 1, 'only the row with a speed bonus is corrected');
SELECT is((SELECT string_agg(u.name || '=' || s.points || '/' || s.lead_changes, ',' ORDER BY u.name)
             FROM public.event_game_stats s JOIN public.users u ON u.id = s.user_id WHERE s.event_id = 'e0000000-0000-4000-8000-0000000000e2'),
  'tap_admin=1/0,tap_other=5/1,tap_owner=7/1', 'beer points and the lead bonus stay');
SELECT is((SELECT user_id || '/' || beer_count FROM public.event_leader_state WHERE event_id = 'e0000000-0000-4000-8000-0000000000e2'),
  'a0000000-0000-4000-8000-0000000000a1/4', 'the correction leaves the most beers in the lead');
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e2'), 'a0000000-0000-4000-8000-0000000000a1'::uuid, 'events.current_leader follows the leader state');
SELECT is((SELECT count(*) FROM public.notifications), (SELECT n FROM notifications_before), 'the correction queues no notification');
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e3'), NULL, 'an event without beers stays without a leader');
SELECT is(public.remove_speed_bonus_from_standings(), 0, 'running the correction again changes nothing');
INSERT INTO public.beers (user_id, event_id, created_at) VALUES ('d0000000-0000-4000-8000-0000000000d1', 'e0000000-0000-4000-8000-0000000000e2', '2026-06-06 14:00+00');
SELECT is((SELECT points || '/' || lead_changes FROM public.event_game_stats WHERE event_id = 'e0000000-0000-4000-8000-0000000000e2' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'),
  '6/1', 'the next beer after the correction is no takeover');
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.remove_speed_bonus_from_standings()$$, '42501', NULL, 'clients cannot run the correction');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
