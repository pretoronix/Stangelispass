-- Row-level security / column protection tests (pgTAP).
--
-- Fixtures: see 01_rpc_authorization.test.sql (A owns pa, B owns pb, C owns
-- admin profile pc). A and B are in the same round, so A can read B's rows and
-- only the write rules protect them (separate rounds: 17_independent_groups).
-- Everything is rolled back.

BEGIN;
SELECT plan(30);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', true),
  ('cccccccc-0000-4000-8000-000000000003', true);

INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'tap_pa', false, 'aaaaaaaa-0000-4000-8000-000000000001'),
  ('b0000000-0000-4000-8000-0000000000b1', 'tap_pb', false, 'bbbbbbbb-0000-4000-8000-000000000002'),
  ('c0000000-0000-4000-8000-0000000000c1', 'tap_pc', true,  'cccccccc-0000-4000-8000-000000000003');

INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'tap_event', 'c0000000-0000-4000-8000-0000000000c1', true);

INSERT INTO public.beers (id, user_id, event_id, added_by) VALUES
  ('f0000000-0000-4000-8000-0000000000f1', 'b0000000-0000-4000-8000-0000000000b1',
   'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1');

INSERT INTO public.comments (id, beer_id, user_id, text) VALUES
  ('90000000-0000-4000-8000-000000000091', 'f0000000-0000-4000-8000-0000000000f1',
   'b0000000-0000-4000-8000-0000000000b1', 'cheers');

INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'member', 'active');

-- Clients cannot select the owner of a profile.
CREATE FUNCTION pg_temp.owner_of(p_user UUID) RETURNS UUID LANGUAGE sql SECURITY DEFINER AS $$
  SELECT owner_auth_id FROM public.users WHERE id = p_user
$$;

-- ---------------------------------------------------------------------------
-- anon: reads nothing and writes nothing
-- ---------------------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT is((SELECT count(*)::int FROM public.users), 0, 'anon gets an empty profile list');
SELECT is((SELECT count(*)::int FROM public.events), 0, 'anon gets an empty list of rounds');
SELECT throws_ok($$INSERT INTO public.users (name) VALUES ('tap_anon')$$,
  '42501', NULL, 'anon cannot create profiles');
SELECT throws_ok($$UPDATE public.users SET name = 'pwned' WHERE id = 'b0000000-0000-4000-8000-0000000000b1'$$,
  '42501', NULL, 'anon cannot update profiles');
SELECT throws_ok($$SELECT * FROM public.notifications$$,
  '42501', NULL, 'anon cannot read notifications');
SELECT throws_ok($$SELECT * FROM public.device_tokens$$,
  '42501', NULL, 'anon cannot read device_tokens');

-- ---------------------------------------------------------------------------
-- authenticated identity A
-- ---------------------------------------------------------------------------
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

SELECT throws_ok($$SELECT * FROM public.notifications$$,
  '42501', NULL, 'authenticated clients cannot read notifications (locked like device_tokens)');
SELECT throws_ok($$INSERT INTO public.notifications (event_id, target_user, payload) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', '{}')$$,
  '42501', NULL, 'authenticated clients cannot insert notifications directly');

-- profile creation: privilege columns are forced server-side
SELECT lives_ok($$INSERT INTO public.users (id, name, is_admin, subscription_tier, free_event_credits,
    paid_event_credits_day, lifetime_pass, owner_auth_id)
  VALUES ('a0000000-0000-4000-8000-0000000000a2', 'tap_pa2', true, 'craft', 99, 99, true,
    'bbbbbbbb-0000-4000-8000-000000000002')$$,
  'A can create an additional profile on its device');
SELECT is(pg_temp.owner_of('a0000000-0000-4000-8000-0000000000a2'),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'new profile is owned by the creating identity, not the client-supplied one');
SELECT is((SELECT is_admin FROM public.users WHERE id = 'a0000000-0000-4000-8000-0000000000a2'),
  false, 'non-admin cannot create an admin profile');
SELECT is((SELECT subscription_tier FROM public.users WHERE id = 'a0000000-0000-4000-8000-0000000000a2'),
  'pilsner', 'client cannot create a craft profile');
SELECT is((SELECT free_event_credits || '/' || paid_event_credits_day || '/' || lifetime_pass
    FROM public.users WHERE id = 'a0000000-0000-4000-8000-0000000000a2'),
  '1/0/false', 'client cannot seed credits or lifetime pass');

