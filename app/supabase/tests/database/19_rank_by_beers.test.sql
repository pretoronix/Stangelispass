-- The ranking follows the beers, not the points (ADR 0014, 20261226000100):
-- beer_count DESC, last_beer_at ASC NULLS LAST, user_id ASC.
-- Everything is rolled back.

BEGIN;
SELECT plan(26);

INSERT INTO public.users (id, name) VALUES
  ('a0000000-0000-4000-8000-0000000000a1', 'tap_jonas'),
  ('b0000000-0000-4000-8000-0000000000b1', 'tap_lena'),
  ('c0000000-0000-4000-8000-0000000000c1', 'tap_mira');
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'tap_round', 'a0000000-0000-4000-8000-0000000000a1', true),
  ('e0000000-0000-4000-8000-0000000000e2', 'tap_tie',   'a0000000-0000-4000-8000-0000000000a1', true),
  ('e0000000-0000-4000-8000-0000000000e3', 'tap_old',   'a0000000-0000-4000-8000-0000000000a1', false),
  ('e0000000-0000-4000-8000-0000000000e4', 'tap_empty', 'a0000000-0000-4000-8000-0000000000a1', false);

CREATE FUNCTION pg_temp.log_beer(p_user TEXT, p_event TEXT, p_at TEXT) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.beers (user_id, event_id, created_at)
  SELECT u.id, e.id, ('2026-06-01 ' || p_at || '+00')::timestamptz
    FROM public.users u, public.events e WHERE u.name = 'tap_' || p_user AND e.name = 'tap_' || p_event;
$$;
CREATE FUNCTION pg_temp.remove_last_beer(p_user TEXT, p_event TEXT) RETURNS void LANGUAGE sql AS $$
  DELETE FROM public.beers WHERE id = (
    SELECT b.id FROM public.beers b JOIN public.users u ON u.id = b.user_id JOIN public.events e ON e.id = b.event_id
     WHERE u.name = 'tap_' || p_user AND e.name = 'tap_' || p_event ORDER BY b.log_seq DESC LIMIT 1);
