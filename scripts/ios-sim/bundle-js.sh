#!/usr/bin/env bash
# Replaces the JavaScript and its assets inside the cached app.
set -euo pipefail
cd "$(dirname "$0")/../.."
app=$(ls -d .ios-sim-build/*.app | head -n 1)
entry=$(node -e "require('expo/scripts/resolveAppEntry')" "$PWD" ios absolute | tail -n 1)
rm -rf "$app/assets" "$app/main.jsbundle"
npx expo export:embed --platform ios --dev false --minify false --bytecode \
  --entry-file "$entry" --bundle-output "$app/main.jsbundle" --assets-dest "$app"
test -s "$app/main.jsbundle"
codesign --force --sign - --preserve-metadata=identifier,entitlements,flags "$app"
