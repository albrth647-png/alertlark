#!/usr/bin/env bash
# Worker deployment inspection and rollback helper.
# Default mode is read-only: list deployments and check /health.
# A real rollback only runs when --rollback <version-id> is passed explicitly.
set -euo pipefail

WORKER_URL="${ALERTLARK_URL:-https://alertlark.relvidra.workers.dev}"
CONFIG="${ALERTLARK_WRANGLER_CONFIG:-wrangler.toml}"

usage() {
  cat <<'EOF'
Usage: scripts/worker-rollback.sh [options]

Default: list recent deployments and check /health (read-only, no changes).

Options:
  --health              Only check /health.
  --rollback <id>       Roll back the Worker to the given version id.
                        Requires explicit --yes to skip the prompt.
  --message <text>      Rollback reason passed to wrangler (with --rollback).
  --yes, -y             Do not ask for confirmation before a rollback.
  --url <url>           Base URL for /health (default https://alertlark.relvidra.workers.dev).
  --config <path>       Wrangler config (default wrangler.toml; use paygate-worker/wrangler.toml for the proxy).
  -h, --help            Show this help.

A real rollback is an operational decision: this script never rolls back unless
--rollback <id> is supplied, and never rolls back in the default inspection mode.
EOF
}

MODE="inspect"
ROLLBACK_ID=""
MESSAGE="rollback"
ASSUME_YES=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --health)
      MODE="health"
      shift
      ;;
    --rollback)
      MODE="rollback"
      ROLLBACK_ID="${2:-}"
      shift 2
      ;;
    --message)
      MESSAGE="${2:-}"
      shift 2
      ;;
    --yes | -y)
      ASSUME_YES=1
      shift
      ;;
    --url)
      WORKER_URL="${2:-}"
      shift 2
      ;;
    --config)
      CONFIG="${2:-}"
      shift 2
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

check_health() {
  local url="${WORKER_URL%/}/health"
  echo "Health check: $url"
  local attempt
  for attempt in 1 2 3 4 5; do
    if curl -fsS --max-time 10 "$url"; then
      echo
      return 0
    fi
    sleep 3
  done
  echo
  echo "Health check failed after 5 attempts." >&2
  return 1
}

if [[ "$MODE" == "health" ]]; then
  check_health
  exit 0
fi

if [[ "$MODE" == "rollback" ]]; then
  if [[ -z "$ROLLBACK_ID" ]]; then
    echo "--rollback requires a version id." >&2
    usage >&2
    exit 2
  fi
  echo "Listing deployments before rollback:"
  npx wrangler deployments list --config "$CONFIG"
  if [[ "$ASSUME_YES" -ne 1 ]]; then
    read -r -p "Roll back to version $ROLLBACK_ID? [y/N] " answer
    if [[ ! "$answer" =~ ^[Yy]$ ]]; then
      echo "Rollback cancelled."
      exit 0
    fi
  fi
  echo "Rolling back Worker to version $ROLLBACK_ID..."
  npx wrangler rollback "$ROLLBACK_ID" --message "$MESSAGE" --yes --config "$CONFIG"
  check_health
  exit 0
fi

echo "Worker deployments (read-only inspection):"
if ! npx wrangler deployments list --config "$CONFIG"; then
  echo "Could not list deployments (check Cloudflare credentials)." >&2
  exit 1
fi
echo
check_health
echo "Inspection complete. Nothing was changed."
echo "To roll back, run: scripts/worker-rollback.sh --rollback <version-id>"
