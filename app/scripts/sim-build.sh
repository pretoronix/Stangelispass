#!/usr/bin/env bash
# Local iOS Simulator build (Release, embedded JS bundle, no dev overlay) + launch.
#
# Usage (from anywhere):
#   app/scripts/sim-build.sh                      # offline dummy backend
#   EXPO_PUBLIC_SUPABASE_URL=https://<staging-ref>.supabase.co \
#   EXPO_PUBLIC_SUPABASE_ANON_KEY=<staging-anon-key> app/scripts/sim-build.sh
#
# Optional env: SIM_DEVICE (default "iPhone 17 Pro Max"), SKIP_PREBUILD=1,
#               SCREENSHOT=/path/to/out.png (take one screenshot after launch).
#
# app/.env points at PRODUCTION; explicit env vars take precedence over .env,
# and this script refuses to run against the production project.
set -euo pipefail

PROD_REF="rsduijvlwlyspilrjalm"
export EXPO_PUBLIC_SUPABASE_URL="${EXPO_PUBLIC_SUPABASE_URL:-http://127.0.0.1:9}"
export EXPO_PUBLIC_SUPABASE_ANON_KEY="${EXPO_PUBLIC_SUPABASE_ANON_KEY:-dummy}"
SIM_DEVICE="${SIM_DEVICE:-iPhone 17 Pro Max}"
BUNDLE_ID="com.stangelispass.app"

if [[ "$EXPO_PUBLIC_SUPABASE_URL" == *"$PROD_REF"* ]]; then
  echo "Refusing to build: EXPO_PUBLIC_SUPABASE_URL points at the production project ($PROD_REF)." >&2
  exit 1
fi

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"
echo "Supabase URL: $EXPO_PUBLIC_SUPABASE_URL"

if [[ "${SKIP_PREBUILD:-0}" != "1" ]]; then
  PKG_BACKUP="$(mktemp)"
  cp package.json "$PKG_BACKUP"
  CI=1 npx expo prebuild -p ios --clean
  # prebuild rewrites the ios/android scripts; restore the committed package.json
  cp "$PKG_BACKUP" package.json && rm -f "$PKG_BACKUP"
fi

WORKSPACE="$(ls -d ios/*.xcworkspace | head -1)"
SCHEME="$(basename "$WORKSPACE" .xcworkspace)"

xcodebuild -workspace "$WORKSPACE" -scheme "$SCHEME" -configuration Release \
  -sdk iphonesimulator -destination "platform=iOS Simulator,name=$SIM_DEVICE" \
  -derivedDataPath ios/build ONLY_ACTIVE_ARCH=YES build

APP_PATH="ios/build/Build/Products/Release-iphonesimulator/$SCHEME.app"

# Guard: the embedded bundle must not contain the production ref.
if grep -q "$PROD_REF" "$APP_PATH/main.jsbundle" 2>/dev/null; then
  echo "Embedded JS bundle references production ($PROD_REF); aborting before install." >&2
  exit 1
fi

xcrun simctl boot "$SIM_DEVICE" 2>/dev/null || true
xcrun simctl bootstatus "$SIM_DEVICE" -b
xcrun simctl install "$SIM_DEVICE" "$APP_PATH"
xcrun simctl launch "$SIM_DEVICE" "$BUNDLE_ID"

if [[ -n "${SCREENSHOT:-}" ]]; then
  sleep 8
  xcrun simctl io "$SIM_DEVICE" screenshot "$SCREENSHOT"
  sips -g pixelWidth -g pixelHeight "$SCREENSHOT"
fi
