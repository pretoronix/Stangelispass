-- Event UGC RPCs: polls, VIP spotlight, moments, plus the access helpers
-- (migrations 20261220000100-0500, 20261221000100, 20261221000600, 20261221000800).
--
-- Fixtures: A owns the event creator, B an active member, C the admin profile,
-- D a profile outside the event. Everything is rolled back.

BEGIN;
SELECT plan(88);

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
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active');

SELECT is((SELECT role || '/' || status FROM public.event_memberships
            WHERE user_id = 'a0000000-0000-4000-8000-0000000000a1'),
  'owner/active', 'ensure_event_owner_membership makes the creator an owner');

-- anon -----------------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok($$SELECT public.can_access_event('e0000000-0000-4000-8000-0000000000e1')$$,
  '42501', NULL, 'anon cannot call can_access_event');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'Q', '["a","b"]')$$,
  '42501', NULL, 'anon cannot create polls');

-- D: signed in, not in the event ----------------------------------------------
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is(public.can_access_event('e0000000-0000-4000-8000-0000000000e1'), false, 'an outsider has no event access');
SELECT is(public.can_access_event(NULL), false, 'can_access_event(NULL) is false');
SELECT is(public.can_manage_event('e0000000-0000-4000-8000-0000000000e1'), false, 'an outsider cannot manage the event');
SELECT is(public.owns_profile('d0000000-0000-4000-8000-0000000000d1'), true, 'owns_profile is true for the own profile');
SELECT is(public.owns_profile('b0000000-0000-4000-8000-0000000000b1'), false, 'owns_profile is false for a foreign profile');
SELECT throws_ok($$SELECT public.assert_owns_profile('d0000000-0000-4000-8000-0000000000d1')$$,
  '42501', NULL, 'assert_owns_profile is internal, not client-callable');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'Q', '["a","b"]')$$,
  '42501', NULL, 'an outsider cannot create a poll');
SELECT throws_ok($$SELECT public.add_event_vip_quote('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'hi')$$,
  '42501', NULL, 'an outsider cannot add a quote');
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'p.jpg', NULL)$$,
  '42501', NULL, 'an outsider cannot add a moment');

-- B: member --------------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is(public.can_access_event('e0000000-0000-4000-8000-0000000000e1'), true, 'an active member has event access');
SELECT is(public.can_manage_event('e0000000-0000-4000-8000-0000000000e1'), false, 'a plain member cannot manage the event');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'Q', '["a","b"]')$$,
  '42501', NULL, 'a member cannot create a poll as someone else');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', '  ', '["a","b"]')$$,
  '22023', NULL, 'an empty question is rejected');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'Q', '["a"]')$$,
  '22023', NULL, 'a poll needs two options');
SELECT throws_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'Q', '["a"," "]')$$,
  '22023', NULL, 'blank options are rejected');
SELECT lives_ok($$SELECT public.create_event_poll('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', ' Pizza? ', '["yes","no"]')$$,
  'a member can create a poll');
SELECT is((SELECT question FROM public.event_polls), 'Pizza?', 'the question is stored trimmed');
SELECT throws_ok($$SELECT public.vote_event_poll((SELECT id FROM public.event_polls), 'b0000000-0000-4000-8000-0000000000b1', 2)$$,
  '22023', NULL, 'an option index out of range is rejected');
