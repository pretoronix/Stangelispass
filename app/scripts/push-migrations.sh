#!/usr/bin/env bash
# Supabase migration push script (non-interactive).
#
# Secrets are NOT stored in this file. Provide them via the environment:
#   SUPABASE_PROJECT_REF   project ref of the target Supabase project
#   SUPABASE_DB_PASSWORD   database password (rotate it if it was ever committed)
#
# Usage (from anywhere):
#   ./scripts/push-migrations.sh --dry-run   # list what would be applied, change nothing
#   ./scripts/push-migrations.sh --yes       # actually apply pending migrations
#
# Without --yes or --dry-run the script refuses to run, so it never writes to a
# database by accident and never waits for interactive input (agent/CI safe).

set -euo pipefail

usage() {
  echo "Usage: $0 (--dry-run | --yes)" >&2
}

MODE=""
for arg in "$@"; do
  case "$arg" in
    --dry-run) MODE="dry-run" ;;
    --yes|-y) MODE="apply" ;;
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
for var in SUPABASE_PROJECT_REF SUPABASE_DB_PASSWORD; do
  if [[ -z "${!var:-}" ]]; then
    echo "Missing required environment variable: $var" >&2
    missing=1
  fi
done
if [[ "$missing" -ne 0 ]]; then
  exit 1
fi

if ! command -v supabase >/dev/null 2>&1; then
  echo "Supabase CLI not found (install: brew install supabase/tap/supabase)." >&2
  exit 1
fi

# Run from app/ (the directory that contains supabase/), wherever the script is called from.
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$APP_DIR"
echo "Working directory: $APP_DIR"

echo "Linking project (no-op if already linked)..."
supabase link --project-ref "$SUPABASE_PROJECT_REF" --password "$SUPABASE_DB_PASSWORD" >/dev/null

echo "Migration status (Local vs Remote):"
supabase migration list --linked --password "$SUPABASE_DB_PASSWORD"

if [[ "$MODE" == "dry-run" ]]; then
  echo "Dry run: migrations that would be applied:"
  supabase db push --linked --dry-run --password "$SUPABASE_DB_PASSWORD"
  exit 0
fi

echo "Applying pending migrations..."
supabase db push --linked --yes --password "$SUPABASE_DB_PASSWORD"

echo "Migration status after push:"
supabase migration list --linked --password "$SUPABASE_DB_PASSWORD"
echo "Done."
