#!/usr/bin/env bash
# Push migrations (and optionally demo data + the IAP edge function) to the
# STAGING Supabase project. Runbook: docs/deployment/staging.md.
#
# Staging = screenshots + TestFlight testing. App Review uses PRODUCTION; for
# production use ./scripts/push-migrations.sh instead.
#
# Secrets are NOT stored in this file. Provide them via the environment:
#   SUPABASE_STAGING_REF          project ref of the staging project
#   SUPABASE_STAGING_DB_PASSWORD  database password of the staging project
# Optional (defaults = direct connection, which needs IPv6 or the IPv4 add-on;
# otherwise use the session pooler values from Dashboard → Connect):
#   SUPABASE_STAGING_DB_HOST      default db.<ref>.supabase.co
#                                 pooler e.g. aws-0-<region>.pooler.supabase.com
#   SUPABASE_STAGING_DB_PORT      default 5432 (session pooler is 5432 as well)
#   SUPABASE_STAGING_DB_USER      default postgres; pooler: postgres.<ref>
# --with-functions additionally needs `supabase login` (or SUPABASE_ACCESS_TOKEN).
#
# Usage (from anywhere):
#   ./scripts/push-staging.sh --dry-run [--seed] [--with-functions]   # show only
#   ./scripts/push-staging.sh --yes [--seed] [--with-functions]       # apply
#
#   --seed            after the push, load scripts/seed-staging.sql (demo data
#                     for the screenshots; re-running resets it) via psql with
#                     `SET app.env = 'staging'` in one transaction
#   --with-functions  deploy the verify-iap-purchase edge function to staging
#
# Safety:
#   * refuses without --dry-run or --yes (never prompts: agent/CI safe)
#   * refuses if the ref/host/user point at production (rsduijvlwlyspilrjalm)
#   * never runs `supabase link`: it talks to staging via --db-url /
#     --project-ref, so the project app/supabase is linked to stays unchanged
#   * never prints the password or the database URL

set -euo pipefail

PRODUCTION_REF="rsduijvlwlyspilrjalm"

usage() {
  echo "Usage: $0 (--dry-run | --yes) [--seed] [--with-functions]" >&2
}

MODE=""
SEED=0
FUNCTIONS=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) MODE="dry-run" ;;
    --yes|-y) MODE="apply" ;;
    --seed) SEED=1 ;;
    --with-functions) FUNCTIONS=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; usage; exit 2 ;;
  esac
done

if [[ -z "$MODE" ]]; then
  echo "Refusing to run without --dry-run or --yes." >&2
  usage
  exit 2
fi

missing=0
for var in SUPABASE_STAGING_REF SUPABASE_STAGING_DB_PASSWORD; do
  if [[ -z "${!var:-}" ]]; then
    echo "Missing required environment variable: $var" >&2
    missing=1
  fi
done
if [[ "$missing" -ne 0 ]]; then
  exit 1
fi

REF="$SUPABASE_STAGING_REF"
DB_HOST="${SUPABASE_STAGING_DB_HOST:-db.$REF.supabase.co}"
DB_PORT="${SUPABASE_STAGING_DB_PORT:-5432}"
DB_USER="${SUPABASE_STAGING_DB_USER:-postgres}"

if [[ ! "$REF" =~ ^[a-z0-9]{20}$ ]]; then
  echo "SUPABASE_STAGING_REF does not look like a Supabase project ref." >&2
  exit 1
fi
for value in "$REF" "$DB_HOST" "$DB_USER"; do
  if [[ "$value" == *"$PRODUCTION_REF"* ]]; then
    echo "Refusing: this points at the PRODUCTION project ($PRODUCTION_REF)." >&2
    echo "Use ./scripts/push-migrations.sh for production." >&2
    exit 1
  fi
done
# With the pooler the host is shared, so the user carries the ref: make sure
# it is the staging ref.
if [[ "$DB_USER" == postgres.* && "$DB_USER" != "postgres.$REF" ]]; then
  echo "Refusing: SUPABASE_STAGING_DB_USER ($DB_USER) does not match SUPABASE_STAGING_REF." >&2
  exit 1
fi

if ! command -v supabase >/dev/null 2>&1; then
  echo "Supabase CLI not found (install: brew install supabase/tap/supabase)." >&2
  exit 1
fi
if [[ "$SEED" -eq 1 ]] && ! command -v psql >/dev/null 2>&1; then
  echo "psql not found (needed for --seed; install: brew install libpq or postgresql@15)." >&2
  exit 1
fi
if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 not found (used to URL-encode the database password)." >&2
  exit 1
fi

# Run from app/ (the directory that contains supabase/), wherever the script is called from.
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
echo "Working directory: $APP_DIR"
echo "Target: STAGING project $REF ($DB_USER@$DB_HOST:$DB_PORT)"

ENCODED_PASSWORD="$(SUPABASE_STAGING_DB_PASSWORD="$SUPABASE_STAGING_DB_PASSWORD" \
  python3 -c 'import os, urllib.parse; print(urllib.parse.quote(os.environ["SUPABASE_STAGING_DB_PASSWORD"], safe=""))')"
DB_URL="postgresql://$DB_USER:$ENCODED_PASSWORD@$DB_HOST:$DB_PORT/postgres?sslmode=require"

echo "Migration status (Local vs Remote):"
supabase migration list --db-url "$DB_URL"

if [[ "$MODE" == "dry-run" ]]; then
  echo "Dry run: migrations that would be applied:"
  supabase db push --db-url "$DB_URL" --dry-run
  if [[ "$SEED" -eq 1 ]]; then
    echo "Dry run: would load scripts/seed-staging.sql (app.env=staging, one transaction)."
  fi
  if [[ "$FUNCTIONS" -eq 1 ]]; then
    echo "Dry run: would deploy edge function verify-iap-purchase to $REF."
  fi
  exit 0
fi

echo "Applying pending migrations to staging..."
supabase db push --db-url "$DB_URL" --yes

echo "Migration status after push:"
supabase migration list --db-url "$DB_URL"

if [[ "$SEED" -eq 1 ]]; then
  echo "Loading staging demo data (scripts/seed-staging.sql)..."
  PGPASSWORD="$SUPABASE_STAGING_DB_PASSWORD" PGSSLMODE=require psql \
    -X -q -v ON_ERROR_STOP=1 --single-transaction \
    -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres \
    -c "SET app.env = 'staging';" \
    -f "$APP_DIR/scripts/seed-staging.sql"
  echo "Seed loaded."
fi

if [[ "$FUNCTIONS" -eq 1 ]]; then
  echo "Deploying edge function verify-iap-purchase to staging..."
  supabase functions deploy verify-iap-purchase --project-ref "$REF"
fi

echo "Done."
