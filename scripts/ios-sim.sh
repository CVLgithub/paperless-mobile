#!/usr/bin/env bash
# Runs the current working tree on an iPhone simulator at GitHub and downloads
# screenshots and logs.
#
#   scripts/ios-sim.sh                                   all flows in .maestro/
#   scripts/ios-sim.sh .maestro/smoke.yaml               only these flows
#   scripts/ios-sim.sh --device "iPhone 17 Pro Max" …    other device
#   scripts/ios-sim.sh --video …                         also record a video (slower)
#   scripts/ios-sim.sh --no-wait …                       only start, print the run id
#   scripts/ios-sim.sh --fetch <run-id>                  wait for a run, get its results
#
# The snapshot contains tracked and staged files plus everything in .maestro/.
# It is pushed to the PUBLIC repository (branch sim/run, overwritten every time);
# your branch and your index stay untouched. scripts/ios-sim/check-public.sh
# stops the push when it finds something that looks sensitive.
set -euo pipefail
cd "$(dirname "$0")/.."

usage() { sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; }

device='iPhone 17'
video=false
wait_for_run=1
run_id=''
flows=()
while [ $# -gt 0 ]; do
  case "$1" in
    --device) device=${2:?--device needs a name}; shift 2 ;;
    --video) video=true; shift ;;
    --no-wait) wait_for_run=0; shift ;;
    --fetch) run_id=${2:?--fetch needs a run id}; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    *)
      flow=${1#"$PWD"/}
      flow=${flow#./}
      case "$flow" in .maestro/*) ;; *) echo "Flows must be in .maestro/: $1" >&2; exit 2 ;; esac
      [ -f "$flow" ] || { echo "No such flow: $flow" >&2; exit 2; }
      flows+=("$flow"); shift ;;
  esac
done

for tool in git gh jq; do command -v "$tool" > /dev/null || { echo "$tool is missing" >&2; exit 2; }; done
repo=$(git remote get-url origin | sed -E 's#^(git@|ssh://git@|https://([^@/]*@)?)github\.com[:/]##; s#\.git$##')

if [ -z "$run_id" ]; then
  index=$(mktemp)
  trap 'rm -f "$index"' EXIT
  cp "$(git rev-parse --git-path index)" "$index"
  snapshot() { GIT_INDEX_FILE=$index git "$@"; }
  snapshot add -u
  snapshot add .maestro
  request=$(jq -n --arg device "$device" --argjson video "$video" '{device: $device, video: $video, flows: $ARGS.positional}' --args ${flows[@]+"${flows[@]}"} | git hash-object -w --stdin)
  snapshot update-index --add --cacheinfo "100644,$request,.maestro/.request.json"
  untracked=$(snapshot ls-files --others --exclude-standard)
  if [ -n "$untracked" ]; then
    echo "NOT part of the test (untracked, use 'git add' to include them):" >&2
    echo "$untracked" | sed 's/^/  /' >&2
  fi
  tree=$(snapshot write-tree)
  # Everything below becomes public: stop if it looks sensitive.
  scripts/ios-sim/check-public.sh "$tree" || exit 3
  # no parent: local commits and their history are not published
  commit=$(git commit-tree "$tree" -m "ios-sim snapshot $(date -u +%FT%TZ) $RANDOM")
  git push --quiet --force origin "$commit:refs/heads/sim/run"

  for _ in $(seq 1 30); do
    run_id=$(gh api "repos/$repo/actions/runs?head_sha=$commit" --jq '[.workflow_runs[] | select(.name == "ios-simulator")][0].id // empty' 2> /dev/null || true)
    [ -n "$run_id" ] && break
    sleep 4
  done
  [ -n "$run_id" ] || { echo "GitHub did not start a run for $commit" >&2; exit 1; }
fi

echo "Run $run_id: https://github.com/$repo/actions/runs/$run_id"
if [ "$wait_for_run" -eq 0 ]; then
  echo "Results later: scripts/ios-sim.sh --fetch $run_id"
  exit 0
fi

last=''
while :; do
  state=$(gh api "repos/$repo/actions/runs/$run_id" --jq '.status + " " + (.conclusion // "")' 2> /dev/null || echo unknown)
  case "$state" in completed*) break ;; esac
  step=$(gh api "repos/$repo/actions/runs/$run_id/jobs" --jq '[.jobs[].steps[]? | select(.status == "in_progress") | .name][0] // empty' 2> /dev/null || true)
  if [ "$step" != "$last" ] && [ -n "$step" ]; then echo "$(date +%T) $step"; last=$step; fi
  sleep 15
done
conclusion=${state#completed }

target=.ios-sim/$run_id
rm -rf "$target"
mkdir -p "$target"
gh run download "$run_id" -R "$repo" -n ios-sim -D "$target" || echo "No results to download" >&2
echo "Result: $conclusion"
[ -f "$target/maestro.log" ] && tail -n 40 "$target/maestro.log"
echo "Files in $PWD/$target:"
find "$target" -type f -not -path '*/maestro/*' | sort | sed 's/^/  /'
if [ "$conclusion" != success ]; then
  [ -f "$target/maestro.log" ] || gh run view "$run_id" -R "$repo" --log-failed 2> /dev/null | tail -n 60
  exit 1
fi
