-- Launch hardening regression tests (migrations 20261224000100 through 20261224000400;
-- who may start a round: 20261224000500).
-- Everything is rolled back.

BEGIN;
SELECT plan(51);

-- Fixtures --------------------------------------------------------------------
INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', true),
  ('cccccccc-0000-4000-8000-000000000003', true),
  ('dddddddd-0000-4000-8000-000000000004', true),
  ('eeeeeeee-0000-4000-8000-000000000005', true);

INSERT INTO public.users (id, name, is_admin, owner_auth_id, free_event_credits, notification_prefs) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'lh_owner',        false, 'aaaaaaaa-0000-4000-8000-000000000001', 1, NULL),
  ('b0000000-0000-4000-8000-0000000000b1', 'lh_member',       false, 'bbbbbbbb-0000-4000-8000-000000000002', 1, '{"admin_broadcasts": "yes"}'),
  ('c0000000-0000-4000-8000-0000000000c1', 'lh_admin_owned',  true,  'cccccccc-0000-4000-8000-000000000003', 1, NULL),
  ('c0000000-0000-4000-8000-0000000000c2', 'lh_admin_legacy', true,  NULL,                                   1, NULL),
  ('d0000000-0000-4000-8000-0000000000d1', 'lh_other',        false, 'dddddddd-0000-4000-8000-000000000004', 1, NULL),
  ('d0000000-0000-4000-8000-0000000000d2', 'lh_legacy',       false, NULL,                                   1, NULL),
  ('e0000000-0000-4000-8000-0000000000e5', 'lh_blocked',      false, 'eeeeeeee-0000-4000-8000-000000000005', 1, NULL);

INSERT INTO public.events (id, name, created_by, is_active, expires_at, start_request_id) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'lh_event',   'a0000000-0000-4000-8000-0000000000a1', true, now() + interval '1 day', '10000000-0000-4000-8000-000000000099'),
  ('e0000000-0000-4000-8000-000000000002', 'lh_expired', 'a0000000-0000-4000-8000-0000000000a1', true, now() - interval '1 minute', NULL),
  ('e0000000-0000-4000-8000-000000000003', 'lh_stats',   'a0000000-0000-4000-8000-0000000000a1', true, now() + interval '1 day', NULL);

INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000e5', 'member', 'active'),
  ('e0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-0000000000d1', 'admin',  'active');

INSERT INTO public.event_self_joins (event_id, user_id) VALUES
  ('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1'),
  ('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1'),
  ('e0000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-0000000000e5')
ON CONFLICT DO NOTHING;

INSERT INTO public.user_blocks (owner_auth_id, blocked_user_id) VALUES
  ('eeeeeeee-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-0000000000a1');

INSERT INTO public.promo_codes (code, type, credits, active, redeemed_by, redeemed_at) VALUES
  ('LH_REUSED',   'event_day', 1, true,  NULL, now() - interval '1 day'),
  ('LH_INACTIVE', 'event_day', 1, false, NULL, NULL),
  ('LH_VALID',    'event_day', 1, true,  NULL, NULL);

-- 1. claim_profile admin guard ------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.claim_profile('c0000000-0000-4000-8000-0000000000c2')$$,
  '42501', NULL, 'an unowned admin profile cannot be claimed');
RESET ROLE;
SELECT is((SELECT owner_auth_id FROM public.users WHERE id = 'c0000000-0000-4000-8000-0000000000c2'),
  NULL, 'the unowned admin profile stays unclaimed');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is(public.claim_profile('d0000000-0000-4000-8000-0000000000d2') ->> 'claimed',
  'true', 'an unowned regular profile can still be claimed');
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is(public.claim_profile('c0000000-0000-4000-8000-0000000000c1') ->> 'claimed',
  'false', 'an admin identity re-claiming its own admin profile is a no-op');

