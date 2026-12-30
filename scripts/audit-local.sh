#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.local/bin:$HOME/.local/go/bin:$PATH"

failures=0

run() {
  echo "=== $1 ==="
  shift
  "$@"
  local status=$?
  echo "exit=$status"
  if [ "$status" -ne 0 ]; then
    failures=$((failures + 1))
  fi
  return "$status"
}

finish() {
  if [ "$failures" -gt 0 ]; then
    echo "=== audit:local done: $failures control(s) failed ==="
    return 1
  fi
  echo "=== audit:local done ==="
  return 0
}

run lint npm run lint
run format npm run format:check
run typecheck npm run typecheck
run knip ./node_modules/.bin/knip --config knip.json
run depcruise ./node_modules/.bin/depcruise src --config .dependency-cruiser.cjs
run madge "$HOME/.local/share/alertlark-tools/node_modules/.bin/madge" --circular src
run gitleaks gitleaks detect --source . --config .gitleaks.toml --no-git
run actionlint actionlint
run shellcheck shellcheck scripts/*.sh
run semgrep semgrep --config .semgrep.yml --metrics=off --disable-version-check --error .
run tests npm test
run dryrun-main env DO_NOT_TRACK=1 WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler deploy --dry-run
run dryrun-paygate env DO_NOT_TRACK=1 WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler deploy --dry-run --config paygate-worker/wrangler.toml

finish