$$;
-- "leader state/beers|events.current_leader"
CREATE FUNCTION pg_temp.leader(p_event TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT COALESCE(ls.name || '/' || l.beer_count, 'none') || '|' || COALESCE(cl.name, 'none')
    FROM public.events e
    LEFT JOIN public.event_leader_state l ON l.event_id = e.id
    LEFT JOIN public.users ls ON ls.id = l.user_id
    LEFT JOIN public.users cl ON cl.id = e.current_leader
   WHERE e.name = 'tap_' || p_event;
$$;
-- "name=beers/points/lead_changes" by name
CREATE FUNCTION pg_temp.stats(p_event TEXT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT string_agg(u.name || '=' || s.beer_count || '/' || s.points || '/' || s.lead_changes, ',' ORDER BY u.name)
    FROM public.event_game_stats s JOIN public.users u ON u.id = s.user_id JOIN public.events e ON e.id = s.event_id
   WHERE e.name = 'tap_' || p_event;
$$;

-- Found on the simulator: 4 beers were ranked below 2 beers plus the lead bonus ---
SELECT pg_temp.log_beer('jonas', 'round', '18:00');
SELECT is(pg_temp.leader('round'), 'tap_jonas/1|tap_jonas', 'the first beer leads');
SELECT pg_temp.log_beer('lena', 'round', '18:10');
SELECT is(pg_temp.leader('round'), 'tap_jonas/1|tap_jonas', 'a tie does not take the lead');
SELECT pg_temp.log_beer('lena', 'round', '18:20');
SELECT is(pg_temp.leader('round'), 'tap_lena/2|tap_lena', 'more beers take the lead');
SELECT pg_temp.log_beer('jonas', 'round', '18:30');
SELECT is(pg_temp.leader('round'), 'tap_lena/2|tap_lena', 'at a tie the earlier last beer keeps the lead');
SELECT pg_temp.log_beer('jonas', 'round', '18:40');
SELECT is(pg_temp.leader('round'), 'tap_jonas/3|tap_jonas', '3 beers lead 2 beers with a lead bonus');
SELECT pg_temp.log_beer('jonas', 'round', '18:50');
SELECT is(pg_temp.leader('round'), 'tap_jonas/4|tap_jonas', 'the leader''s own beer keeps the lead');
SELECT is(pg_temp.stats('round'), 'tap_jonas=4/7/1,tap_lena=2/5/1', 'a beer stays 1 point, taking the lead stays 3');

-- Points of any origin never decide ----------------------------------------------
UPDATE public.event_game_stats SET points = 99 WHERE user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT pg_temp.log_beer('mira', 'round', '19:00');
SELECT is(pg_temp.leader('round'), 'tap_jonas/4|tap_jonas', 'the most points do not lead');
SELECT is(pg_temp.stats('round'), 'tap_jonas=4/7/1,tap_lena=2/99/1,tap_mira=1/1/0', 'and nobody gets a bonus for them');

-- Deletes replay the round with the same rule --------------------------------------
SELECT pg_temp.remove_last_beer('mira', 'round');
SELECT is(pg_temp.stats('round'), 'tap_jonas=4/7/1,tap_lena=2/5/1', 'the replay gives the same standings as logging live');
SELECT is(pg_temp.leader('round'), 'tap_jonas/4|tap_jonas', 'the leader stays after somebody else''s delete');
SELECT pg_temp.remove_last_beer('jonas', 'round');
SELECT is(pg_temp.leader('round'), 'tap_jonas/3|tap_jonas', 'the leader state follows the deleted beer');
SELECT pg_temp.remove_last_beer('jonas', 'round');
SELECT is(pg_temp.leader('round'), 'tap_lena/2|tap_lena', 'back at the tie the earlier last beer leads');
SELECT is(pg_temp.stats('round'), 'tap_jonas=2/2/0,tap_lena=2/5/1', 'the takeover of the deleted beer no longer counts');

-- Same count, same time: user_id, whatever the insert order -------------------------
SELECT pg_temp.log_beer('mira', 'tie', '18:00');
SELECT pg_temp.log_beer('lena', 'tie', '18:00');
SELECT is(pg_temp.leader('tie'), 'tap_lena/1|tap_lena', 'the smaller user_id decides a complete tie');
SELECT pg_temp.log_beer('jonas', 'tie', '18:05');
SELECT pg_temp.remove_last_beer('jonas', 'tie');
SELECT is(pg_temp.leader('tie'), 'tap_lena/1|tap_lena', 'also after a replay');

-- Existing rounds: a leader chosen by points is corrected, the points stay ----------
SELECT pg_temp.log_beer('lena', 'old', '18:00');
SELECT pg_temp.log_beer('jonas', 'old', '18:10');
SELECT pg_temp.log_beer('jonas', 'old', '18:20');
UPDATE public.event_game_stats s SET points = 5, lead_changes = 1 FROM public.events e
 WHERE e.id = s.event_id AND e.name = 'tap_old' AND s.user_id = 'b0000000-0000-4000-8000-0000000000b1';
UPDATE public.event_leader_state SET user_id = 'b0000000-0000-4000-8000-0000000000b1', beer_count = 1, updated_at = '2000-01-01'
 WHERE event_id = 'e0000000-0000-4000-8000-0000000000e3';
UPDATE public.events SET current_leader = 'b0000000-0000-4000-8000-0000000000b1' WHERE name = 'tap_old';
CREATE TEMP TABLE notifications_before AS SELECT count(*) AS n FROM public.notifications;
SELECT is(public.refresh_event_leader('e0000000-0000-4000-8000-0000000000e3'), 'a0000000-0000-4000-8000-0000000000a1'::uuid, 'the correction returns the new leader');
SELECT is(pg_temp.leader('old'), 'tap_jonas/2|tap_jonas', 'the round gets the leader by beers');
SELECT is(pg_temp.stats('old'), 'tap_jonas=2/5/1,tap_lena=1/5/1', 'its points and lead changes stay');
SELECT is((SELECT count(*) FROM public.notifications), (SELECT n FROM notifications_before), 'the correction queues no notification');
UPDATE public.event_leader_state SET updated_at = '2000-01-01' WHERE event_id = 'e0000000-0000-4000-8000-0000000000e3';
SELECT public.refresh_event_leader('e0000000-0000-4000-8000-0000000000e3');
SELECT is((SELECT updated_at FROM public.event_leader_state WHERE event_id = 'e0000000-0000-4000-8000-0000000000e3'), '2000-01-01'::timestamptz, 'a second run changes nothing');
SELECT is(public.refresh_event_leader('e0000000-0000-4000-8000-0000000000e4'), NULL, 'a round without beers has no leader');
SELECT is(pg_temp.leader('empty'), 'none|none', 'and stays without one');

-- Rights ----------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.refresh_event_leader('e0000000-0000-4000-8000-0000000000e1')$$, '42501', NULL, 'clients cannot set the leader');
SELECT throws_ok($$SELECT public.recompute_event_game_stats('e0000000-0000-4000-8000-0000000000e1')$$, '42501', NULL, 'clients cannot replay a round');
RESET ROLE;
SELECT is((SELECT string_agg(p.proname, ',' ORDER BY p.proname) FROM pg_proc p
            WHERE p.pronamespace = 'public'::regnamespace AND p.prosecdef
              AND p.proconfig @> ARRAY['search_path=public, pg_temp']
              AND p.proname IN ('recompute_event_game_stats', 'refresh_event_leader', 'remove_speed_bonus_from_standings', 'update_event_game_stats')),
  'recompute_event_game_stats,refresh_event_leader,remove_speed_bonus_from_standings,update_event_game_stats', 'the stats functions stay SECURITY DEFINER with a fixed search_path');

SELECT * FROM finish();
ROLLBACK;
