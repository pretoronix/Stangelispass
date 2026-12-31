-- Organizers moderate the comments of their round, and the word filter knows the
-- French word for a delay (migration 20261231001300).
--
-- Fixtures: round A with host H, admin A, member M and R, who was admin there and
-- was removed; round B with host B. O is the operator. Everything is rolled back.

BEGIN;
SELECT plan(46);

INSERT INTO auth.users (id, is_anonymous)
  SELECT ('a8000000-0000-4000-8000-00000000000' || n)::uuid, true FROM generate_series(1, 6) n;
INSERT INTO public.users (id, name, is_admin, owner_auth_id) VALUES
  ('b8000000-0000-4000-8000-000000000001', 'tap_host',     false, 'a8000000-0000-4000-8000-000000000001'),
  ('b8000000-0000-4000-8000-000000000002', 'tap_admin',    false, 'a8000000-0000-4000-8000-000000000002'),
  ('b8000000-0000-4000-8000-000000000003', 'tap_member',   false, 'a8000000-0000-4000-8000-000000000003'),
  ('b8000000-0000-4000-8000-000000000004', 'tap_removed',  false, 'a8000000-0000-4000-8000-000000000004'),
  ('b8000000-0000-4000-8000-000000000005', 'tap_other',    false, 'a8000000-0000-4000-8000-000000000005'),
  ('b8000000-0000-4000-8000-000000000006', 'tap_operator', true,  'a8000000-0000-4000-8000-000000000006');
INSERT INTO public.events (id, name, created_by, is_active) VALUES
  ('e8000000-0000-4000-8000-000000000001', 'tap_round_a', 'b8000000-0000-4000-8000-000000000001', true),
  ('e8000000-0000-4000-8000-000000000002', 'tap_round_b', 'b8000000-0000-4000-8000-000000000005', true);
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000002', 'admin',  'active'),
  ('e8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000003', 'member', 'active'),
  ('e8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000004', 'admin',  'removed');
INSERT INTO public.beers (id, user_id, event_id) VALUES
  ('d8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000003', 'e8000000-0000-4000-8000-000000000001'),
  ('d8000000-0000-4000-8000-000000000002', 'b8000000-0000-4000-8000-000000000005', 'e8000000-0000-4000-8000-000000000002'),
  ('d8000000-0000-4000-8000-000000000003', 'b8000000-0000-4000-8000-000000000003', NULL);
INSERT INTO public.comments (id, beer_id, user_id, text)
  SELECT ('c8000000-0000-4000-8000-00000000000' || n)::uuid,
         ('d8000000-0000-4000-8000-00000000000' || CASE n WHEN 4 THEN 2 WHEN 5 THEN 3 ELSE 1 END)::uuid,
         'b8000000-0000-4000-8000-000000000003', 'cheers' FROM generate_series(1, 5) n;
INSERT INTO public.content_reports (reporter_auth_id, reporter_id, target_type, target_id, target_user_id, reason) VALUES
  ('a8000000-0000-4000-8000-000000000005', 'b8000000-0000-4000-8000-000000000005', 'comment',
   'c8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000003', 'spam');

CREATE FUNCTION pg_temp.act_as(p_person INT) RETURNS TEXT LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claims',
    format('{"sub":"a8000000-0000-4000-8000-00000000000%s","role":"authenticated"}', p_person), true)
$$;
CREATE FUNCTION pg_temp.delete_comment(p_nr INT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT public.admin_delete_comment(('c8000000-0000-4000-8000-00000000000' || p_nr)::uuid)
$$;

-- 1. Comments of the own round ------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
SELECT throws_ok($$SELECT pg_temp.delete_comment(1)$$, '42501', NULL, 'a member cannot');
SELECT pg_temp.act_as(4);
SELECT throws_ok($$SELECT pg_temp.delete_comment(1)$$, '42501', NULL, 'nor can an admin who was removed');
SELECT pg_temp.act_as(5);
SELECT throws_ok($$SELECT pg_temp.delete_comment(1)$$, '42501', NULL, 'nor can the host of another round');
SELECT pg_temp.act_as(1);
SELECT throws_ok($$SELECT pg_temp.delete_comment(4)$$, '42501', NULL, 'a host cannot in another round');
SELECT throws_ok($$SELECT pg_temp.delete_comment(5)$$, '42501', NULL, 'nor on a drink without a round');
SELECT throws_ok($$SELECT pg_temp.delete_comment(9)$$, '42501', NULL, 'nor for a comment that does not exist');
SELECT is(pg_temp.delete_comment(1), '{"ok": true, "deleted": true}'::jsonb, 'the host can in the own round');
SELECT pg_temp.act_as(2);
SELECT is(pg_temp.delete_comment(2), '{"ok": true, "deleted": true}'::jsonb, 'so can an admin of the round');
SELECT pg_temp.act_as(6);
SELECT is(pg_temp.delete_comment(4), '{"ok": true, "deleted": true}'::jsonb, 'the operator can in every round');
SELECT is(pg_temp.delete_comment(9), '{"ok": true, "deleted": false}'::jsonb, 'and may name a comment that is gone');
RESET ROLE;
SELECT is((SELECT string_agg(right(id::text, 1), ',' ORDER BY id) FROM public.comments WHERE id::text LIKE 'c8000000-%'), '3,5', 'the other comments stay');
SELECT is((SELECT status || '/' || resolved_by FROM public.content_reports WHERE target_id = 'c8000000-0000-4000-8000-000000000001'),
  'actioned/a8000000-0000-4000-8000-000000000001', 'an open report is closed');

-- 2. The word filter: the cases of src/services/__tests__/contentFilter.spec.ts -----------
SELECT is(public.contains_objectionable_text(t), false, 'allows: ' || t) FROM unnest(ARRAY[
  'Cheers everyone!', 'Prost zäme, das Bier ist super', 'Scunthorpe and Essex are nice', 'That was a classic pass',
  'Der Spass war gross', 'Hat jemand meinen Schlüssel gesehen?',
  'Je suis en retard', 'Désolé, EN RETARD!', 'J''ai un retard de dix minutes', 'le retard, au retard, de retard', ''
]) t;
SELECT is(public.contains_objectionable_text(t), true, 'rejects: ' || t) FROM unnest(ARRAY[
  'fuck you', 'you absolute CUNT', 'what a f*u*c*k move', 'fvck off', 'sh1t, you''re a b1tch', 'du Hurensohn',
  'so ein Wichser', 'Halt die Fresse, du Fotze', 'motherfucker', 'fuuuuck',
  'retard', 'you retard', 'du retard', 'what a retard', 'en total retard', 'retard en', 'le retards', 'un retarded',
  'en retaaard', 'en retard, you retard'
]) t;

-- 3. Where members write ---------------------------------------------------------------------
SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as(3);
SELECT lives_ok($$INSERT INTO public.comments (beer_id, user_id, text) VALUES
  ('d8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000003', 'Je suis en retard')$$, 'a delay can be commented');
SELECT throws_ok($$INSERT INTO public.comments (beer_id, user_id, text) VALUES
  ('d8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000003', 'you retard')$$, '22023', NULL, 'the insult cannot');
SELECT throws_ok($$SELECT public.contains_objectionable_text('x')$$, '42501', NULL, 'the filter itself is not for clients');

SELECT * FROM finish();
ROLLBACK;
