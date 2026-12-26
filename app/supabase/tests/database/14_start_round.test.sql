-- start_round(): one transaction for ownership, pass and event
-- (migration 20261221001000, ADR 0011; for every profile since 20261224000500,
-- ADR 0013, with presets since 20261225000300 and 20261225000500).
-- Everything is rolled back.

BEGIN;
SELECT plan(43);

INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id, free_event_credits,
    paid_event_credits_day, paid_event_credits_weekend, lifetime_pass, subscription_tier) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'tap_host',     true,  'aaaaaaaa-0000-4000-8000-000000000001', 1, 1, 1, false, 'pilsner'),
  ('a0000000-0000-4000-8000-0000000000a2', 'tap_lifetime', true,  'aaaaaaaa-0000-4000-8000-000000000001', 1, 1, 1, true,  'pilsner'),
  ('a0000000-0000-4000-8000-0000000000a3', 'tap_tier',     true,  'aaaaaaaa-0000-4000-8000-000000000001', 0, 0, 0, false, 'lifetime'),
  ('a0000000-0000-4000-8000-0000000000a4', 'tap_guest',    false, 'aaaaaaaa-0000-4000-8000-000000000001', 1, 0, 0, false, 'pilsner'),
  ('b0000000-0000-4000-8000-0000000000b1', 'tap_foreign',  true,  'bbbbbbbb-0000-4000-8000-000000000002', 1, 0, 0, false, 'pilsner');

CREATE FUNCTION pg_temp.passes(p_id UUID) RETURNS TEXT LANGUAGE sql AS $$
  SELECT free_event_credits || '/' || paid_event_credits_day || '/' || paid_event_credits_weekend
    FROM public.users WHERE id = p_id
$$;
CREATE FUNCTION pg_temp.rounds(p_id UUID) RETURNS INT LANGUAGE sql AS $$
  SELECT count(*)::int FROM public.events WHERE created_by = p_id
$$;
-- Fails after start_round() has booked the pass.
CREATE FUNCTION pg_temp.fail_insert() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.name = 'tap_fail' THEN RAISE EXCEPTION 'insert failed' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tap_fail_insert AFTER INSERT ON public.events
  FOR EACH ROW EXECUTE FUNCTION pg_temp.fail_insert();

-- Who may call it ---------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);
SELECT throws_ok($$SELECT public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', gen_random_uuid())$$,
  '42501', NULL, 'anon cannot start a round');

RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT throws_ok($$SELECT public.start_round('b0000000-0000-4000-8000-0000000000b1', 'Friday', 'day', gen_random_uuid())$$,
  '42501', NULL, 'a round cannot be started with a profile of someone else');
SELECT is(pg_temp.passes('b0000000-0000-4000-8000-0000000000b1') || ' ' || pg_temp.rounds('b0000000-0000-4000-8000-0000000000b1'),
  '1/0/0 0', 'the other profile keeps its pass');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a4', 'Guest Round', 'day', '10000000-0000-4000-8000-000000000009') - 'event',
  '{"ok": true, "created": true, "used": "free"}'::jsonb, 'a profile without admin rights starts a round with its free pass');
SELECT is((SELECT m.role || '/' || m.status FROM public.event_memberships m JOIN public.events e ON e.id = m.event_id
    WHERE e.start_request_id = '10000000-0000-4000-8000-000000000009' AND m.user_id = e.created_by),
  'owner/active', 'and becomes the owner of it');
SELECT throws_ok($$SELECT public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', NULL)$$,
  '22023', NULL, 'a request id is required');