-- 2. beers.created_at server clock & beer_stamps rollback guard ---------------
RESET ROLE;
INSERT INTO public.beer_stamps (id, user_id, event_id, issued_by, expires_at) VALUES
  ('50000000-0000-4000-8000-000000000011', 'a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', now() + interval '10 minutes');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
INSERT INTO public.beers (id, user_id, event_id, added_by, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000091', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', '2000-01-01 00:00+00');
SELECT is((SELECT created_at FROM public.beers WHERE id = 'f0000000-0000-4000-8000-000000000091'),
  now(), 'client-supplied beer timestamp is replaced with server time');

UPDATE public.beer_stamps
   SET consumed_by = 'b0000000-0000-4000-8000-0000000000b1'
 WHERE id = '50000000-0000-4000-8000-000000000011';
SELECT lives_ok($$UPDATE public.beer_stamps SET consumed_by = NULL WHERE id = '50000000-0000-4000-8000-000000000011'$$,
  'a redeemed stamp can be rolled back before its beer is logged');
SELECT is((SELECT consumed_at FROM public.beer_stamps WHERE id = '50000000-0000-4000-8000-000000000011'),
  NULL, 'rolling back a stamp clears consumed_at');

UPDATE public.beer_stamps
   SET consumed_by = 'b0000000-0000-4000-8000-0000000000b1'
 WHERE id = '50000000-0000-4000-8000-000000000011';
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1')$$,
  'peer logging succeeds with the redeemed stamp');
SELECT throws_ok($$UPDATE public.beer_stamps SET consumed_by = NULL WHERE id = '50000000-0000-4000-8000-000000000011'$$,
  '42501', NULL, 'a redeemed stamp cannot be rolled back after its beer is logged');

-- 3. redeem_promo_code checks -------------------------------------------------
SELECT is(public.redeem_promo_code('LH_REUSED', 'b0000000-0000-4000-8000-0000000000b1') ->> 'reason',
  'already_redeemed', 'a code with redeemed_at set cannot be redeemed again');
SELECT is(public.redeem_promo_code('LH_INACTIVE', 'b0000000-0000-4000-8000-0000000000b1') ->> 'reason',
  'inactive', 'an inactive promo code is rejected');
SELECT is(public.redeem_promo_code('LH_VALID', 'b0000000-0000-4000-8000-0000000000b1') ->> 'ok',
  'true', 'an active unredeemed promo code succeeds');

-- 4. create_event_moment storage path validation ------------------------------
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000002/p.jpg', NULL)$$,
  '22023', NULL, 'moment path for another event is rejected');
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001/../p.jpg', NULL)$$,
  '22023', NULL, 'moment path traversal is rejected');
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001//p.jpg', NULL)$$,
  '22023', NULL, 'moment path with double slash is rejected');
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001/p.svg', NULL)$$,
  '22023', NULL, 'moment path with disallowed extension is rejected');
SELECT lives_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001/ok.png', 'nice')$$,
  'valid moment path succeeds without a storage.objects row');

