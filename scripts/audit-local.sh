#!/usr/bin/env bash
set -u
cd "$(dirname "$0")/.." || exit 1
export PATH="$HOME/.local/bin:$HOME/.local/go/bin:$PATH"

run() {
  echo "=== $1 ==="
  shift
  "$@"
  local status=$?
  echo "exit=$status"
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
run semgrep semgrep --config .semgrep.yml --error .
run tests npm test
run dryrun-main npx wrangler deploy --dry-run
run dryrun-paygate npx wrangler deploy --dry-run --config paygate-worker/wrangler.toml

echo "=== audit:local done ==="