-- Rejected input costs nothing ----------------------------------------------------
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', E' \n ', 'day', gen_random_uuid()) ->> 'reason',
  'invalid_name', 'an empty name is rejected');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', NULL, 'day', gen_random_uuid()) ->> 'reason',
  'invalid_name', 'a missing name is rejected');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', repeat('x', 121), 'day', gen_random_uuid()) ->> 'reason',
  'invalid_name', 'a name over 120 characters is rejected');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'fuck night', 'day', gen_random_uuid()) ->> 'reason',
  'objectionable_name', 'an objectionable name is rejected');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'year', gen_random_uuid()) ->> 'reason',
  'invalid_pass_type', 'only the offered durations can be started');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', NULL, gen_random_uuid()) ->> 'reason',
  'invalid_pass_type', 'the duration is required');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', gen_random_uuid(), 0.004) ->> 'reason',
  'invalid_price', 'a price that rounds to 0 is rejected');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', gen_random_uuid(), 1000.01) ->> 'reason',
  'invalid_price', 'a price over 1000 is rejected');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', gen_random_uuid(), 'NaN') ->> 'reason',
  'invalid_price', 'a price that is not a number is rejected');
SELECT throws_ok($$SELECT public.start_round('a0000000-0000-4000-8000-0000000000a1', 'tap_fail', 'day', gen_random_uuid())$$,
  'P0001', 'insert failed', 'a failure after the booking is reported');
SELECT is(pg_temp.passes('a0000000-0000-4000-8000-0000000000a1') || ' ' || pg_temp.rounds('a0000000-0000-4000-8000-0000000000a1'),
  '1/1/1 0', 'none of these attempts cost a pass or created a round');

-- Start and repeated request --------------------------------------------------------
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', ' Friday ', 'day', '10000000-0000-4000-8000-000000000001', 6.5) - 'event',
  '{"ok": true, "created": true, "used": "free"}'::jsonb, 'the free pass is spent first');
SELECT is((SELECT name || '/' || is_active || '/' || pass_type || '/' || beer_price FROM public.events WHERE start_request_id = '10000000-0000-4000-8000-000000000001'),
  'Friday/true/day/6.50', 'the round has the requested values');
SELECT ok((SELECT expires_at = now() + interval '1 day' FROM public.events WHERE start_request_id = '10000000-0000-4000-8000-000000000001'),
  'a single event lasts one day of server time');
SELECT is((SELECT m.role || '/' || m.status FROM public.event_memberships m JOIN public.events e ON e.id = m.event_id
    WHERE e.start_request_id = '10000000-0000-4000-8000-000000000001' AND m.user_id = e.created_by),
  'owner/active', 'the host owns the round');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', ' Friday ', 'day', '10000000-0000-4000-8000-000000000001', 6.5),
  (SELECT jsonb_build_object('ok', true, 'created', false, 'event', to_jsonb(e)) FROM public.events e WHERE e.start_request_id = '10000000-0000-4000-8000-000000000001'),
  'a repeated request returns the round that exists');
SELECT is(pg_temp.passes('a0000000-0000-4000-8000-0000000000a1') || ' ' || pg_temp.rounds('a0000000-0000-4000-8000-0000000000a1'),
  '0/1/1 1', 'the repeated request spends no second pass');

-- Order of the passes and the last one ------------------------------------------------
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Trip', 'week', '10000000-0000-4000-8000-000000000002') ->> 'used',
  'day', 'a day pass comes before a weekend pass');
SELECT ok((SELECT expires_at = now() + interval '3 days' AND beer_price = 5 FROM public.events WHERE start_request_id = '10000000-0000-4000-8000-000000000002'),
  'a weekend lasts three days; the default price is 5');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', '10000000-0000-4000-8000-000000000003') ->> 'used',
  'weekend', 'a weekend pass starts a round on any day');
SELECT is(pg_temp.passes('a0000000-0000-4000-8000-0000000000a1'), '0/0/0', 'the last pass is spent');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', '10000000-0000-4000-8000-000000000004'),
  '{"ok": false, "reason": "no_credits"}'::jsonb, 'without a pass no round starts');
SELECT is(pg_temp.rounds('a0000000-0000-4000-8000-0000000000a1'), 3, 'and none is created');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', '10000000-0000-4000-8000-000000000003') ->> 'created',
  'false', 'the last start can still be repeated without a pass');