-- 5. Stats recompute on delete removes stale takeover bonus -------------------
RESET ROLE;
INSERT INTO public.beers (id, user_id, event_id, created_at) VALUES
  ('f0000000-0000-4000-8000-000000000051', 'a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000003', '2026-06-01 10:00+00'),
  ('f0000000-0000-4000-8000-000000000052', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000003', '2026-06-01 10:10+00'),
  ('f0000000-0000-4000-8000-000000000053', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000003', '2026-06-01 10:20+00');
SELECT is((SELECT beer_count || '/' || points || '/' || lead_changes FROM public.event_game_stats WHERE event_id = 'e0000000-0000-4000-8000-000000000003' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'),
  '2/5/1', 'challenger receives takeover bonus after taking the lead');
DELETE FROM public.beers WHERE id = 'f0000000-0000-4000-8000-000000000053';
SELECT is((SELECT beer_count || '/' || points || '/' || lead_changes FROM public.event_game_stats WHERE event_id = 'e0000000-0000-4000-8000-000000000003' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'),
  '1/1/0', 'deleting the takeover beer removes the takeover bonus');
SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-000000000003'),
  'a0000000-0000-4000-8000-0000000000a1'::uuid, 'leader reverts to the original leader after recompute');

-- 6. Poll/broadcast safe notification_prefs & bidirectional blocks ------------
DELETE FROM public.notifications;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'Drinks?', '["yes","no"]')$$,
  'poll creation handles non-boolean notification preferences');
RESET ROLE;
SELECT is((SELECT string_agg(u.name, ',' ORDER BY u.name) FROM public.notifications n JOIN public.users u ON u.id = n.target_user),
  'lh_member', 'poll push includes non-boolean pref member and excludes blocked pair');
DELETE FROM public.notifications;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is(public.enqueue_event_notifications('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001', 'admin_broadcast',
    ARRAY['b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e5']::uuid[],
    '{"title":"Hi","body":"Cheers"}'::jsonb),
  1, 'admin_broadcast excludes blocked pair in either direction');

-- 7. UGC text filters ---------------------------------------------------------
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'fuck?', '["yes","no"]')$$,
  '22023', NULL, 'objectionable poll question is rejected');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'Ok?', '["yes","fuck"]')$$,
  '22023', NULL, 'objectionable poll option is rejected');
SELECT throws_ok($$SELECT public.add_event_vip_quote('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'total asshole')$$,
  '22023', NULL, 'objectionable VIP quote is rejected');
SELECT throws_ok($$SELECT public.set_event_vip('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1', 'dickhead')$$,
  '22023', NULL, 'objectionable VIP title is rejected');
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001/c.jpg', 'arschloch')$$,
  '22023', NULL, 'objectionable moment caption is rejected');
SELECT throws_ok($$SELECT public.enqueue_event_notifications('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-000000000001', 'admin_broadcast', ARRAY['b0000000-0000-4000-8000-0000000000b1']::uuid[], '{"title":"fuck","body":"ok"}'::jsonb)$$,
  '22023', NULL, 'objectionable notification title is rejected');
SELECT throws_ok($$UPDATE public.users SET name = 'arschloch' WHERE id = 'a0000000-0000-4000-8000-0000000000a1'$$,
  '22023', NULL, 'objectionable profile name is rejected');
SELECT throws_ok($$UPDATE public.events SET name = 'fuck party' WHERE id = 'e0000000-0000-4000-8000-000000000001'$$,
  '22023', NULL, 'objectionable event name is rejected');

-- 8. events immutable columns & beer_price upper bound ------------------------
SELECT throws_ok($$UPDATE public.events SET created_by = 'b0000000-0000-4000-8000-0000000000b1' WHERE id = 'e0000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'clients cannot modify events.created_by');
SELECT throws_ok($$UPDATE public.events SET start_request_id = gen_random_uuid() WHERE id = 'e0000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'clients cannot modify events.start_request_id');
SELECT throws_ok($$UPDATE public.events SET beer_price = 1000.01 WHERE id = 'e0000000-0000-4000-8000-000000000001'$$,
  '23514', NULL, 'events.beer_price over 1000 is rejected');

-- 9. vote_event_poll NULL option_index ----------------------------------------
SELECT throws_ok($$SELECT public.vote_event_poll((SELECT id FROM public.event_polls LIMIT 1), 'a0000000-0000-4000-8000-0000000000a1', NULL)$$,
  '22023', NULL, 'vote_event_poll rejects NULL option_index with 22023');

-- 10. start_round, report_content scoping, set_event_vip --------
SELECT throws_ok($$SELECT public.set_event_vip('e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', 'd0000000-0000-4000-8000-0000000000d1', 'VIP')$$,
  '22023', NULL, 'set_event_vip rejects a user who is not an active member');

SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is(public.start_round('d0000000-0000-4000-8000-0000000000d1', 'Round', 'day', gen_random_uuid()) ->> 'used',
  'free', 'a role in an expired round does not matter for starting an own one');
SELECT is(public.report_content('d0000000-0000-4000-8000-0000000000d1', 'moment', (SELECT id FROM public.event_moments LIMIT 1), 'spam', NULL) ->> 'reason',
  'target_not_found', 'outsider cannot report a moment from an inaccessible event');

-- 11. Membership guard & removed member restrictions --------------------------
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$UPDATE public.event_memberships SET event_id = 'e0000000-0000-4000-8000-000000000003' WHERE event_id = 'e0000000-0000-4000-8000-000000000001' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'$$,
  '42501', NULL, 'non-manager cannot change membership event_id');
SELECT lives_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1', 'Later?', '["a","b"]')$$,
  'member creates a poll before removal');