SELECT lives_ok($$SELECT public.vote_event_poll((SELECT id FROM public.event_polls), 'b0000000-0000-4000-8000-0000000000b1', 0)$$, 'a member can vote');
SELECT lives_ok($$SELECT public.vote_event_poll((SELECT id FROM public.event_polls), 'b0000000-0000-4000-8000-0000000000b1', 1)$$, 'a member can change the vote');
SELECT is((SELECT array_agg(option_index) FROM public.event_poll_votes), ARRAY[1], 're-voting replaces the vote');
SELECT throws_ok($$SELECT public.set_event_vip('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'b0000000-0000-4000-8000-0000000000b1', 'Boss')$$,
  '42501', NULL, 'a member cannot set the VIP');
SELECT throws_ok($$SELECT public.add_event_vip_quote('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', repeat('x', 241))$$,
  '22023', NULL, 'quotes over 240 characters are rejected');
SELECT lives_ok($$SELECT public.add_event_vip_quote('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'first')$$, 'a member can add a quote');
SELECT throws_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', ' ', NULL)$$,
  '22023', NULL, 'a moment needs a storage path');
SELECT lives_ok($$SELECT public.create_event_moment('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1/m1.jpg', 'cheers')$$, 'a member can add a moment');

-- D again: nothing leaks through RLS -------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
SELECT is((SELECT (SELECT count(*) FROM public.event_polls) + (SELECT count(*) FROM public.event_poll_votes)
                + (SELECT count(*) FROM public.event_moments) + (SELECT count(*) FROM public.event_vip_quotes))::int,
  0, 'an outsider reads no polls, votes, moments or quotes');

-- A: event owner ----------------------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is(public.can_manage_event('e0000000-0000-4000-8000-0000000000e1'), true, 'the creator manages the event');
SELECT is(public.set_event_vip('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1', ' ') ->> 'vip_title',
  'Groom', 'a blank VIP title falls back to the default');
SELECT throws_ok($$SELECT public.set_event_vip('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'b0000000-0000-4000-8000-0000000000b1', repeat('x', 41))$$,
  '22023', NULL, 'VIP titles over 40 characters are rejected');
SELECT is(public.set_event_vip('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', NULL, 'Boss') ->> 'vip_title',
  NULL, 'clearing the VIP clears the title');
SELECT is((SELECT is_closed FROM public.close_event_poll((SELECT id FROM public.event_polls), 'a0000000-0000-4000-8000-0000000000a1')),
  true, 'the owner can close a member''s poll');
SELECT throws_ok($$SELECT public.vote_event_poll((SELECT id FROM public.event_polls), 'a0000000-0000-4000-8000-0000000000a1', 0)$$,
  '22023', NULL, 'closed polls take no votes');
SELECT is(public.delete_event_moment((SELECT id FROM public.event_moments), 'a0000000-0000-4000-8000-0000000000a1'),
  'e0000000-0000-4000-8000-0000000000e1/m1.jpg', 'the owner deletes a moment and gets the storage path back');
SELECT lives_ok($$SELECT public.delete_event_vip_quote((SELECT id FROM public.event_vip_quotes), 'a0000000-0000-4000-8000-0000000000a1')$$, 'the owner can delete a quote');
SELECT is((SELECT count(*)::int FROM public.event_vip_quotes), 0, 'the quote is gone');
SELECT throws_ok($$SELECT public.admin_delete_poll((SELECT id FROM public.event_polls))$$, '42501', NULL, 'an event owner is not a global admin (poll)');
SELECT throws_ok($$SELECT public.admin_delete_moment(gen_random_uuid())$$, '42501', NULL, 'an event owner is not a global admin (moment)');
SELECT throws_ok($$SELECT public.admin_delete_vip_quote(gen_random_uuid())$$, '42501', NULL, 'an event owner is not a global admin (quote)');

-- B adds content, A reports it, C moderates -------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.close_event_poll(gen_random_uuid(), 'b0000000-0000-4000-8000-0000000000b1')$$, 'P0002', NULL, 'closing an unknown poll reports not found');
SELECT public.add_event_vip_quote('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'rude');
SELECT public.create_event_moment('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1/m2.jpg', NULL);
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is(public.report_content('a0000000-0000-4000-8000-0000000000a1', 'moment', (SELECT id FROM public.event_moments), 'spam', NULL) ->> 'ok', 'true', 'moments can be reported');
SELECT is(public.report_content('a0000000-0000-4000-8000-0000000000a1', 'poll', (SELECT id FROM public.event_polls), 'spam', NULL) ->> 'ok', 'true', 'polls can be reported');
SELECT is(public.report_content('a0000000-0000-4000-8000-0000000000a1', 'vip_quote', (SELECT id FROM public.event_vip_quotes), 'spam', NULL) ->> 'ok', 'true', 'quotes can be reported');
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT target_text FROM public.admin_list_content_reports('open') WHERE target_type = 'moment'), '[photo moment]', 'a captionless moment is labelled in the queue');
SELECT is(public.resolve_content_report((SELECT id FROM public.content_reports WHERE target_type = 'moment'), 'delete_content') ->> 'storage_path',
  'e0000000-0000-4000-8000-0000000000e1/m2.jpg', 'resolving a moment report returns the file to remove');
SELECT is(public.admin_delete_poll((SELECT id FROM public.event_polls)) ->> 'deleted', 'true', 'the admin deletes a poll');
SELECT is(public.admin_delete_vip_quote((SELECT id FROM public.event_vip_quotes)) ->> 'deleted', 'true', 'the admin deletes a quote');
SELECT is((SELECT count(*)::int FROM public.admin_list_content_reports('open')), 0, 'deleting content closes its reports');
SELECT is((SELECT count(*)::int FROM public.event_poll_votes), 0, 'votes go with their poll');

-- Removed members ---------------------------------------------------------------
RESET ROLE;
UPDATE public.event_memberships SET status = 'removed' WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is(public.is_removed_event_member('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1'), true, 'is_removed_event_member detects removal');
SELECT is(public.can_access_event('e0000000-0000-4000-8000-0000000000e1'), false, 'a removed member loses access');
UPDATE public.event_memberships SET status = 'active' WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is(public.can_access_event('e0000000-0000-4000-8000-0000000000e1'), false, 'a removed member cannot reactivate by UPDATE');

DELETE FROM public.event_memberships WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'member/removed', 'set to removed: the membership row cannot be deleted by the removed member');
UPDATE public.event_memberships SET status = 'active' WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'member/removed', 'set to removed: the status cannot be updated by the removed member');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', NULL, now())$$,
  '42501', NULL, 'set to removed: insert is rejected');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at$$,
  '42501', NULL, 'set to removed: upsert is rejected');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO NOTHING$$,
  '42501', NULL, 'set to removed: repeated join is rejected');

