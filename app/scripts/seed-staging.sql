-- Staging demo data for the App Store screenshots and TestFlight testing.
--
-- Spec: docs/deployment/store-listing-copy.md §7 ("Testdaten-Setup").
-- Runbook: docs/deployment/staging.md.
--
-- STAGING ONLY. Never run this against production. The guard below aborts
-- unless the session explicitly says it is staging:
--
--   SQL editor (staging project!):  paste `SET app.env = 'staging';` as the
--                                   first line, then this file, run all.
--   psql:                           app/scripts/push-staging.sh --seed
--                                   (runs `SET app.env = 'staging'` + this
--                                   file in one transaction)
--
-- What it creates (all with fixed UUIDs under the prefix 5eed0000-, so it is
-- re-runnable):
--   * 5 fictional members: Lena (admin / organizer), Jonas, Mira, Timo, Fabi
--     with weight + gender for the Safe Ride / BAC estimate
--   * 1 active round "Night Out" that started ~3 h ago, CHF 4.50 per beer,
--     beers Lena 4 / Jonas 3 / Mira 3 / Timo 2 / Fabi 2 spread over the
--     evening (every gap > 30 min, so no "streak" shows up)
--   * 4 friendly comments on different entries
--   * 1 finished round 8 days ago (History / Legends are not empty)
--   * badges: Hat Trick + Early Bird for Lena, Hat Trick for Jonas and Mira
--     (they also have 3 beers in one round — matches the server rule)
--
-- Re-running = reset: the two seeded rounds (and everything hanging off them,
-- including beers/comments logged from the simulator into the seeded round)
-- are deleted and recreated with timestamps relative to now(), members are
-- reset to the values below. Run it shortly before taking screenshots.
--
-- Hardened schema notes (migrations 20261219000400 / 000600):
--   * guard_user_privilege_columns() only rewrites protected columns
--     (is_admin, owner_auth_id, credits, tier, lifetime pass) when
--     current_user is `anon` or `authenticated`. The SQL editor and psql run
--     as `postgres` (service_role would also pass), so the values below are
--     stored as written. RLS is not in the way either: `postgres` owns the
--     tables.
--   * owner_auth_id is set to NULL on purpose. NULL = unclaimed profile.
--     When the simulator build selects a member (app start / "Switch
--     Member"), the app calls claim_profile(), which assigns an unowned
--     profile to the device's anonymous auth identity. Claiming Lena makes
--     the simulator an admin identity (Admin Tools visible). A profile that
--     already belongs to another device would show "Profile In Use" — a
--     re-run releases them all again.
--
-- No BEGIN/COMMIT in here on purpose: the SQL editor already runs the whole
-- script as one transaction, push-staging.sh uses psql --single-transaction,
-- and the local test wraps it in a rolled-back transaction.

-- ---------------------------------------------------------------------------
-- 0. Guards
-- ---------------------------------------------------------------------------

DO $$
BEGIN
  IF current_setting('app.env', true) IS DISTINCT FROM 'staging' THEN
    RAISE EXCEPTION 'refusing: set app.env=staging'
      USING HINT = 'Run `SET app.env = ''staging'';` first — and only on the staging project.';
  END IF;
END
$$;

DO $$
DECLARE
  v_clash TEXT;
BEGIN
  SELECT string_agg(name, ', ') INTO v_clash
    FROM public.users
   WHERE name IN ('Lena', 'Jonas', 'Mira', 'Timo', 'Fabi')
     AND id NOT IN (
       '5eed0000-0000-4000-8000-000000000001',
       '5eed0000-0000-4000-8000-000000000002',
       '5eed0000-0000-4000-8000-000000000003',
       '5eed0000-0000-4000-8000-000000000004',
       '5eed0000-0000-4000-8000-000000000005');
  IF v_clash IS NOT NULL THEN
    RAISE EXCEPTION 'refusing: non-seeded member(s) already use the name(s) %', v_clash
      USING HINT = 'users.name is unique. Rename or delete those rows on staging first.';
  END IF;
END
$$;

-- ---------------------------------------------------------------------------
-- 1. Reset the seeded rounds (cascades to beers, comments, memberships,
--    game stats, leader state, wall of fame, snapshots, stamps, notifications)
-- ---------------------------------------------------------------------------

DELETE FROM public.events
 WHERE id IN ('5eed0000-0000-4000-8000-0000000000e1',
              '5eed0000-0000-4000-8000-0000000000e2');

-- The app shows the newest active round. Make the seeded one the only active
-- round (e.g. a round started from the simulator during an earlier session).
UPDATE public.events SET is_active = FALSE WHERE is_active;

-- ---------------------------------------------------------------------------
-- 2. Members
-- ---------------------------------------------------------------------------

INSERT INTO public.users (
  id, name, is_admin, owner_auth_id, subscription_tier, weight_kg, gender,
  lifetime_pass, lifetime_pass_granted_at, lifetime_pass_code,
  free_event_credits, paid_event_credits_day, paid_event_credits_weekend,
  created_at
) VALUES
  ('5eed0000-0000-4000-8000-000000000001', 'Lena',  TRUE,  NULL, 'pilsner', 72, 'female',  FALSE, NULL, NULL, 1, 0, 0, now() - interval '30 days'),
  ('5eed0000-0000-4000-8000-000000000002', 'Jonas', FALSE, NULL, 'pilsner', 84, 'male',    FALSE, NULL, NULL, 1, 0, 0, now() - interval '30 days'),
  ('5eed0000-0000-4000-8000-000000000003', 'Mira',  FALSE, NULL, 'pilsner', 63, 'female',  FALSE, NULL, NULL, 1, 0, 0, now() - interval '29 days'),
  ('5eed0000-0000-4000-8000-000000000004', 'Timo',  FALSE, NULL, 'pilsner', 79, 'male',    FALSE, NULL, NULL, 1, 0, 0, now() - interval '29 days'),
  ('5eed0000-0000-4000-8000-000000000005', 'Fabi',  FALSE, NULL, 'pilsner', 75, 'neutral', FALSE, NULL, NULL, 1, 0, 0, now() - interval '28 days')
ON CONFLICT (id) DO UPDATE SET
  name                       = EXCLUDED.name,
  is_admin                   = EXCLUDED.is_admin,
  owner_auth_id              = NULL,
  subscription_tier          = EXCLUDED.subscription_tier,
  weight_kg                  = EXCLUDED.weight_kg,
  gender                     = EXCLUDED.gender,
  lifetime_pass              = EXCLUDED.lifetime_pass,
  lifetime_pass_granted_at   = NULL,
  lifetime_pass_code         = NULL,
  free_event_credits         = EXCLUDED.free_event_credits,
  paid_event_credits_day     = EXCLUDED.paid_event_credits_day,
  paid_event_credits_weekend = EXCLUDED.paid_event_credits_weekend;

-- ---------------------------------------------------------------------------
-- 3. Past round (8 days ago, 15:00–18:30 UTC) — History / Legends not empty
-- ---------------------------------------------------------------------------

INSERT INTO public.events (id, name, created_by, is_active, pass_type, beer_price, expires_at, created_at)
VALUES ('5eed0000-0000-4000-8000-0000000000e2', 'Night Out',
        '5eed0000-0000-4000-8000-000000000001', FALSE, 'free', 4.50,
        date_trunc('day', now()) - interval '8 days' + interval '39 hours',
        date_trunc('day', now()) - interval '8 days' + interval '15 hours');
-- (trigger ensure_event_owner_membership adds Lena as owner)

INSERT INTO public.event_memberships (id, event_id, user_id, role, status, invited_by, joined_at)
SELECT m.id::uuid, '5eed0000-0000-4000-8000-0000000000e2', m.user_id::uuid, 'member', 'active',
       '5eed0000-0000-4000-8000-000000000001',
       date_trunc('day', now()) - interval '8 days' + interval '15 hours 5 minutes'
  FROM (VALUES
    ('5eed0000-0000-4000-8000-00000000d201', '5eed0000-0000-4000-8000-000000000002'),
    ('5eed0000-0000-4000-8000-00000000d202', '5eed0000-0000-4000-8000-000000000003'),
    ('5eed0000-0000-4000-8000-00000000d203', '5eed0000-0000-4000-8000-000000000004')
  ) AS m(id, user_id)
ON CONFLICT (event_id, user_id) DO NOTHING;

-- Jonas 3, Lena 2, Mira 2, Timo 1 (inserted in chronological order).
INSERT INTO public.beers (id, user_id, event_id, added_by, created_at)
SELECT b.id::uuid, b.user_id::uuid, '5eed0000-0000-4000-8000-0000000000e2', b.user_id::uuid,
       date_trunc('day', now()) - interval '8 days' + b.at::interval
  FROM (VALUES
    ('5eed0000-0000-4000-8000-000000000b21', '5eed0000-0000-4000-8000-000000000002', '15 hours 15 minutes'),
    ('5eed0000-0000-4000-8000-000000000b22', '5eed0000-0000-4000-8000-000000000001', '15 hours 25 minutes'),
    ('5eed0000-0000-4000-8000-000000000b23', '5eed0000-0000-4000-8000-000000000003', '15 hours 40 minutes'),
    ('5eed0000-0000-4000-8000-000000000b24', '5eed0000-0000-4000-8000-000000000004', '16 hours 10 minutes'),
    ('5eed0000-0000-4000-8000-000000000b25', '5eed0000-0000-4000-8000-000000000002', '16 hours 30 minutes'),
    ('5eed0000-0000-4000-8000-000000000b26', '5eed0000-0000-4000-8000-000000000001', '16 hours 50 minutes'),
    ('5eed0000-0000-4000-8000-000000000b27', '5eed0000-0000-4000-8000-000000000003', '17 hours 20 minutes'),
    ('5eed0000-0000-4000-8000-000000000b28', '5eed0000-0000-4000-8000-000000000002', '17 hours 45 minutes')
  ) AS b(id, user_id, at)
 ORDER BY b.at::interval;

INSERT INTO public.wall_of_fame (id, event_id, winner_id, "total_stängeli", created_at)
VALUES ('5eed0000-0000-4000-8000-00000000f001', '5eed0000-0000-4000-8000-0000000000e2',
        '5eed0000-0000-4000-8000-000000000002', 3,
        date_trunc('day', now()) - interval '8 days' + interval '18 hours 30 minutes');

INSERT INTO public.event_leader_snapshots (
  id, event_id, leader_id, leader_beer_count, leader_points, leader_last_beer_at,
  leaderboard, snapshot_at, created_at
)
VALUES ('5eed0000-0000-4000-8000-00000000f101', '5eed0000-0000-4000-8000-0000000000e2',
        '5eed0000-0000-4000-8000-000000000002', 3, 3,
        date_trunc('day', now()) - interval '8 days' + interval '17 hours 45 minutes',
        jsonb_build_array(
          jsonb_build_object('user_id', '5eed0000-0000-4000-8000-000000000002', 'name', 'Jonas', 'beer_count', 3, 'points', 3),
          jsonb_build_object('user_id', '5eed0000-0000-4000-8000-000000000001', 'name', 'Lena',  'beer_count', 2, 'points', 2),
          jsonb_build_object('user_id', '5eed0000-0000-4000-8000-000000000003', 'name', 'Mira',  'beer_count', 2, 'points', 2),
          jsonb_build_object('user_id', '5eed0000-0000-4000-8000-000000000004', 'name', 'Timo',  'beer_count', 1, 'points', 1)),
        date_trunc('day', now()) - interval '8 days' + interval '18 hours 30 minutes',
        date_trunc('day', now()) - interval '8 days' + interval '18 hours 30 minutes');

-- ---------------------------------------------------------------------------
-- 4. Active round: started ~3 h ago, CHF 4.50 per beer
-- ---------------------------------------------------------------------------
-- Name "Night Out" = what the app sets when a round is started
-- (useEventActions.ts). expires_at mirrors getPassExpiresAt('free') = +24 h.

INSERT INTO public.events (id, name, created_by, is_active, pass_type, beer_price, expires_at, created_at)
VALUES ('5eed0000-0000-4000-8000-0000000000e1', 'Night Out',
        '5eed0000-0000-4000-8000-000000000001', TRUE, 'free', 4.50,
        now() - interval '3 hours 5 minutes' + interval '24 hours',
        now() - interval '3 hours 5 minutes');

INSERT INTO public.event_memberships (id, event_id, user_id, role, status, invited_by, joined_at)
SELECT m.id::uuid, '5eed0000-0000-4000-8000-0000000000e1', m.user_id::uuid, 'member', 'active',
       '5eed0000-0000-4000-8000-000000000001', now() - interval '3 hours'
  FROM (VALUES
    ('5eed0000-0000-4000-8000-00000000d102', '5eed0000-0000-4000-8000-000000000002'),
    ('5eed0000-0000-4000-8000-00000000d103', '5eed0000-0000-4000-8000-000000000003'),
    ('5eed0000-0000-4000-8000-00000000d104', '5eed0000-0000-4000-8000-000000000004'),
    ('5eed0000-0000-4000-8000-00000000d105', '5eed0000-0000-4000-8000-000000000005')
  ) AS m(id, user_id)
ON CONFLICT (event_id, user_id) DO NOTHING;

-- Lena 4, Jonas 3, Mira 3, Timo 2, Fabi 2. Minutes ago; per person every gap
-- is > 30 min. One entry was logged by Lena for Fabi (shared phone / QR).
INSERT INTO public.beers (id, user_id, event_id, added_by, created_at)
SELECT b.id::uuid, b.user_id::uuid, '5eed0000-0000-4000-8000-0000000000e1',
       COALESCE(b.added_by, b.user_id)::uuid, now() - make_interval(mins => b.mins_ago)
  FROM (VALUES
    ('5eed0000-0000-4000-8000-000000000b01', '5eed0000-0000-4000-8000-000000000001', NULL, 170),
    ('5eed0000-0000-4000-8000-000000000b02', '5eed0000-0000-4000-8000-000000000002', NULL, 160),
    ('5eed0000-0000-4000-8000-000000000b03', '5eed0000-0000-4000-8000-000000000003', NULL, 150),
    ('5eed0000-0000-4000-8000-000000000b04', '5eed0000-0000-4000-8000-000000000004', NULL, 140),
    ('5eed0000-0000-4000-8000-000000000b05', '5eed0000-0000-4000-8000-000000000005', NULL, 130),
    ('5eed0000-0000-4000-8000-000000000b06', '5eed0000-0000-4000-8000-000000000001', NULL, 120),
    ('5eed0000-0000-4000-8000-000000000b07', '5eed0000-0000-4000-8000-000000000002', NULL, 100),
    ('5eed0000-0000-4000-8000-000000000b08', '5eed0000-0000-4000-8000-000000000003', NULL,  95),
    ('5eed0000-0000-4000-8000-000000000b09', '5eed0000-0000-4000-8000-000000000001', NULL,  75),
    ('5eed0000-0000-4000-8000-000000000b10', '5eed0000-0000-4000-8000-000000000005', '5eed0000-0000-4000-8000-000000000001', 60),
    ('5eed0000-0000-4000-8000-000000000b11', '5eed0000-0000-4000-8000-000000000004', NULL,  55),
    ('5eed0000-0000-4000-8000-000000000b12', '5eed0000-0000-4000-8000-000000000002', NULL,  40),
    ('5eed0000-0000-4000-8000-000000000b13', '5eed0000-0000-4000-8000-000000000003', NULL,  35),
    ('5eed0000-0000-4000-8000-000000000b14', '5eed0000-0000-4000-8000-000000000001', NULL,  25)
  ) AS b(id, user_id, added_by, mins_ago)
 ORDER BY b.mins_ago DESC;

-- Friendly comments on different entries (no real names, no amount/pace talk
-- beyond the spec's own joke).
INSERT INTO public.comments (id, beer_id, user_id, text, created_at, updated_at)
SELECT c.id::uuid, c.beer_id::uuid, c.user_id::uuid, c.text,
       now() - make_interval(mins => c.mins_ago), now() - make_interval(mins => c.mins_ago)
  FROM (VALUES
    ('5eed0000-0000-4000-8000-000000000c01', '5eed0000-0000-4000-8000-000000000b04', '5eed0000-0000-4000-8000-000000000003', 'Cheers to Timo''s grill!',               136),
    ('5eed0000-0000-4000-8000-000000000c02', '5eed0000-0000-4000-8000-000000000b06', '5eed0000-0000-4000-8000-000000000002', 'That was a half, doesn''t count!',       117),
    ('5eed0000-0000-4000-8000-000000000c03', '5eed0000-0000-4000-8000-000000000b10', '5eed0000-0000-4000-8000-000000000004', 'Who has the tongs?',                      58),
    ('5eed0000-0000-4000-8000-000000000c04', '5eed0000-0000-4000-8000-000000000b10', '5eed0000-0000-4000-8000-000000000001', 'Next to the salad. As always.',           56)
  ) AS c(id, beer_id, user_id, text, mins_ago);

-- ---------------------------------------------------------------------------
-- 5. Deterministic derived state
-- ---------------------------------------------------------------------------
-- The beer triggers maintain game stats, the leader and badges. Their exact
-- output depends on insert order and on the time of day the seed runs
-- (early_bird / night_owl / weekend_warrior), so pin the values the
-- screenshots expect.

-- Points = beers, no streaks (keeps "Hot Streak" UI out of the frame).
UPDATE public.event_game_stats s
   SET points = s.beer_count,
       streak_count = 1,
       longest_streak = 1,
       lead_changes = CASE WHEN s.user_id = (
                        SELECT e.current_leader FROM public.events e WHERE e.id = s.event_id)
                      THEN 1 ELSE 0 END
 WHERE s.event_id IN ('5eed0000-0000-4000-8000-0000000000e1',
                      '5eed0000-0000-4000-8000-0000000000e2');

INSERT INTO public.event_leader_state (event_id, user_id, beer_count, updated_at)
SELECT e.id, e.current_leader, s.beer_count, s.last_beer_at
  FROM public.events e
  JOIN public.event_game_stats s ON s.event_id = e.id AND s.user_id = e.current_leader
 WHERE e.id IN ('5eed0000-0000-4000-8000-0000000000e1',
                '5eed0000-0000-4000-8000-0000000000e2')
ON CONFLICT (event_id) DO UPDATE SET
  user_id = EXCLUDED.user_id,
  beer_count = EXCLUDED.beer_count,
  updated_at = EXCLUDED.updated_at;

-- Badges: exactly these, whatever the triggers awarded.
DELETE FROM public.achievements
 WHERE user_id IN ('5eed0000-0000-4000-8000-000000000001',
                   '5eed0000-0000-4000-8000-000000000002',
                   '5eed0000-0000-4000-8000-000000000003',
                   '5eed0000-0000-4000-8000-000000000004',
                   '5eed0000-0000-4000-8000-000000000005');

INSERT INTO public.achievements (id, user_id, badge_type, created_at) VALUES
  ('5eed0000-0000-4000-8000-00000000a001', '5eed0000-0000-4000-8000-000000000001', 'early_bird', date_trunc('day', now()) - interval '8 days' + interval '15 hours 25 minutes'),
  ('5eed0000-0000-4000-8000-00000000a002', '5eed0000-0000-4000-8000-000000000001', 'hat_trick',  now() - interval '120 minutes'),
  ('5eed0000-0000-4000-8000-00000000a003', '5eed0000-0000-4000-8000-000000000002', 'hat_trick',  date_trunc('day', now()) - interval '8 days' + interval '17 hours 45 minutes'),
  ('5eed0000-0000-4000-8000-00000000a004', '5eed0000-0000-4000-8000-000000000003', 'hat_trick',  now() - interval '35 minutes');

-- ---------------------------------------------------------------------------
-- 6. Cleanup (commented out) — removes ONLY the seeded rows.
-- ---------------------------------------------------------------------------
-- Keep the guard: run `SET app.env = 'staging';` and the guard DO block above
-- first. Deleting the rounds cascades to their beers, comments, memberships,
-- stats, leader state, wall of fame, snapshots, stamps and notifications;
-- deleting the members cascades to their achievements, device tokens,
-- reports and blocks.
--
-- DELETE FROM public.events
--  WHERE id IN ('5eed0000-0000-4000-8000-0000000000e1',
--               '5eed0000-0000-4000-8000-0000000000e2');
-- DELETE FROM public.users
--  WHERE id IN ('5eed0000-0000-4000-8000-000000000001',
--               '5eed0000-0000-4000-8000-000000000002',
--               '5eed0000-0000-4000-8000-000000000003',
--               '5eed0000-0000-4000-8000-000000000004',
--               '5eed0000-0000-4000-8000-000000000005');
--
-- Optional, NOT seeded rows: migration 001_init.sql creates a placeholder
-- member "Admin". It would show up in the member grid on screenshots; remove
-- it on staging if it has no data you need:
-- DELETE FROM public.users WHERE name = 'Admin' AND id::text NOT LIKE '5eed0000-%';
