-- In-app purchase ledger tests (pgTAP), migration 20261219001000_iap_transactions.sql.
--
-- Run with `supabase test db` (Docker) or, without Docker,
-- `app/scripts/verify-migrations-local.sh`.
--
-- Fixtures (rolled back at the end):
--   A = aaaaaaaa-0000-4000-8000-0000000000a5 owns profiles pa1, pa2
--   B = bbbbbbbb-0000-4000-8000-0000000000b5 owns profile pb

BEGIN;
SELECT plan(20);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-0000000000a5', true),
  ('bbbbbbbb-0000-4000-8000-0000000000b5', true);

INSERT INTO public.users (id, name, owner_auth_id, free_event_credits) VALUES
  ('a5000000-0000-4000-8000-0000000000a1', 'iap_pa1', 'aaaaaaaa-0000-4000-8000-0000000000a5', 0),
  ('a5000000-0000-4000-8000-0000000000a2', 'iap_pa2', 'aaaaaaaa-0000-4000-8000-0000000000a5', 0),
  ('b5000000-0000-4000-8000-0000000000b1', 'iap_pb',  'bbbbbbbb-0000-4000-8000-0000000000b5', 0);

INSERT INTO public.iap_transactions (transaction_id, original_transaction_id, product_id, product_kind, credits, profile_id, environment)
VALUES ('seed-1', 'seed-1', 'com.stangelispass.app.eventpass.1', 'consumable', 1,
        'a5000000-0000-4000-8000-0000000000a1', 'Sandbox');

-- ---------------------------------------------------------------------------
-- Clients cannot touch the ledger or the processing function
-- ---------------------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT throws_ok($$SELECT count(*) FROM public.iap_transactions$$,
  '42501', NULL, 'anon cannot read iap_transactions');
SELECT throws_ok($$INSERT INTO public.iap_transactions (transaction_id, original_transaction_id, product_id, product_kind, environment) VALUES ('x', 'x', 'p', 'consumable', 'Sandbox')$$,
  '42501', NULL, 'anon cannot insert into iap_transactions');
SELECT throws_ok($$SELECT public.process_iap_transaction('aaaaaaaa-0000-4000-8000-0000000000a5', 'a5000000-0000-4000-8000-0000000000a1', 't-anon', 't-anon', 'com.stangelispass.app.eventpass.1', 'consumable', 1, 'Sandbox')$$,
  '42501', NULL, 'anon cannot call process_iap_transaction');

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-0000000000a5","role":"authenticated"}', true);

SELECT throws_ok($$SELECT count(*) FROM public.iap_transactions$$,
  '42501', NULL, 'authenticated cannot read iap_transactions');
SELECT throws_ok($$INSERT INTO public.iap_transactions (transaction_id, original_transaction_id, product_id, product_kind, environment) VALUES ('x', 'x', 'p', 'consumable', 'Sandbox')$$,
  '42501', NULL, 'authenticated cannot insert into iap_transactions');
SELECT throws_ok($$UPDATE public.iap_transactions SET revoked_at = now()$$,
  '42501', NULL, 'authenticated cannot update iap_transactions');
SELECT throws_ok($$DELETE FROM public.iap_transactions$$,
  '42501', NULL, 'authenticated cannot delete from iap_transactions');
SELECT throws_ok($$SELECT public.process_iap_transaction('aaaaaaaa-0000-4000-8000-0000000000a5', 'a5000000-0000-4000-8000-0000000000a1', 't-auth', 't-auth', 'com.stangelispass.app.eventpass.1', 'consumable', 1, 'Sandbox')$$,
  '42501', NULL, 'authenticated cannot call process_iap_transaction (service_role only)');
SELECT throws_ok($$SELECT public.grant_event_credits('a5000000-0000-4000-8000-0000000000a1', 'day', 5)$$,
  '42501', NULL, 'authenticated cannot mint credits via grant_event_credits');

-- ---------------------------------------------------------------------------
-- service_role (edge function) processing
-- ---------------------------------------------------------------------------
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true);

SELECT is((public.process_iap_transaction('aaaaaaaa-0000-4000-8000-0000000000a5', 'a5000000-0000-4000-8000-0000000000a1',
  'tx-1', 'tx-1', 'com.stangelispass.app.eventpass.1', 'consumable', 1, 'Sandbox', now()) ->> 'status'),
  'granted', 'first delivery of a consumable is granted');
SELECT is((SELECT paid_event_credits_day FROM public.users WHERE id = 'a5000000-0000-4000-8000-0000000000a1'),
  1, 'the profile received exactly one event credit');

SELECT is((public.process_iap_transaction('aaaaaaaa-0000-4000-8000-0000000000a5', 'a5000000-0000-4000-8000-0000000000a1',
  'tx-1', 'tx-1', 'com.stangelispass.app.eventpass.1', 'consumable', 1, 'Sandbox', now()) ->> 'status'),
  'already_processed', 'replaying the same transaction is idempotent');
SELECT is((SELECT paid_event_credits_day FROM public.users WHERE id = 'a5000000-0000-4000-8000-0000000000a1'),
  1, 'a replay does not grant a second credit');

SELECT is((public.process_iap_transaction('bbbbbbbb-0000-4000-8000-0000000000b5', 'a5000000-0000-4000-8000-0000000000a1',
  'tx-2', 'tx-2', 'com.stangelispass.app.eventpass.1', 'consumable', 1, 'Sandbox') ->> 'reason'),
  'not_owner', 'B cannot have a purchase credited to A''s profile');
SELECT is((SELECT count(*)::int FROM public.iap_transactions WHERE transaction_id = 'tx-2'),
  0, 'a refused transaction is not recorded (can be retried for the right profile)');

-- lifetime (non-consumable) + restore
SELECT is((public.process_iap_transaction('aaaaaaaa-0000-4000-8000-0000000000a5', 'a5000000-0000-4000-8000-0000000000a1',
  'tx-life', 'tx-life', 'com.stangelispass.app.lifetime', 'non_consumable', 0, 'Sandbox') ->> 'status'),
  'granted', 'lifetime purchase is granted');
SELECT is((SELECT lifetime_pass FROM public.users WHERE id = 'a5000000-0000-4000-8000-0000000000a1'),
  true, 'lifetime pass set on the purchasing profile');
SELECT is((public.process_iap_transaction('aaaaaaaa-0000-4000-8000-0000000000a5', 'a5000000-0000-4000-8000-0000000000a2',
  'tx-life', 'tx-life', 'com.stangelispass.app.lifetime', 'non_consumable', 0, 'Sandbox') ->> 'status'),
  'restored', 'restoring the lifetime transaction onto another owned profile');
SELECT is((SELECT lifetime_pass FROM public.users WHERE id = 'a5000000-0000-4000-8000-0000000000a2'),
  true, 'restore applied the lifetime pass');

-- revoked (refunded) transactions are never re-granted
UPDATE public.iap_transactions SET revoked_at = now() WHERE transaction_id = 'tx-life';
SELECT is((public.process_iap_transaction('bbbbbbbb-0000-4000-8000-0000000000b5', 'b5000000-0000-4000-8000-0000000000b1',
  'tx-life', 'tx-life', 'com.stangelispass.app.lifetime', 'non_consumable', 0, 'Sandbox') ->> 'reason'),
  'revoked', 'a revoked transaction cannot be restored');

SELECT * FROM finish();
ROLLBACK;
