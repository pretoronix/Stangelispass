-- Assertions for app/scripts/seed-staging.sql (staging screenshot data).
--
-- Run by app/scripts/verify-migrations-local.sh AFTER it has applied the seed
-- twice (two committed runs, like re-running it on staging). Lives outside
-- tests/database/ on purpose: `supabase test db` runs that folder against an
-- unseeded database, where these assertions would fail.
-- Everything (incl. the claim check at the end) is rolled back.

BEGIN;
SELECT plan(18);

-- Members
SELECT is((SELECT count(*)::int FROM public.users WHERE id::text LIKE '5eed0000-%'),
  5, 'exactly 5 seeded members (second run did not duplicate)');
SELECT is((SELECT string_agg(name, ',' ORDER BY id) FROM public.users WHERE id::text LIKE '5eed0000-%'),
  'Lena,Jonas,Mira,Timo,Fabi', 'seeded member names');
SELECT is((SELECT count(*)::int FROM public.users WHERE id::text LIKE '5eed0000-%' AND is_admin),
  0, 'no seeded operator: organizing a round needs no admin profile');
SELECT is((SELECT count(*)::int FROM public.users WHERE id::text LIKE '5eed0000-%' AND owner_auth_id IS NULL),
  5, 'all seeded profiles are unclaimed (owner_auth_id NULL)');
SELECT ok((SELECT bool_and(weight_kg > 0 AND gender IN ('male', 'female', 'neutral'))
             FROM public.users WHERE id::text LIKE '5eed0000-%'),
  'every seeded member has weight and gender');

-- Rounds
SELECT is((SELECT count(*)::int FROM public.events WHERE is_active),
  1, 'exactly one active round');
SELECT is((SELECT id FROM public.events WHERE is_active ORDER BY created_at DESC LIMIT 1),
  '5eed0000-0000-4000-8000-0000000000e1'::uuid, 'the active round is the seeded one');
SELECT ok((SELECT created_at BETWEEN now() - interval '3 hours 30 minutes' AND now() - interval '2 hours 30 minutes'
             AND beer_price = 4.50
             FROM public.events WHERE id = '5eed0000-0000-4000-8000-0000000000e1'),
  'active round started ~3 h ago, 4.50 per beer');
SELECT is((SELECT count(*)::int FROM public.event_memberships
            WHERE event_id = '5eed0000-0000-4000-8000-0000000000e1' AND status = 'active'),
  5, 'all 5 members are in the active round');

-- Beers: 4/3/3/2/2 and the leaderboard order the app shows
SELECT is((SELECT string_agg(u.name || '=' || x.n, ',' ORDER BY x.n DESC, u.name)
             FROM (SELECT user_id, count(*) AS n FROM public.beers
                    WHERE event_id = '5eed0000-0000-4000-8000-0000000000e1' GROUP BY user_id) x
             JOIN public.users u ON u.id = x.user_id),
  'Lena=4,Jonas=3,Mira=3,Fabi=2,Timo=2', 'active round beers 4/3/3/2/2');
SELECT is((SELECT string_agg(u.name, ',' ORDER BY s.points DESC, s.beer_count DESC, s.last_beer_at ASC)
             FROM public.event_game_stats s JOIN public.users u ON u.id = s.user_id
            WHERE s.event_id = '5eed0000-0000-4000-8000-0000000000e1'),
  'Lena,Jonas,Mira,Fabi,Timo', 'leaderboard order (points, beers, earliest last beer)');
SELECT ok((SELECT bool_and(points = beer_count AND streak_count <= 1)
             FROM public.event_game_stats
            WHERE event_id = '5eed0000-0000-4000-8000-0000000000e1'),
  'points equal beers, no streaks');
SELECT is((SELECT current_leader FROM public.events WHERE id = '5eed0000-0000-4000-8000-0000000000e1'),
  '5eed0000-0000-4000-8000-000000000001'::uuid, 'Lena leads the active round');

-- Social + history
SELECT is((SELECT count(DISTINCT c.beer_id)::int FROM public.comments c
             JOIN public.beers b ON b.id = c.beer_id
            WHERE b.event_id = '5eed0000-0000-4000-8000-0000000000e1'),
  3, 'comments on 3 different entries of the active round');
SELECT is((SELECT count(*)::int FROM public.wall_of_fame
            WHERE event_id = '5eed0000-0000-4000-8000-0000000000e2'
              AND winner_id = '5eed0000-0000-4000-8000-000000000002'),
  1, 'past round is in the wall of fame (Jonas)');
SELECT is((SELECT string_agg(u.name || ':' || a.badge_type, ',' ORDER BY u.name, a.badge_type)
             FROM public.achievements a JOIN public.users u ON u.id = a.user_id
            WHERE a.user_id::text LIKE '5eed0000-%'),
  'Jonas:hat_trick,Lena:early_bird,Lena:hat_trick,Mira:hat_trick', 'badges exactly as seeded');

-- A simulator install (anonymous identity) can claim Lena and thereby organizes
-- the seeded round, without becoming the operator.
INSERT INTO auth.users (id, is_anonymous) VALUES ('5eedaaaa-0000-4000-8000-000000000001', true);
SELECT set_config('request.jwt.claims',
  '{"sub":"5eedaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SET LOCAL ROLE authenticated;
SELECT is((SELECT public.claim_profile('5eed0000-0000-4000-8000-000000000001') ->> 'claimed'),
  'true', 'simulator identity claims Lena via claim_profile()');
SELECT ok(public.can_manage_event('5eed0000-0000-4000-8000-0000000000e1') AND NOT public.is_admin_identity(),
  'claiming Lena makes the simulator the organizer of the round, not the operator');
RESET ROLE;

SELECT * FROM finish();
ROLLBACK;
