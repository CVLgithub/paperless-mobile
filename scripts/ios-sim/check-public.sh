#!/usr/bin/env bash
# Stops anything that looks sensitive before it reaches the public repository.
#
#   scripts/ios-sim/check-public.sh [<tree or commit>]     default: HEAD
#
# Finds typical patterns only, so it does not replace reading the diff. Prints
# file and line, never the value. Files already on origin/main are public and
# may keep their type, their text is checked anyway.
set -euo pipefail
cd "$(dirname "$0")/../.."
tree=${1:-HEAD}
found=0
report() { echo "SENSITIVE? $1" >&2; found=1; }

# 1. file names that should never be in the repository
while IFS= read -r file; do
  report "$file (file name)"
done < <(git ls-tree -r --name-only "$tree" |
  grep -iE '(^|/)(\.env(\..*)?|\.netrc|\.npmrc|id_(rsa|ed25519|ecdsa)|credentials[^/]*|secrets?\.[^/]*|google-services\.json|GoogleService-Info\.plist)$|\.(pem|p8|p12|pfx|key|jks|keystore|mobileprovision)$' |
  grep -viE '\.env\.example$' || true)

# 2. new documents, pictures and databases: may show real data, nobody can grep them
main=$(git rev-parse --verify --quiet 'origin/main^{tree}') || { echo "origin/main is missing, run git fetch" >&2; exit 1; }
while IFS= read -r file; do
  report "$file (new document, picture or database, ask the user first)"
done < <(git diff-tree -r --name-only --no-renames --diff-filter=AM "$main" "$tree" |
  grep -iE '\.(pdf|docx?|xlsx?|csv|tsv|zip|gz|tar|eml|ics|vcf|gpx|fit|heic|jpe?g|png|webp|gif|mp4|mov|sqlite3?|db|dump|sql|har|log)$' || true)

# 3. text: keys, tokens, assigned passwords, mail addresses
check_text() { # name, options, pattern, allowed
  local hits
  hits=$(git grep -nI $2 -e "$3" "$tree" -- . ':!package-lock.json' ':!*.generated.ts' ':!scripts/ios-sim/check-public.sh' | sed "s/^$tree://" |
    { if [ -n "$4" ]; then grep -viE "$4"; else cat; fi; } | cut -d: -f1,2 || true)
  while IFS= read -r hit; do
    if [ -n "$hit" ]; then report "$hit ($1)"; fi
  done <<< "$hits"
}
check_text 'private key' -E '-----BEGIN [A-Z ]*PRIVATE KEY' ''
check_text 'access token' -E '(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{20,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|AIza[A-Za-z0-9_-]{30,}|eyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,})' ''
check_text 'login token' -iE '(Token|Bearer) [A-Za-z0-9_.-]{24,}' ''
check_text 'password or key' -iE "(password|passwort|passwd|secret|token|api_?key)[\"']?[[:space:]]*[:=][[:space:]]*[\"'][A-Za-z0-9_/+.=-]{16,}[\"']" ''
check_text '40 digit hex token' -E "[\"'][0-9a-f]{40}[\"']" ''
check_text 'login in address' -E 'https?://[^/@ "]+:[^/@ "$]+@' ''
check_text 'mail address' -E '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.(com|de|net|org|eu|io|me|email)([^A-Za-z]|$)' 'git@github\.com|noreply|@example\.(com|org|net)'

if [ "$found" -ne 0 ]; then
  echo "Nothing was pushed. Remove the data, do not bypass this check." >&2
  exit 1
fi
