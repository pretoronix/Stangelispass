-- User-generated content moderation (App Store Guideline 1.2), migration
-- 20261219002000_ugc_reports_blocks.sql.
--
-- Fixtures: A owns pa, B owns pb (author of the comments) and both are in the
-- same round; C owns admin profile pc. Everything is rolled back.

BEGIN;
SELECT plan(58);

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
   'b0000000-0000-4000-8000-0000000000b1', 'rude words'),
  ('90000000-0000-4000-8000-000000000092', 'f0000000-0000-4000-8000-0000000000f1',
   'b0000000-0000-4000-8000-0000000000b1', 'second comment');
INSERT INTO public.event_memberships (event_id, user_id, role, status) VALUES
  ('e0000000-0000-4000-8000-0000000000e1', 'a0000000-0000-4000-8000-0000000000a1', 'member', 'active');

-- ---------------------------------------------------------------------------
-- anon: no access at all
-- ---------------------------------------------------------------------------
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true);

SELECT throws_ok($$SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'comment', '90000000-0000-4000-8000-000000000091', 'spam', NULL)$$,
  '42501', NULL, 'anon cannot call report_content');
SELECT throws_ok($$SELECT * FROM public.content_reports$$,
  '42501', NULL, 'anon cannot read content_reports');
SELECT throws_ok($$SELECT * FROM public.user_blocks$$,
  '42501', NULL, 'anon cannot read user_blocks');
SELECT throws_ok($$SELECT public.admin_delete_comment('90000000-0000-4000-8000-000000000091')$$,
  '42501', NULL, 'anon cannot call admin_delete_comment');

-- ---------------------------------------------------------------------------
-- A reports content
-- ---------------------------------------------------------------------------
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);

SELECT throws_ok($$SELECT public.report_content('b0000000-0000-4000-8000-0000000000b1', 'comment', '90000000-0000-4000-8000-000000000091', 'spam', NULL)$$,
  '42501', NULL, 'A cannot report in the name of B''s profile');
SELECT throws_ok($$SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'comment', '90000000-0000-4000-8000-000000000091', 'boring', NULL)$$,
  '22023', NULL, 'unknown reason is rejected');
SELECT throws_ok($$SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'beer', '90000000-0000-4000-8000-000000000091', 'spam', NULL)$$,
  '22023', NULL, 'unknown target type is rejected');
SELECT throws_ok($$SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'comment', '90000000-0000-4000-8000-000000000091', 'other', repeat('x', 501))$$,
  '22023', NULL, 'notes longer than 500 characters are rejected');
SELECT is((SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'comment',
            '90000000-0000-4000-8000-0000000000ff', 'spam', NULL) ->> 'reason'),
  'target_not_found', 'reporting a missing comment returns target_not_found');

SELECT is((SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'comment',
            '90000000-0000-4000-8000-000000000091', 'harassment', 'not ok') ->> 'ok'),
  'true', 'A can report B''s comment');
SELECT is((SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'comment',
            '90000000-0000-4000-8000-000000000091', 'spam', NULL) ->> 'ok'),
  'true', 'reporting the same comment again succeeds (idempotent)');
SELECT is((SELECT count(*)::int FROM public.content_reports),
  1, 'a repeated report does not create a second open report');
SELECT is((SELECT target_text || '/' || target_user_id::text FROM public.content_reports),
  'rude words/b0000000-0000-4000-8000-0000000000b1', 'the report snapshots the comment text and author');
SELECT is((SELECT public.report_content('a0000000-0000-4000-8000-0000000000a1', 'profile',
            'b0000000-0000-4000-8000-0000000000b1', 'inappropriate', NULL) ->> 'ok'),
  'true', 'A can report B''s profile');
SELECT is((SELECT count(*)::int FROM public.list_my_reported_content()),
  2, 'A sees its own reported targets (used to hide them immediately)');

SELECT throws_ok($$INSERT INTO public.content_reports (reporter_id, target_type, target_id, reason) VALUES ('a0000000-0000-4000-8000-0000000000a1', 'comment', '90000000-0000-4000-8000-000000000092', 'spam')$$,
  '42501', NULL, 'clients cannot insert reports directly');
SELECT throws_ok($$UPDATE public.content_reports SET status = 'dismissed'$$,
  '42501', NULL, 'clients cannot change report status directly');
SELECT throws_ok($$SELECT * FROM public.admin_list_content_reports('open')$$,
  '42501', NULL, 'a regular identity cannot list reports');
SELECT throws_ok($$SELECT public.admin_delete_comment('90000000-0000-4000-8000-000000000091')$$,
  '42501', NULL, 'a regular identity cannot use admin_delete_comment');
SELECT throws_ok($$SELECT public.resolve_content_report((SELECT id FROM public.content_reports LIMIT 1), 'dismiss')$$,
  '42501', NULL, 'a regular identity cannot resolve reports');

