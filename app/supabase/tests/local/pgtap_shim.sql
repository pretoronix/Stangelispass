-- Tiny subset of pgTAP (plan, ok, is, lives_ok, throws_ok, finish) so the
-- tests in app/supabase/tests/database/*.test.sql can run on a plain local
-- Postgres without the pgtap extension. Loaded by
-- app/scripts/verify-migrations-local.sh only when `CREATE EXTENSION pgtap`
-- is not possible. `supabase test db` uses the real pgTAP instead.
--
-- Signatures match pgTAP for the forms the tests use. The test counter lives in
-- a transaction-local GUC so it works after `SET LOCAL ROLE anon/authenticated`.

CREATE OR REPLACE FUNCTION public.__tap_next() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  n integer := COALESCE(NULLIF(current_setting('tap.n', true), ''), '0')::integer + 1;
BEGIN
  PERFORM set_config('tap.n', n::text, true);
  RETURN n;
END$$;

CREATE OR REPLACE FUNCTION public.__tap_result(passed boolean, descr text, diag text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  n integer := public.__tap_next();
BEGIN
  IF NOT passed THEN
    PERFORM set_config('tap.failed',
      (COALESCE(NULLIF(current_setting('tap.failed', true), ''), '0')::integer + 1)::text, true);
  END IF;
  RETURN (CASE WHEN passed THEN 'ok ' ELSE 'not ok ' END) || n || ' - ' || COALESCE(descr, '')
    || CASE WHEN passed OR diag IS NULL THEN '' ELSE E'\n# ' || diag END;
END$$;

CREATE OR REPLACE FUNCTION public.plan(integer) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('tap.n', '0', true);
  PERFORM set_config('tap.failed', '0', true);
  PERFORM set_config('tap.planned', $1::text, true);
  RETURN '1..' || $1;
END$$;

CREATE OR REPLACE FUNCTION public.ok(boolean, text) RETURNS text
LANGUAGE sql AS $$ SELECT public.__tap_result(COALESCE($1, false), $2) $$;

CREATE OR REPLACE FUNCTION public.is(anyelement, anyelement, text) RETURNS text
LANGUAGE sql AS $$
  SELECT public.__tap_result($1 IS NOT DISTINCT FROM $2, $3,
    'have: ' || COALESCE($1::text, 'NULL') || ' want: ' || COALESCE($2::text, 'NULL'))
$$;

CREATE OR REPLACE FUNCTION public.lives_ok(text, text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE $1;
  RETURN public.__tap_result(true, $2);
EXCEPTION WHEN OTHERS THEN
  RETURN public.__tap_result(false, $2, 'died: ' || SQLSTATE || ' ' || SQLERRM);
END$$;

CREATE OR REPLACE FUNCTION public.throws_ok(text, char(5), text, text) RETURNS text
LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE $1;
  RETURN public.__tap_result(false, $4, 'no exception raised');
EXCEPTION WHEN OTHERS THEN
  IF ($2 IS NULL OR SQLSTATE = $2) AND ($3 IS NULL OR SQLERRM = $3) THEN
    RETURN public.__tap_result(true, $4);
  END IF;
  RETURN public.__tap_result(false, $4, 'caught: ' || SQLSTATE || ' ' || SQLERRM);
END$$;

CREATE OR REPLACE FUNCTION public.finish() RETURNS SETOF text
LANGUAGE plpgsql AS $$
DECLARE
  run integer := COALESCE(NULLIF(current_setting('tap.n', true), ''), '0')::integer;
  planned integer := COALESCE(NULLIF(current_setting('tap.planned', true), ''), '0')::integer;
  failed integer := COALESCE(NULLIF(current_setting('tap.failed', true), ''), '0')::integer;
BEGIN
  IF run <> planned THEN
    RETURN NEXT 'not ok - # Looks like you planned ' || planned || ' tests but ran ' || run;
  END IF;
  IF failed > 0 THEN
    RETURN NEXT '# Looks like you failed ' || failed || ' test(s) of ' || run;
  END IF;
  RETURN;
END$$;

GRANT EXECUTE ON FUNCTION public.__tap_next(), public.__tap_result(boolean, text, text),
  public.plan(integer), public.ok(boolean, text), public.is(anyelement, anyelement, text),
  public.lives_ok(text, text), public.throws_ok(text, char(5), text, text), public.finish()
  TO PUBLIC;