RESET ROLE;
CREATE TEMP TABLE lh_poll_id AS
  SELECT id FROM public.event_polls WHERE question = 'Later?' LIMIT 1;
GRANT SELECT ON lh_poll_id TO authenticated;
UPDATE public.event_memberships
   SET status = 'removed'
 WHERE event_id = 'e0000000-0000-4000-8000-000000000001'
   AND user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT count(*)::int FROM public.event_self_joins WHERE event_id = 'e0000000-0000-4000-8000-000000000001' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'),
  0, 'setting membership status to removed deletes event_self_joins');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001', 'b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'removed member cannot insert a beer in that event');
SELECT throws_ok($$INSERT INTO public.comments (beer_id, user_id, text) VALUES ('f0000000-0000-4000-8000-000000000091', 'b0000000-0000-4000-8000-0000000000b1', 'back')$$,
  '42501', NULL, 'removed member cannot comment on a beer in that event');
SELECT throws_ok($$SELECT public.close_event_poll((SELECT id FROM lh_poll_id), 'b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'removed poll creator cannot close their poll');

SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'event owner cannot insert a beer targeting a removed member');

-- 12. claim_pending_notifications & schema constraints ------------------------
RESET ROLE;
DELETE FROM public.notifications;
INSERT INTO public.notifications (id, event_id, target_user, payload, processed, claimed_at) VALUES
  ('91000000-0000-4000-8000-000000000001', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', '{}', false, NULL),
  ('91000000-0000-4000-8000-000000000002', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', '{}', false, now() - interval '6 minutes'),
  ('91000000-0000-4000-8000-000000000003', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', '{}', false, now() - interval '1 minute'),
  ('91000000-0000-4000-8000-000000000004', 'e0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-0000000000a1', '{}', true,  NULL);

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok($$SELECT * FROM public.claim_pending_notifications(10)$$,
  '42501', NULL, 'anon cannot call claim_pending_notifications');

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT throws_ok($$SELECT * FROM public.claim_pending_notifications(10)$$,
  '42501', NULL, 'authenticated cannot call claim_pending_notifications');

RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT is((SELECT string_agg(id::text, ',' ORDER BY id) FROM public.claim_pending_notifications(10)),
  '91000000-0000-4000-8000-000000000001,91000000-0000-4000-8000-000000000002',
  'service_role claims unclaimed and stale notifications only');
SELECT is((SELECT count(*)::int FROM public.claim_pending_notifications(10)),
  0, 'claimed notifications are not returned again immediately');

RESET ROLE;
DELETE FROM public.events WHERE id = 'e0000000-0000-4000-8000-000000000001';
SELECT is((SELECT count(*)::int FROM public.notifications WHERE event_id = 'e0000000-0000-4000-8000-000000000001'),
  0, 'deleting an event cascades to its notifications');
SELECT throws_ok($$INSERT INTO public.device_tokens (user_id, token) VALUES (NULL, 'tok-null')$$,
  '23502', NULL, 'device_tokens.user_id rejects NULL');

SELECT * FROM finish();
ROLLBACK;
