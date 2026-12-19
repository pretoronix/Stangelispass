-- RPC authorization tests (pgTAP).
--
-- Run with `supabase test db` (Docker) or, without Docker,
-- `app/scripts/verify-migrations-local.sh`.
--
-- Fixtures (all rolled back at the end):
--   auth identities (one per device/installation, anonymous sign-in):
--     A = aaaaaaaa-0000-4000-8000-000000000001  owns profile pa (regular)
--     B = bbbbbbbb-0000-4000-8000-000000000002  owns profile pb (regular)
--     C = cccccccc-0000-4000-8000-000000000003  owns profile pc (is_admin)
--   pl = legacy profile without owner (created before anonymous sign-ins)

BEGIN;
SELECT plan(30);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', true),
  ('cccccccc-0000-4000-8000-000000000003', true);

INSERT INTO public.users (id, name, is_admin, owner_auth_id, free_event_credits) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'tap_pa', false, 'aaaaaaaa-0000-4000-8000-000000000001', 1),
  ('b0000000-0000-4000-8000-0000000000b1', 'tap_pb', false, 'bbbbbbbb-0000-4000-8000-000000000002', 1),
  ('c0000000-0000-4000-8000-0000000000c1', 'tap_pc', true,  'cccccccc-0000-4000-8000-000000000003', 1),
  ('d0000000-0000-4000-8000-0000000000d1', 'tap_pl', false, NULL, 1);

INSERT INTO public.promo_codes (code, type, credits) VALUES ('TAPCODE1', 'event_day', 2);

