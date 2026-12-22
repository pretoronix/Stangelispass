-- Quantity / lead-change push triggers are retired (App Store Guideline 1.4.3,
-- migration 20261219002100_retire_quantity_pushes.sql). The leader itself is
-- still maintained (trigger_update_event_game_stats), only the pushes are gone.
-- Everything is rolled back.

BEGIN;
SELECT plan(9);

SELECT ok(NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.events'::regclass
                       AND tgname IN ('enqueue_leader_change_trigger', 'on_leader_change')),
  'leader-change push triggers on events are gone');
SELECT ok(NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.beers'::regclass
                       AND tgname IN ('enqueue_beer_milestone_trigger', 'on_beer_milestone')),
  'beer milestone push triggers on beers are gone');
SELECT ok(to_regprocedure('public.enqueue_leader_change()') IS NULL
          AND to_regprocedure('public.notify_leader_change()') IS NULL,
  'leader-change push functions are dropped');
SELECT ok(to_regprocedure('public.enqueue_beer_milestone()') IS NULL
          AND to_regprocedure('public.check_milestone_notification()') IS NULL,
  'milestone push functions are dropped');
SELECT ok(EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.beers'::regclass
                   AND tgname = 'trigger_update_event_game_stats'),
  'trigger_update_event_game_stats (maintains events.current_leader) is kept');

-- Behaviour: beers still move the leader, but nothing is enqueued.
INSERT INTO auth.users (id, is_anonymous) VALUES
  ('aaaaaaaa-0000-4000-8000-000000000001', true);
INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'tap_pa', false, 'aaaaaaaa-0000-4000-8000-000000000001');
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'tap_event', 'a0000000-0000-4000-8000-0000000000a1', true);

-- A stale, unprocessed leader-change row from before the migration is drained
-- by the migration's UPDATE; re-run that statement here to check it.
INSERT INTO public.notifications (event_id, target_user, payload, processed) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1',
   '{"type":"milestone","milestone":5}', false),
  ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1',
   '{"type":"new_round"}', false);
UPDATE public.notifications SET processed = true, processed_at = now()
 WHERE processed = false
   AND COALESCE(payload->>'type', 'leader_change') IN ('leader_change', 'milestone');

SELECT is((SELECT count(*)::int FROM public.notifications
            WHERE processed = false AND payload->>'type' = 'milestone'),
  0, 'pending milestone pushes are drained');
SELECT is((SELECT count(*)::int FROM public.notifications
            WHERE processed = false AND payload->>'type' = 'new_round'),
  1, 'other pending pushes are left alone');

INSERT INTO public.beers (user_id, event_id, added_by)
SELECT 'a0000000-0000-4000-8000-0000000000a1', 'e0000000-0000-4000-8000-0000000000e1',
       'a0000000-0000-4000-8000-0000000000a1'
  FROM generate_series(1, 5);

SELECT is((SELECT current_leader FROM public.events WHERE id = 'e0000000-0000-4000-8000-0000000000e1'),
  'a0000000-0000-4000-8000-0000000000a1'::uuid, 'events.current_leader is still maintained');
SELECT is((SELECT count(*)::int FROM public.notifications
            WHERE COALESCE(payload->>'type', 'leader_change') IN ('leader_change', 'milestone')
              AND processed = false),
  0, 'logging beers enqueues no leader-change or milestone pushes');

SELECT * FROM finish();
ROLLBACK;
