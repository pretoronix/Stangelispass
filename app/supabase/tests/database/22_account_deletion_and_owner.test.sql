-- Account deletion takes everything along, and the owner of a round stays the
-- owner (migration 20261228000100).
--
-- Fixtures: H hosts the round, A is admin there, M is a member who asked a
-- poll, wrote a quote and uploaded a photo. H did the same. G is a global
-- admin. Everything is rolled back.

BEGIN;
SELECT plan(19);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('a4000000-0000-4000-8000-000000000001', true),
  ('a4000000-0000-4000-8000-000000000002', true),
  ('a4000000-0000-4000-8000-000000000003', true),
  ('a4000000-0000-4000-8000-000000000004', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('b4000000-0000-4000-8000-000000000001', 'tap_host',   false, 'a4000000-0000-4000-8000-000000000001'),
  ('b4000000-0000-4000-8000-000000000002', 'tap_admin',  false, 'a4000000-0000-4000-8000-000000000002'),
  ('b4000000-0000-4000-8000-000000000003', 'tap_member', false, 'a4000000-0000-4000-8000-000000000003'),
  ('b4000000-0000-4000-8000-000000000004', 'tap_global', true,  'a4000000-0000-4000-8000-000000000004');
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'tap_round', 'b4000000-0000-4000-8000-000000000001', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000002', 'admin',  'active'),
  ('e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000003', 'member', 'active');
INSERT INTO public.event_polls (id, event_id, created_by, question, options) VALUES
  ('c4000000-0000-4000-8000-000000000001', 'e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000001', 'of the host',   '["a","b"]'),
  ('c4000000-0000-4000-8000-000000000003', 'e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000003', 'of the member', '["a","b"]');
INSERT INTO public.event_vip_quotes (event_id, author_id, quote) VALUES
  ('e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000001', 'of the host'),
  ('e4000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000003', 'of the member');

CREATE FUNCTION pg_temp.act_as(p_sub TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', p_sub), true)
$$;
CREATE FUNCTION pg_temp.role_of(p_user TEXT) RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT role || '/' || status FROM public.event_memberships
   WHERE event_id = 'e4000000-0000-4000-8000-000000000001' AND user_id = p_user::uuid
$$;
CREATE FUNCTION pg_temp.photos() RETURNS TEXT LANGUAGE sql SECURITY DEFINER AS $$
  SELECT string_agg(split_part(name, '/', 2), ',' ORDER BY name) FROM storage.objects WHERE name LIKE 'e4000000-%'
$$;

SET LOCAL ROLE authenticated;

-- 1. The owner of a round --------------------------------------------------------------
SELECT pg_temp.act_as('a4000000-0000-4000-8000-000000000002');
SELECT throws_ok($$UPDATE public.event_memberships SET status = 'removed' WHERE user_id = 'b4000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'an admin of the round cannot remove the owner');
SELECT throws_ok($$UPDATE public.event_memberships SET role = 'member', invited_by = 'b4000000-0000-4000-8000-000000000002' WHERE user_id = 'b4000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'nor demote the owner');
SELECT throws_ok($$DELETE FROM public.event_memberships WHERE user_id = 'b4000000-0000-4000-8000-000000000001'$$,
  '42501', NULL, 'nor delete the membership of the owner');
SELECT throws_ok($$UPDATE public.event_memberships SET role = 'owner' WHERE user_id = 'b4000000-0000-4000-8000-000000000002'$$,
  '42501', NULL, 'nor become an owner');
SELECT is(pg_temp.role_of('b4000000-0000-4000-8000-000000000001'), 'owner/active', 'the owner is still the owner');
SELECT lives_ok($$UPDATE public.event_memberships SET role = 'admin', invited_by = 'b4000000-0000-4000-8000-000000000002' WHERE user_id = 'b4000000-0000-4000-8000-000000000003'$$,
  'an admin still changes the role of a member');
SELECT is(pg_temp.role_of('b4000000-0000-4000-8000-000000000003'), 'admin/active', 'and it is stored');
SELECT lives_ok($$UPDATE public.event_memberships SET role = 'member', invited_by = 'b4000000-0000-4000-8000-000000000002' WHERE user_id = 'b4000000-0000-4000-8000-000000000003'$$,
  'back to member');

SELECT pg_temp.act_as('a4000000-0000-4000-8000-000000000004');
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'removed' WHERE user_id = 'b4000000-0000-4000-8000-000000000001'$$,
  'a global admin can remove an owner');
SELECT lives_ok($$UPDATE public.event_memberships SET status = 'active' WHERE user_id = 'b4000000-0000-4000-8000-000000000001'$$,
  'and bring the owner back');

-- 2. Photos in storage ----------------------------------------------------------------
SELECT pg_temp.act_as('a4000000-0000-4000-8000-000000000001');
INSERT INTO storage.objects (bucket_id, name) VALUES ('event-moments', 'e4000000-0000-4000-8000-000000000001/host.jpg');
SELECT pg_temp.act_as('a4000000-0000-4000-8000-000000000003');
INSERT INTO storage.objects (bucket_id, name) VALUES ('event-moments', 'e4000000-0000-4000-8000-000000000001/member.jpg');

-- 3. The member deletes the account, then the app removes the files --------------------
SELECT is(public.delete_user_account('b4000000-0000-4000-8000-000000000003') ->> 'ok', 'true', 'the account is deleted');
SELECT is((SELECT string_agg(split_part(name, '/', 2), ',') FROM storage.objects), 'member.jpg',
  'afterwards the login sees its own files only');
DELETE FROM storage.objects WHERE name LIKE 'e4000000-%';
SELECT is(pg_temp.photos(), 'host.jpg', 'and can remove them, but not those of others');

RESET ROLE;
SELECT is((SELECT string_agg(question, ',') FROM public.event_polls WHERE event_id = 'e4000000-0000-4000-8000-000000000001'),
  'of the host', 'polls of the deleted account are gone, others stay');
SELECT is((SELECT string_agg(quote, ',') FROM public.event_vip_quotes WHERE event_id = 'e4000000-0000-4000-8000-000000000001'),
  'of the host', 'quotes of the deleted account are gone, others stay');
SELECT is((SELECT count(*)::int FROM public.users WHERE name = 'tap_member'), 0, 'the profile is gone');

-- 4. The owner deletes the account: the round stays for the others ---------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('a4000000-0000-4000-8000-000000000001');
SELECT is(public.delete_user_account('b4000000-0000-4000-8000-000000000001') ->> 'ok', 'true', 'an owner can delete the account');
RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.events WHERE id = 'e4000000-0000-4000-8000-000000000001'), 1, 'the round stays');
SELECT is(pg_temp.role_of('b4000000-0000-4000-8000-000000000001'), NULL, 'without the membership of the owner');

SELECT * FROM finish();
ROLLBACK;