-- ---------------------------------------------------------------------------
-- anon (no session) cannot execute any mutating RPC
-- ---------------------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT throws_ok($$SELECT public.delete_user_account('b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'anon cannot call delete_user_account');
SELECT throws_ok($$SELECT public.grant_event_credits('a0000000-0000-4000-8000-0000000000a1', 'day', 100)$$,
  '42501', NULL, 'anon cannot call grant_event_credits');
SELECT throws_ok($$SELECT public.consume_event_credit('a0000000-0000-4000-8000-0000000000a1', 'day')$$,
  '42501', NULL, 'anon cannot call consume_event_credit');
SELECT throws_ok($$SELECT public.register_device_token('a0000000-0000-4000-8000-0000000000a1', 'tok', 'ios')$$,
  '42501', NULL, 'anon cannot call register_device_token');
SELECT throws_ok($$SELECT public.unregister_device_token('a0000000-0000-4000-8000-0000000000a1', 'tok')$$,
  '42501', NULL, 'anon cannot call unregister_device_token');
SELECT throws_ok($$SELECT public.create_promo_code('event_day', 'c0000000-0000-4000-8000-0000000000c1', 5)$$,
  '42501', NULL, 'anon cannot call create_promo_code');
SELECT throws_ok($$SELECT public.create_lifetime_pass_code('c0000000-0000-4000-8000-0000000000c1')$$,
  '42501', NULL, 'anon cannot call create_lifetime_pass_code');
SELECT throws_ok($$SELECT public.redeem_promo_code('TAPCODE1', 'a0000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'anon cannot call redeem_promo_code');
SELECT throws_ok($$SELECT public.redeem_lifetime_pass_code('X', 'a0000000-0000-4000-8000-0000000000a1')$$,
  '42501', NULL, 'anon cannot call redeem_lifetime_pass_code');
SELECT throws_ok($$SELECT public.claim_profile('d0000000-0000-4000-8000-0000000000d1')$$,
  '42501', NULL, 'anon cannot call claim_profile');
SELECT throws_ok($$SELECT public.admin_reset_event_data()$$,
  '42501', NULL, 'anon cannot call admin_reset_event_data');
SELECT throws_ok($$SELECT public.enqueue_event_notifications('a0000000-0000-4000-8000-0000000000a1', gen_random_uuid(), 'new_round', ARRAY['b0000000-0000-4000-8000-0000000000b1']::uuid[], '{}'::jsonb)$$,
  '42501', NULL, 'anon cannot call enqueue_event_notifications');

-- ---------------------------------------------------------------------------
-- authenticated identity A acting on profiles it does not own
-- ---------------------------------------------------------------------------
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

SELECT throws_ok($$SELECT public.grant_event_credits('a0000000-0000-4000-8000-0000000000a1', 'day', 100)$$,
  '42501', NULL, 'authenticated client cannot call grant_event_credits (service_role only)');
SELECT throws_ok($$SELECT public.delete_user_account('b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'A cannot delete B''s profile');
SELECT throws_ok($$SELECT public.consume_event_credit('b0000000-0000-4000-8000-0000000000b1', 'day')$$,
  '42501', NULL, 'A cannot consume B''s event credit');
SELECT throws_ok($$SELECT public.register_device_token('b0000000-0000-4000-8000-0000000000b1', 'tok-a', 'ios')$$,
  '42501', NULL, 'A cannot register a push token for B');
SELECT throws_ok($$SELECT public.redeem_promo_code('TAPCODE1', 'b0000000-0000-4000-8000-0000000000b1')$$,
  '42501', NULL, 'A cannot redeem a promo code onto B''s profile');
SELECT throws_ok($$SELECT public.create_promo_code('event_day', 'c0000000-0000-4000-8000-0000000000c1', 5)$$,
  '42501', NULL, 'A cannot create promo codes by passing the admin''s UUID');
SELECT throws_ok($$SELECT public.create_lifetime_pass_code('c0000000-0000-4000-8000-0000000000c1')$$,
  '42501', NULL, 'A cannot create lifetime codes by passing the admin''s UUID');
SELECT throws_ok($$SELECT public.admin_reset_event_data()$$,
  '42501', NULL, 'non-admin A cannot reset event data');

-- A acting on its own profile
SELECT is((public.consume_event_credit('a0000000-0000-4000-8000-0000000000a1', 'day') ->> 'ok'),
  'true', 'A can consume its own free credit');
SELECT is((public.redeem_promo_code('TAPCODE1', 'a0000000-0000-4000-8000-0000000000a1') ->> 'ok'),
  'true', 'A can redeem a promo code onto its own profile');
SELECT lives_ok($$SELECT public.register_device_token('a0000000-0000-4000-8000-0000000000a1', 'tok-a', 'ios')$$,
  'A can register a push token for its own profile');

-- claiming: a legacy (owner-less) profile can be claimed once
SELECT is((public.claim_profile('d0000000-0000-4000-8000-0000000000d1') ->> 'ok'),
  'true', 'A can claim an unowned legacy profile');
SELECT is((public.claim_profile('a0000000-0000-4000-8000-0000000000a1') ->> 'ok'),
  'true', 'claiming an already owned profile is a no-op');

SELECT set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.claim_profile('d0000000-0000-4000-8000-0000000000d1')$$,
  '42501', NULL, 'B cannot claim a profile already claimed by A');

-- admin identity C
SELECT set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT ok((public.create_promo_code('event_day', 'c0000000-0000-4000-8000-0000000000c1', 1) ->> 'code') IS NOT NULL,
  'admin C can create a promo code with its own admin profile');

-- A deletes its own profile
SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is((public.delete_user_account('a0000000-0000-4000-8000-0000000000a1') ->> 'ok'),
  'true', 'A can delete its own profile');

-- service_role (edge functions) can still grant credits
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);
SELECT is((public.grant_event_credits('b0000000-0000-4000-8000-0000000000b1', 'day', 2) ->> 'ok'),
  'true', 'service_role can grant event credits');

RESET ROLE;
SELECT is((SELECT count(*)::int FROM public.users WHERE id = 'b0000000-0000-4000-8000-0000000000b1'),
  1, 'B''s profile survived all of A''s attempts');

SELECT * FROM finish();
ROLLBACK;
