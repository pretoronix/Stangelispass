-- Preset emoji reactions tests (migrations 20261225000100 and 20261225000200).
-- Everything is rolled back.

BEGIN;
SELECT plan(13);

-- Fixtures --------------------------------------------------------------------
INSERT INTO auth.users (id, is_anonymous) VALUES
  ('11111111-0000-4000-8000-000000000018', true),
  ('22222222-0000-4000-8000-000000000018', true),
  ('33333333-0000-4000-8000-000000000018', true),
  ('44444444-0000-4000-8000-000000000018', true);

INSERT INTO public.users (id, name, is_admin, owner_auth_id, free_event_credits) VALUES
  ('a1000000-0000-4000-8000-000000000018', 'rx_alice',   false, '11111111-0000-4000-8000-000000000018', 1),
  ('b1000000-0000-4000-8000-000000000018', 'rx_bob',     false, '22222222-0000-4000-8000-000000000018', 1),
  ('c1000000-0000-4000-8000-000000000018', 'rx_removed', false, '33333333-0000-4000-8000-000000000018', 1),
  ('d1000000-0000-4000-8000-000000000018', 'rx_outsider', false, '44444444-0000-4000-8000-000000000018', 1);

INSERT INTO public.events (id, name, created_by, is_active, expires_at) VALUES
  ('e1000000-0000-4000-8000-000000000018', 'rx_round', 'a1000000-0000-4000-8000-000000000018', true, now() + interval '1 day'),
  ('e2000000-0000-4000-8000-000000000018', 'rx_other', 'a1000000-0000-4000-8000-000000000018', true, now() + interval '1 day');

-- Creating a round already makes Alice its owner.
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e1000000-0000-4000-8000-000000000018', 'b1000000-0000-4000-8000-000000000018', 'member', 'active'),
  ('e1000000-0000-4000-8000-000000000018', 'c1000000-0000-4000-8000-000000000018', 'member', 'active');

INSERT INTO public.beers (id, user_id, event_id, added_by) VALUES
  ('f1000000-0000-4000-8000-000000000018', 'a1000000-0000-4000-8000-000000000018', 'e1000000-0000-4000-8000-000000000018', 'a1000000-0000-4000-8000-000000000018'),
  ('f2000000-0000-4000-8000-000000000018', 'c1000000-0000-4000-8000-000000000018', 'e1000000-0000-4000-8000-000000000018', 'c1000000-0000-4000-8000-000000000018');

-- Removed after drinking: the beer stays in the round.
UPDATE public.event_memberships SET status = 'removed'
 WHERE event_id = 'e1000000-0000-4000-8000-000000000018'
   AND user_id = 'c1000000-0000-4000-8000-000000000018';

-- 1. Alice can add a preset reaction, and event_id is forced from the beer ----
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-0000-4000-8000-000000000018","role":"authenticated"}', true);

SELECT lives_ok(
  $$INSERT INTO public.beer_reactions (beer_id, event_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'e2000000-0000-4000-8000-000000000018', 'a1000000-0000-4000-8000-000000000018', 'prost')$$,
  'profile owner can add a preset reaction'
);

SELECT is(
  (SELECT event_id FROM public.beer_reactions WHERE beer_id = 'f1000000-0000-4000-8000-000000000018' AND user_id = 'a1000000-0000-4000-8000-000000000018' AND emoji = 'prost'),
  'e1000000-0000-4000-8000-000000000018'::uuid,
  'trigger overwrites client-supplied event_id with the parent beer event_id'
);

-- 2. Duplicate reaction is rejected by UNIQUE constraint ----------------------
SELECT throws_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'a1000000-0000-4000-8000-000000000018', 'prost')$$,
  '23505',
  NULL,
  'duplicate (beer_id, user_id, emoji) is rejected'
);

-- 3. Arbitrary emoji / text is rejected by CHECK constraint -------------------
SELECT throws_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'a1000000-0000-4000-8000-000000000018', 'custom_text')$$,
  '23514',
  NULL,
  'emoji outside the preset allow-list is rejected'
);

-- 4. Different emoji by same user succeeds ------------------------------------
SELECT lives_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'a1000000-0000-4000-8000-000000000018', 'fire')$$,
  'user can add a second distinct preset emoji to the same beer'
);

-- 5. Cannot spoof another user's reaction -------------------------------------
SELECT throws_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'b1000000-0000-4000-8000-000000000018', 'clap')$$,
  '42501',
  NULL,
  'user cannot insert a reaction on behalf of another profile'
);

-- 6. Removed event member cannot react ----------------------------------------
SELECT set_config('request.jwt.claims', '{"sub":"33333333-0000-4000-8000-000000000018","role":"authenticated"}', true);
SELECT throws_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'c1000000-0000-4000-8000-000000000018', 'laugh')$$,
  '42501',
  NULL,
  'removed event member cannot insert a reaction'
);

SELECT set_config('request.jwt.claims', '{"sub":"44444444-0000-4000-8000-000000000018","role":"authenticated"}', true);
SELECT throws_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f1000000-0000-4000-8000-000000000018', 'd1000000-0000-4000-8000-000000000018', 'laugh')$$,
  '42501',
  NULL,
  'someone outside the round cannot insert a reaction'
);

-- The beer of a removed person stays open for reactions from the round --------
SELECT set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000018","role":"authenticated"}', true);
SELECT lives_ok(
  $$INSERT INTO public.beer_reactions (beer_id, user_id, emoji)
    VALUES ('f2000000-0000-4000-8000-000000000018', 'b1000000-0000-4000-8000-000000000018', 'clap')$$,
  'member can react to the beer of a removed person'
);

SET LOCAL ROLE anon;
SELECT is(
  (SELECT count(*)::int FROM public.beer_reactions),
  0,
  'signed-out clients read no reactions'
);
SET LOCAL ROLE authenticated;

-- 7. Bob cannot delete Alice's reaction; Alice can delete her own -------------
SELECT set_config('request.jwt.claims', '{"sub":"22222222-0000-4000-8000-000000000018","role":"authenticated"}', true);
DELETE FROM public.beer_reactions
 WHERE beer_id = 'f1000000-0000-4000-8000-000000000018'
   AND user_id = 'a1000000-0000-4000-8000-000000000018'
   AND emoji = 'fire';

SELECT is(
  (SELECT count(*)::int FROM public.beer_reactions WHERE beer_id = 'f1000000-0000-4000-8000-000000000018'),
  2,
  'another user cannot delete Alice reaction'
);

SELECT set_config('request.jwt.claims', '{"sub":"11111111-0000-4000-8000-000000000018","role":"authenticated"}', true);
DELETE FROM public.beer_reactions
 WHERE beer_id = 'f1000000-0000-4000-8000-000000000018'
   AND user_id = 'a1000000-0000-4000-8000-000000000018'
   AND emoji = 'fire';

SELECT is(
  (SELECT count(*)::int FROM public.beer_reactions WHERE beer_id = 'f1000000-0000-4000-8000-000000000018'),
  1,
  'profile owner can delete their own reaction'
);

-- 8. Deleting the beer cascades its reactions ---------------------------------
RESET ROLE;
DELETE FROM public.beers WHERE id = 'f1000000-0000-4000-8000-000000000018';
SELECT is(
  (SELECT count(*)::int FROM public.beer_reactions WHERE beer_id = 'f1000000-0000-4000-8000-000000000018'),
  0,
  'deleting the beer cascades all its reactions'
);

SELECT * FROM finish();
ROLLBACK;