-- updating own profile: harmless fields change, privilege columns do not
UPDATE public.users
   SET name = 'tap_pa_renamed', is_admin = true, subscription_tier = 'craft', lifetime_pass = true,
       free_event_credits = 50, paid_event_credits_day = 50, paid_event_credits_weekend = 50,
       owner_auth_id = 'bbbbbbbb-0000-4000-8000-000000000002'
 WHERE id = 'a0000000-0000-4000-8000-0000000000a1';
SELECT is((SELECT name FROM public.users WHERE id = 'a0000000-0000-4000-8000-0000000000a1'),
  'tap_pa_renamed', 'A can rename its own profile');
SELECT is((SELECT is_admin::text || '/' || subscription_tier || '/' || lifetime_pass::text || '/'
      || free_event_credits || '/' || paid_event_credits_day || '/' || paid_event_credits_weekend || '/'
      || pg_temp.owner_of(id)::text
    FROM public.users WHERE id = 'a0000000-0000-4000-8000-0000000000a1'),
  'false/pilsner/false/1/0/0/aaaaaaaa-0000-4000-8000-000000000001',
  'client cannot change is_admin, subscription_tier, lifetime_pass, credits or owner');

-- other people's rows
UPDATE public.users SET name = 'pwned' WHERE id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT name FROM public.users WHERE id = 'b0000000-0000-4000-8000-0000000000b1'),
  'tap_pb', 'A cannot modify B''s profile');
SELECT throws_ok($$DELETE FROM public.users WHERE id = 'b0000000-0000-4000-8000-0000000000b1'$$,
  '42501', NULL, 'A cannot delete profiles directly');
DELETE FROM public.beers WHERE id = 'f0000000-0000-4000-8000-0000000000f1';
SELECT is((SELECT count(*)::int FROM public.beers WHERE id = 'f0000000-0000-4000-8000-0000000000f1'),
  1, 'A cannot delete B''s beer');
UPDATE public.comments SET text = 'pwned' WHERE id = '90000000-0000-4000-8000-000000000091';
SELECT is((SELECT text FROM public.comments WHERE id = '90000000-0000-4000-8000-000000000091'),
  'cheers', 'A cannot edit B''s comment');
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'A cannot log a beer for B without a redeemed stamp');
SELECT throws_ok($$INSERT INTO public.events (name, created_by) VALUES ('tap_fake', 'b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'A cannot create an event in B''s name');
SELECT throws_ok($$INSERT INTO public.event_game_stats (event_id, user_id, points) VALUES ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 999)$$,
  '42501', NULL, 'clients cannot write event_game_stats directly');

-- own beer: allowed, and the (now SECURITY DEFINER) triggers still maintain stats
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1')$$,
  'A can log a beer for its own profile');
SELECT is((SELECT beer_count FROM public.event_game_stats
           WHERE event_id = 'e0000000-0000-4000-8000-0000000000e1' AND user_id = 'a0000000-0000-4000-8000-0000000000a1'),
  1, 'beer triggers still update event_game_stats under RLS');

-- ---------------------------------------------------------------------------
-- QR peer logging: B issues a stamp, A scans it and logs the beer for B
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.beer_stamps (id, user_id, event_id, issued_by, expires_at) VALUES ('5a000000-0000-4000-8000-000000000051', 'b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', 'b0000000-0000-4000-8000-0000000000b1', now() + interval '2 hours')$$,
  'B can issue a beer stamp for its own profile');

SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT throws_ok($$INSERT INTO public.beer_stamps (user_id, event_id, issued_by, expires_at) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', now() + interval '2 hours')$$,
  '42501', NULL, 'A cannot issue stamps for B');
UPDATE public.beer_stamps SET consumed_at = now(), consumed_by = 'a0000000-0000-4000-8000-0000000000a1'
 WHERE id = '5a000000-0000-4000-8000-000000000051' AND consumed_at IS NULL;
SELECT is((SELECT consumed_by FROM public.beer_stamps WHERE id = '5a000000-0000-4000-8000-000000000051'),
  'a0000000-0000-4000-8000-0000000000a1'::uuid, 'A can redeem B''s stamp');
SELECT lives_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1')$$,
  'after redeeming the stamp, A can log the beer for B (peer logging)');
SELECT throws_ok($$INSERT INTO public.beers (user_id, event_id, added_by) VALUES ('b0000000-0000-4000-8000-0000000000b1', 'e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'one stamp allows exactly one peer-logged beer');

-- ---------------------------------------------------------------------------
-- admin identity C can create an admin member (Add Member with admin toggle)
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
INSERT INTO public.users (id, name, is_admin) VALUES ('c0000000-0000-4000-8000-0000000000c2', 'tap_pc2', true);
SELECT is((SELECT is_admin FROM public.users WHERE id = 'c0000000-0000-4000-8000-0000000000c2'),
  true, 'an admin identity can add an admin member');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
