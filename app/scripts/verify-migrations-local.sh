#!/usr/bin/env bash
# Apply ALL migrations to a throwaway local Postgres and run the database tests.
#
# For machines without Docker (where `supabase start && supabase db reset &&
# supabase test db` is not possible). Needs a local Postgres >= 15 toolchain
# (initdb, pg_ctl, psql), e.g. `brew install postgresql@15`.
#
# What it does:
#   1. initdb a temporary cluster (deleted afterwards), start it on a free port
#   2. load supabase/tests/local/supabase_shim.sql (roles, auth.uid(), default grants)
#   3. apply every file in supabase/migrations/ in filename order (= CLI order)
#   4. apply the migrations from RERUN_FROM on (default: the 2026-12 hardening
#      set) a SECOND time to prove they are re-runnable. Some older, already
#      live migrations (e.g. 014, 20260212001334) are not re-runnable and are
#      left untouched on purpose.
#   5. run supabase/tests/database/*.test.sql (pgTAP, or a small shim if the
#      pgtap extension is not installed) and fail on any "not ok"
#   6. staging seed (skip with --no-seed): check that scripts/seed-staging.sql
#      refuses to run without `app.env=staging`, apply it twice (idempotency),
#      then run supabase/tests/seed/*.test.sql
#
# Usage: ./scripts/verify-migrations-local.sh [--no-seed]
#
# It never touches a remote database.

set -euo pipefail

RUN_SEED=1
for arg in "$@"; do
  case "$arg" in
    --no-seed) RUN_SEED=0 ;;
    -h|--help) echo "Usage: $0 [--no-seed]"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MIGRATIONS_DIR="$APP_DIR/supabase/migrations"
TESTS_DIR="$APP_DIR/supabase/tests/database"
SEED_TESTS_DIR="$APP_DIR/supabase/tests/seed"
SEED_FILE="$APP_DIR/scripts/seed-staging.sql"
LOCAL_DIR="$APP_DIR/supabase/tests/local"
PORT="${VERIFY_PG_PORT:-54329}"
RERUN_FROM="${RERUN_FROM:-20261219000100}"

for bin in initdb pg_ctl psql; do
  command -v "$bin" >/dev/null 2>&1 || { echo "Missing $bin (install postgresql@15)" >&2; exit 1; }
done

WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/verify-migrations.XXXXXX")"
PGDATA="$WORK_DIR/data"
cleanup() {
  pg_ctl -D "$PGDATA" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

initdb -D "$PGDATA" -U postgres --auth=trust --no-locale -E UTF8 >"$WORK_DIR/initdb.log"
pg_ctl -D "$PGDATA" -o "-p $PORT -k $WORK_DIR -c listen_addresses=''" -l "$WORK_DIR/pg.log" -w start >/dev/null

PSQL=(psql -X -q -v ON_ERROR_STOP=1 -h "$WORK_DIR" -p "$PORT" -U postgres -d postgres)

"${PSQL[@]}" -c 'ALTER DATABASE postgres SET search_path = "$user", public, extensions;'
"${PSQL[@]}" -f "$LOCAL_DIR/supabase_shim.sql" 2>&1 | grep -v -E 'wal_level|HINT:' || true

apply_all() {
  local pass="$1" from="${2:-}"
  for f in "$MIGRATIONS_DIR"/*.sql; do
    if [[ -n "$from" && "$(basename "$f")" < "$from" ]]; then
      continue
    fi
    if ! out="$("${PSQL[@]}" -f "$f" 2>&1)"; then
      echo "FAIL ($pass): $(basename "$f")" >&2
      echo "$out" >&2
      exit 1
    fi
    echo "ok ($pass): $(basename "$f")"
  done
}

echo "== Applying migrations to a fresh database"
apply_all "fresh"
echo "== Re-applying migrations >= $RERUN_FROM (idempotency)"
apply_all "rerun" "$RERUN_FROM"

if "${PSQL[@]}" -c 'CREATE EXTENSION IF NOT EXISTS pgtap;' >/dev/null 2>&1; then
  echo "== Using pgTAP extension"
else
  echo "== pgTAP extension not available, loading local shim"
  "${PSQL[@]}" -f "$LOCAL_DIR/pgtap_shim.sql"
fi

status=0
shopt -s nullglob

run_tests() {
  local t out
  for t in "$@"; do
    echo "== $(basename "$t")"
    if ! out="$("${PSQL[@]}" -t -A -f "$t" 2>&1)"; then
      echo "$out"
      echo "ERROR running $(basename "$t")" >&2
      status=1
      continue
    fi
    echo "$out" | sed '/^$/d'
    if echo "$out" | grep -Eq '^not ok|Looks like you'; then
      status=1
    fi
  done
}

run_tests "$TESTS_DIR"/*.sql

if [[ "$RUN_SEED" -eq 1 ]]; then
  # Runs after the database tests (they roll back), so the seed lands on the
  # freshly migrated schema, like on staging.
  echo "== Staging seed: guard refuses without app.env=staging"
  if out="$("${PSQL[@]}" -f "$SEED_FILE" 2>&1)"; then
    echo "FAIL: seed ran without app.env=staging" >&2
    status=1
  elif ! echo "$out" | grep -q 'refusing: set app.env=staging'; then
    echo "$out" >&2
    echo "FAIL: seed failed for another reason than the guard" >&2
    status=1
  else
    echo "ok: guard refused"
  fi

  for pass in 1 2; do
    echo "== Staging seed: run $pass"
    if ! out="$("${PSQL[@]}" --single-transaction -c "SET app.env = 'staging';" -f "$SEED_FILE" 2>&1)"; then
      echo "$out" >&2
      echo "FAIL: seed run $pass" >&2
      exit 1
    fi
    echo "ok: seed run $pass"
  done

  run_tests "$SEED_TESTS_DIR"/*.sql
fi

if [[ "$status" -ne 0 ]]; then
  echo "DATABASE TESTS FAILED" >&2
else
  echo "ALL DATABASE TESTS PASSED"
fi
exit "$status"