-- Re-admission by an event manager, then removal by DELETE (installed app versions)
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', 'a0000000-0000-4000-8000-0000000000a1', now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at$$, 'an event manager can admit a removed member again');
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'member/active', 'the re-admitted member is active');
DELETE FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'member/removed', 'a manager''s DELETE marks the member as removed');
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
DELETE FROM public.event_memberships WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'member/removed', 'removed by DELETE: the membership row cannot be deleted by the removed member');
UPDATE public.event_memberships SET status = 'active' WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'member/removed', 'removed by DELETE: the status cannot be updated by the removed member');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', NULL, now())$$,
  '42501', NULL, 'removed by DELETE: insert is rejected');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at$$,
  '42501', NULL, 'removed by DELETE: upsert is rejected');
SELECT throws_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO NOTHING$$,
  '42501', NULL, 'removed by DELETE: repeated join is rejected');
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', 'admin', 'active', 'a0000000-0000-4000-8000-0000000000a1', now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at;
UPDATE public.event_memberships SET status = 'removed' WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), 'admin/removed', 'a manager''s UPDATE marks the member as removed');
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is(public.can_manage_event('e0000000-0000-4000-8000-0000000000e1'), false, 'a removed event admin no longer manages the event');

-- Leaving and joining again, with DELETE and with UPDATE -------------------------
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO NOTHING;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), 'member/active', 'a new member joins (DELETE)');
SELECT lives_ok($$DELETE FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'$$, 'a member can leave (DELETE)');
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), NULL, 'leaving deletes the membership (DELETE)');
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO NOTHING;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), 'member/active', 'a new member joins (UPDATE)');
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'removed' WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'$$, 'a member can leave (UPDATE)');
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), NULL, 'leaving deletes the membership (UPDATE)');
SELECT lives_ok($$INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at$$, 'a member who left can join again');

-- Joining keeps an existing role ------------------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO NOTHING;
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO NOTHING;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'a0000000-0000-4000-8000-0000000000a1'), 'owner/active', 'a repeated join keeps the owner role (current join)');
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at;
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'a0000000-0000-4000-8000-0000000000a1'), 'owner/active', 'a repeated join keeps the owner role (join of installed app versions)');
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'admin', 'active', 'a0000000-0000-4000-8000-0000000000a1', now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at;
SELECT set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-000000000004","role":"authenticated"}', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'member', 'active', NULL, now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), 'admin/active', 'joining keeps the admin role');
INSERT INTO public.event_memberships (event_id, user_id, role, status, invited_by, joined_at) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'd0000000-0000-4000-8000-0000000000d1', 'member', 'active', 'd0000000-0000-4000-8000-0000000000d1', now()) ON CONFLICT (event_id, user_id) DO UPDATE SET role = EXCLUDED.role, status = EXCLUDED.status, invited_by = EXCLUDED.invited_by, joined_at = EXCLUDED.joined_at;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), 'member/active', 'a role change from the event settings still applies');

-- Account and event deletion still remove memberships ---------------------------
-- Checked without the policies: without a profile there is nothing left to read.
SELECT is(public.delete_user_account('d0000000-0000-4000-8000-0000000000d1') ->> 'ok', 'true', 'an account with a membership can be deleted');
RESET ROLE;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'd0000000-0000-4000-8000-0000000000d1'), NULL, 'account deletion deletes the membership');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is(public.delete_user_account('b0000000-0000-4000-8000-0000000000b1') ->> 'ok', 'true', 'a removed member can delete the account');
RESET ROLE;
SELECT is((SELECT role || '/' || status FROM public.event_memberships WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'b0000000-0000-4000-8000-0000000000b1'), NULL, 'account deletion deletes a removed membership');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is(public.admin_reset_event_data() ->> 'ok', 'true', 'the event reset works with memberships');
SELECT is((SELECT count(*)::int FROM public.event_memberships), 0, 'the event reset deletes all memberships');
RESET ROLE;
INSERT INTO public.events (id, name, created_by, is_active) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'tap_event', 'a0000000-0000-4000-8000-0000000000a1', true);
DELETE FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e1';
SELECT is((SELECT count(*)::int FROM public.event_memberships), 0, 'deleting an event deletes its memberships');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
