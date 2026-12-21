#!/usr/bin/env bash
# Runs on the GitHub Mac: installs the app on the iPhone and runs Maestro flows.
# Results go to ios-sim-out/ (uploaded as artifact).
set -euo pipefail
cd "$(dirname "$0")/../.."
root=$PWD
out=$root/ios-sim-out
mkdir -p "$out/screenshots"

MAESTRO_VERSION=2.14.0
MAESTRO_SHA256=8ec4d45b57d8fe1cabac5063fba93fe8badd1b0768a01918be2c192b28b96500

request=.maestro/.request.json
device='iPhone 17'
video=false
flows=()
if [ -f "$request" ]; then
  device=$(jq -r '.device // "iPhone 17"' "$request")
  video=$(jq -r '.video // false' "$request")
  while IFS= read -r flow; do flows+=("$root/$flow"); done < <(jq -r '.flows[]?' "$request")
fi
if [ "${#flows[@]}" -eq 0 ]; then flows=("$root"/.maestro/*.yaml); fi

# The first boot takes minutes and slows down everything else on this small Mac,
# so it starts after the build and overlaps only with the download of Maestro.
udid=$(xcrun simctl create agent-sim "$device")
echo "$(date +%T) booting $device ($udid)"
xcrun simctl boot "$udid"

tools=$(mktemp -d)
curl -fsSL --retry 3 -o "$tools/maestro.zip" \
  "https://github.com/mobile-dev-inc/maestro/releases/download/cli-$MAESTRO_VERSION/maestro.zip"
echo "$MAESTRO_SHA256  $tools/maestro.zip" | shasum -a 256 -c -
unzip -q "$tools/maestro.zip" -d "$tools"
export PATH="$tools/maestro/bin:$PATH"

app=$(ls -d "$root"/.ios-sim-build/*.app | head -n 1)
bundle_id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
process=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Info.plist")

xcrun simctl bootstatus "$udid" > /dev/null
# German for apps started from now on (dates, pickers). System dialogs and the
# keyboard stay English, changing them would need a slow restart.
xcrun simctl spawn "$udid" defaults write -g AppleLanguages -array de-DE
xcrun simctl spawn "$udid" defaults write -g AppleLocale -string de_DE
echo "$(date +%T) simulator ready, installing $bundle_id"
xcrun simctl install "$udid" "$app"

server_pid=''
if [ -f scripts/ios-sim/mock-server.mjs ]; then
  node scripts/ios-sim/mock-server.mjs > "$out/mock-server.log" 2>&1 &
  server_pid=$!
fi

# A freshly booted simulator indexes and migrates in the background. Under that
# load typed characters get lost, so wait (at most 4 minutes) until it is quiet.
for _ in $(seq 1 24); do
  idle=$(top -l 2 -n 0 -s 5 | awk '/CPU usage/ { value = $7 } END { print int(value) }')
  if [ "${idle:-0}" -ge 60 ]; then break; fi
  sleep 5
done
echo "$(date +%T) starting flows (CPU idle: ${idle:-?} %)"

started=$(date '+%Y-%m-%d %H:%M:%S')
video_pid=''
if [ "$video" = true ]; then
  xcrun simctl io "$udid" recordVideo --codec h264 --force "$out/video.mp4" > /dev/null 2>&1 &
  video_pid=$!
fi

status=0
maestro --udid "$udid" test --format junit --output "$out/report.xml" \
  --debug-output "$out/maestro" --flatten-debug-output "${flows[@]}" \
  2>&1 | tee "$out/maestro.log" || status=$?

# Maestro sorts by flow: maestro/<flow>/{takeScreenshot,screenshots}/*.png,
# the second one holds the screen of a failed step.
for flow_dir in "$out"/maestro/*/; do
  name=$(basename "$flow_dir")
  for picture in "$flow_dir"takeScreenshot/*.png; do
    if [ -f "$picture" ]; then mv "$picture" "$out/screenshots/$name-$(basename "$picture")"; fi
  done
  for elements in "$flow_dir"screen-hierarchy/*.json; do
    if [ -f "$elements" ]; then cp "$elements" "$out/$name-FAILED-elements.json"; fi
  done
  for picture in "$flow_dir"screenshots/*.png; do
    if [ -f "$picture" ]; then mv "$picture" "$out/screenshots/$name-FAILED-$(basename "$picture")"; fi
  done
done
# complete system log, about 100 MB
find "$out/maestro" -name 'device-*.log' -delete

xcrun simctl io "$udid" screenshot "$out/screenshots/zz-end.png" || true

if [ -n "$video_pid" ]; then
  kill -INT "$video_pid" 2> /dev/null || true
  wait "$video_pid" 2> /dev/null || true
fi
if [ -n "$server_pid" ]; then kill "$server_pid" 2> /dev/null || true; fi
xcrun simctl spawn "$udid" log show --style compact --start "$started" \
  --predicate "process == \"$process\" AND (((messageType == error OR messageType == fault) AND NOT subsystem BEGINSWITH \"com.apple\" AND NOT sender == \"CoreHaptics\") OR subsystem == \"com.facebook.react.log\")" \
  > "$out/app.log" 2> /dev/null || true
find "$HOME/Library/Logs/DiagnosticReports" -name "$process*.ips" -exec cp {} "$out/" \; 2> /dev/null || true

exit "$status"
