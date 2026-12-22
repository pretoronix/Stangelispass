#!/usr/bin/env bash
# Runs all pgTAP suites against a throwaway Postgres container (ADR 0009).
# No network, no contact with staging or production; the container is removed on exit.
# storage.* is stubbed, so storage policies are only checked for syntax.
# Usage: app/scripts/db-test-local.sh
set -euo pipefail
cd "$(dirname "$0")/../supabase"

IMAGE="${SUPABASE_PG_IMAGE:-public.ecr.aws/supabase/postgres:17.6.1.063}"
NAME="stangelispass-pgtap-$$"
OUT="$(mktemp -d)"
trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true; rm -rf "$OUT"' EXIT

docker run -d --name "$NAME" --network none -m 1g -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
db() { docker exec -i -e PGPASSWORD=postgres "$NAME" psql -h 127.0.0.1 -d postgres -q "$@"; }

ready=0
for _ in $(seq 60); do
  if docker logs "$NAME" 2>&1 | grep "init process complete" >/dev/null && db -U postgres -c 'select 1' >/dev/null 2>&1; then
    ready=1; break
  fi
  sleep 1
done
[ "$ready" = 1 ] || { echo "Postgres did not start"; exit 1; }

# The bare image lacks what the auth and storage services normally create.
db -U supabase_admin -v ON_ERROR_STOP=1 >/dev/null 2>"$OUT/setup" <<'SQL' || { cat "$OUT/setup"; exit 1; }
ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS is_anonymous boolean DEFAULT false;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE IF NOT EXISTS storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid default auth.uid());
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE storage.buckets OWNER TO postgres;
ALTER TABLE storage.objects OWNER TO postgres;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, postgres;
GRANT ALL ON storage.objects TO authenticated;
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
CREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;
SQL

for f in migrations/*.sql; do
  db -U postgres -v ON_ERROR_STOP=1 <"$f" >/dev/null 2>"$OUT/err" || { echo "MIGRATION FAILED: $f"; grep -v NOTICE "$OUT/err"; exit 1; }
done
echo "Migrations applied"

failed=0
for f in tests/database/*.sql; do
  db -U postgres -At <"$f" >"$OUT/tap" 2>&1 || true
  if grep '^not ok' "$OUT/tap" | grep -qv '# TODO' || grep -qE '^(ERROR|FATAL|psql):|^# Looks like' "$OUT/tap" || ! grep -q '^1\.\.' "$OUT/tap"; then
    failed=1; echo "FAIL $(basename "$f")"; grep -vE '^ok ' "$OUT/tap" | head -30
  else
    echo "PASS $(basename "$f") ($(grep -c '^ok ' "$OUT/tap") ok, $(grep -c '^not ok' "$OUT/tap" || true) known bugs)"
  fi
done
exit "$failed"