RESET ROLE;
UPDATE public.users SET paid_event_credits_day = 1 WHERE id = 'a0000000-0000-4000-8000-0000000000a1';
UPDATE public.events SET is_active = false WHERE start_request_id = '10000000-0000-4000-8000-000000000001';
UPDATE public.events SET expires_at = now() - interval '1 minute' WHERE start_request_id = '10000000-0000-4000-8000-000000000002';
SET LOCAL ROLE authenticated;
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', '10000000-0000-4000-8000-000000000001') ->> 'reason',
  'request_used', 'a closed round is not returned as a new one');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Trip', 'week', '10000000-0000-4000-8000-000000000002') ->> 'reason',
  'request_used', 'neither is an expired one');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a1', 'Friday', 'day', '10000000-0000-4000-8000-000000000004') ->> 'ok',
  'true', 'a request rejected without a pass works after a purchase');

-- Lifetime access -----------------------------------------------------------------------
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a2', 'Friday', 'day', gen_random_uuid()) ->> 'used',
  'lifetime', 'a lifetime pass starts a round');
SELECT is(pg_temp.passes('a0000000-0000-4000-8000-0000000000a2'), '1/1/1', 'and spends nothing');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a3', 'Friday', 'day', gen_random_uuid()) ->> 'used',
  'lifetime', 'the lifetime tier counts as well');

-- The role in another round makes no difference ----------------------------------------------
RESET ROLE;
INSERT INTO public.event_memberships (event_id, user_id, role, status)
  SELECT id, 'a0000000-0000-4000-8000-0000000000a4', 'admin', 'active' FROM public.events
   WHERE start_request_id = '10000000-0000-4000-8000-000000000004';
SET LOCAL ROLE authenticated;
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a4', 'Friday', 'day', gen_random_uuid()),
  '{"ok": false, "reason": "no_credits"}'::jsonb, 'the admin of an active round needs a pass as well');
RESET ROLE;
UPDATE public.users SET paid_event_credits_day = 1 WHERE id = 'a0000000-0000-4000-8000-0000000000a4';
UPDATE public.event_memberships SET status = 'removed'
 WHERE user_id = 'a0000000-0000-4000-8000-0000000000a4' AND role = 'admin';
SET LOCAL ROLE authenticated;
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a4', 'Friday', 'day', gen_random_uuid()) ->> 'used',
  'day', 'with a pass somebody removed from another round starts an own one');

-- Presets of the round -------------------------------------------------------------------------
SELECT is((SELECT string_agg(pg_get_function_identity_arguments(oid), ' | ') FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND proname = 'start_round'),
  'p_user_id uuid, p_name text, p_pass_type text, p_request_id uuid, p_beer_price numeric, p_event_template text, p_drink_mode text, p_accent_theme text',
  'there is one start_round, so a call without presets stays unambiguous');
SELECT is((SELECT (e ->> 'event_template') || '/' || (e ->> 'drink_mode') || '/' || (e ->> 'accent_theme')
    FROM (SELECT public.start_round('a0000000-0000-4000-8000-0000000000a2', 'Trip', 'day', gen_random_uuid(), 8, 'bride', 'prosecco', 'rose_gold') -> 'event' AS e) r),
  'bride/prosecco/rose_gold', 'a round is created with its presets');
SELECT is((SELECT event_template || '/' || drink_mode || '/' || accent_theme FROM public.events WHERE start_request_id = '10000000-0000-4000-8000-000000000009'),
  'classic/beer/amber', 'and without any it is a classic one');
SELECT is(public.start_round('a0000000-0000-4000-8000-0000000000a2', 'Trip', 'day', gen_random_uuid(), 8, 'birthday') ->> 'reason',
  'invalid_event_template', 'an unknown preset is rejected');

-- The only way to create a round ---------------------------------------------------------------
SELECT throws_ok($$INSERT INTO public.events (name, created_by, is_active, pass_type, beer_price, expires_at)
  VALUES ('Friday', 'a0000000-0000-4000-8000-0000000000a1', true, 'day', 5, now() + interval '1 day')$$,
  '42501', NULL, 'a round cannot be inserted without a pass');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