-- ---------------------------------------------------------------------------
-- B cannot see A's reports
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.content_reports), 0, 'B cannot read A''s reports');
SELECT is((SELECT count(*)::int FROM public.list_my_reported_content()), 0, 'B has no reported targets');

-- ---------------------------------------------------------------------------
-- admin identity C moderates
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims',
  '{"sub":"cccccccc-0000-4000-8000-000000000003","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.admin_list_content_reports('open')),
  2, 'the admin identity lists all open reports');
SELECT is((SELECT reporter_name FROM public.admin_list_content_reports('open') WHERE target_type = 'comment'),
  'tap_pa', 'the report list includes the reporter name');
SELECT is((SELECT public.resolve_content_report(
            (SELECT id FROM public.content_reports WHERE target_type = 'comment'), 'delete_content') ->> 'ok'),
  'true', 'the admin can resolve a comment report by deleting the comment');
SELECT is((SELECT count(*)::int FROM public.comments WHERE id = '90000000-0000-4000-8000-000000000091'),
  0, 'the reported comment is deleted');
SELECT is((SELECT status FROM public.content_reports WHERE target_type = 'comment'),
  'actioned', 'the comment report is marked actioned');
SELECT throws_ok($$SELECT public.resolve_content_report((SELECT id FROM public.content_reports WHERE target_type = 'profile'), 'delete_content')$$,
  '22023', NULL, 'profiles cannot be deleted through a report');
SELECT is((SELECT public.resolve_content_report(
            (SELECT id FROM public.content_reports WHERE target_type = 'profile'), 'dismiss') ->> 'ok'),
  'true', 'the admin can dismiss a report');
SELECT is((SELECT count(*)::int FROM public.admin_list_content_reports('open')),
  0, 'no open reports remain');
SELECT is((SELECT public.admin_delete_comment('90000000-0000-4000-8000-000000000092') ->> 'deleted'),
  'true', 'the admin identity can delete any comment');

-- ---------------------------------------------------------------------------
-- blocks: per identity, scoped to auth.uid()
-- ---------------------------------------------------------------------------
SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT lives_ok($$INSERT INTO public.user_blocks (blocked_user_id) VALUES ('b0000000-0000-4000-8000-0000000000b1')$$,
  'A can block B');
SELECT is((SELECT owner_auth_id FROM public.user_blocks),
  'aaaaaaaa-0000-4000-8000-000000000001'::uuid, 'the block belongs to A''s identity');
SELECT throws_ok($$INSERT INTO public.user_blocks (owner_auth_id, blocked_user_id) VALUES ('bbbbbbbb-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-0000000000c1')$$,
  '42501', NULL, 'A cannot create blocks for another identity');

SELECT set_config('request.jwt.claims',
  '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.user_blocks), 0, 'B cannot see A''s blocks');
DELETE FROM public.user_blocks;

SELECT set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
SELECT is((SELECT count(*)::int FROM public.user_blocks), 1, 'B cannot delete A''s blocks');
DELETE FROM public.user_blocks WHERE blocked_user_id = 'b0000000-0000-4000-8000-0000000000b1';
SELECT is((SELECT count(*)::int FROM public.user_blocks), 0, 'A can unblock');

-- ---------------------------------------------------------------------------
-- comment filter (same rules as src/services/contentFilter.ts)
-- ---------------------------------------------------------------------------
RESET ROLE;
SELECT is(public.contains_objectionable_text(t), false, 'accepted: ' || quote_nullable(t))
  FROM unnest(ARRAY[NULL, '', 'Prost!', 'Scunthorpe', 'Spass', 'shit, Scheisse', 'class assessment',
                    'Öfick', 'schöne Grüsse 🍻', 'a b c']) AS t;
SELECT is(public.contains_objectionable_text(t), true, 'rejected: ' || t)
  FROM unnest(ARRAY['fuck you', 'FUUUUCK', 'f u c k', 'f*u*c*k', '$hit b1tch', 'ARSCHLÖCHER', 'abgefuckt']) AS t;
SET LOCAL ROLE authenticated;
SELECT throws_ok($$SELECT public.contains_objectionable_text('x')$$, '42501', NULL, 'the filter function is internal');
SELECT throws_ok($$INSERT INTO public.comments (beer_id, user_id, text) VALUES ('f0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000a1', 'fuck you')$$,
  '22023', NULL, 'an objectionable comment is rejected');
SELECT lives_ok($$INSERT INTO public.comments (id, beer_id, user_id, text) VALUES ('90000000-0000-4000-8000-000000000093', 'f0000000-0000-4000-8000-0000000000f1', 'a0000000-0000-4000-8000-0000000000a1', 'Prost!')$$,
  'a friendly comment is accepted');
SELECT throws_ok($$UPDATE public.comments SET text = 'fuck you' WHERE id = '90000000-0000-4000-8000-000000000093'$$,
  '22023', NULL, 'a comment cannot be edited into an objectionable one');

RESET ROLE;
SELECT * FROM finish();
ROLLBACK;
