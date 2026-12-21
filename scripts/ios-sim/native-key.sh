#!/usr/bin/env bash
# Hash of everything that ends up in the native part of the app. Unchanged hash:
# the cached build is reused and only the JavaScript is replaced.
set -euo pipefail
cd "$(dirname "$0")/../.."
{
  xcodebuild -version 2>/dev/null || true
  for file in package-lock.json app.json app.config.js scripts/ios-sim/build.sh; do
    [ -f "$file" ] && shasum -a 256 "$file"
  done
  # icons and splash images are compiled into the app
  if [ -d assets ]; then find assets -type f -print0 | LC_ALL=C sort -z | xargs -0 shasum -a 256; fi
} | shasum -a 256 | cut -c1-20
