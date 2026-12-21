#!/usr/bin/env bash
# Runs on the GitHub Mac: builds the release app for the simulator into .ios-sim-build/.
set -euo pipefail
cd "$(dirname "$0")/../.."

# Without this the app could replace the code under test with a published EAS update.
node -e '
  const fs = require("fs");
  const config = JSON.parse(fs.readFileSync("app.json", "utf8"));
  config.expo.updates = { ...config.expo.updates, enabled: false };
  fs.writeFileSync("app.json", JSON.stringify(config, null, 2));
'
CI=1 npx expo prebuild --platform ios --no-install
(cd ios && pod install)

workspace=$(ls -d ios/*.xcworkspace | head -n 1)
scheme=$(basename "$workspace" .xcworkspace)
mkdir -p ios-sim-out
set +e
xcodebuild -workspace "$workspace" -scheme "$scheme" -configuration Release \
  -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ios/build ARCHS=arm64 ONLY_ACTIVE_ARCH=YES \
  COMPILER_INDEX_STORE_ENABLE=NO build > ios-sim-out/xcodebuild.log 2>&1
status=$?
set -e
if [ "$status" -ne 0 ]; then
  grep -E 'error:|\*\* BUILD' ios-sim-out/xcodebuild.log | head -n 40 || true
  tail -n 40 ios-sim-out/xcodebuild.log
  exit "$status"
fi
rm ios-sim-out/xcodebuild.log

rm -rf .ios-sim-build
mkdir -p .ios-sim-build
cp -R ios/build/Build/Products/Release-iphonesimulator/"$scheme".app .ios-sim-build/
