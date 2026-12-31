#!/usr/bin/env bash
# Worker deployment inspection and rollback helper.
# Default mode is read-only: list deployments and check /health.
# A real rollback only runs when --rollback <version-id> is passed explicitly.
# Network access is disabled unless ALERTLARK_ALLOW_NETWORK=1 is set.
set -euo pipefail

WORKER_URL="${ALERTLARK_URL:-https://alertlark.relvidra.workers.dev}"
CONFIG="${ALERTLARK_WRANGLER_CONFIG:-wrangler.toml}"
PAYGATE_URL="${ALERTLARK_PAYGATE_URL:-https://alertlark-paygate.relvidra.workers.dev}"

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

Health check environment:
  ALERTLARK_HEALTH_ATTEMPTS   Attempts before giving up (default 20).
  ALERTLARK_HEALTH_INTERVAL   Seconds between attempts (default 5).
  A 503 with db=ok (Cron heartbeat missing or stale) is treated as an
  expected deployment transition and retried until the first Cron tick.

A real rollback is an operational decision: this script never rolls back unless
--rollback <id> is supplied, and never rolls back in the default inspection mode.

This script uses the network (Cloudflare API and /health). Set
ALERTLARK_ALLOW_NETWORK=1 explicitly to allow it to run.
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

# When targeting the PayGate proxy, default the health URL to the proxy host
# instead of the principal Worker (avoids false positives / 404s).
if [[ "$CONFIG" == *paygate* ]] && [[ "$WORKER_URL" == "https://alertlark.relvidra.workers.dev" ]]; then
  WORKER_URL="$PAYGATE_URL"
fi

if [[ "${ALERTLARK_ALLOW_NETWORK:-0}" != "1" ]]; then
  echo "Network access is disabled. Set ALERTLARK_ALLOW_NETWORK=1 to run this online operational script." >&2
  exit 2
fi

export DO_NOT_TRACK=1
export WRANGLER_SEND_METRICS=false

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER_BIN="$REPO_ROOT/node_modules/.bin/wrangler"
if [[ ! -x "$WRANGLER_BIN" ]]; then
  echo "wrangler not found at $WRANGLER_BIN; run npm ci once." >&2
  exit 1
fi

check_health() {
  local url="${WORKER_URL%/}/health"
  local attempts="${ALERTLARK_HEALTH_ATTEMPTS:-20}"
  local interval="${ALERTLARK_HEALTH_INTERVAL:-5}"
  if ! [[ "$attempts" =~ ^[1-9][0-9]*$ ]]; then
    echo "ALERTLARK_HEALTH_ATTEMPTS must be a positive integer." >&2
    return 2
  fi
  if ! [[ "$interval" =~ ^[0-9]+$ ]]; then
    echo "ALERTLARK_HEALTH_INTERVAL must be a non-negative integer." >&2
    return 2
  fi
  echo "Health check: $url (up to $attempts attempts, ${interval}s apart)"
  local attempt=1
  local response status body
  while [[ "$attempt" -le "$attempts" ]]; do
    if response="$(curl -sS --max-time 10 -w '\n%{http_code}' "$url" 2>&1)"; then
      status="${response##*$'\n'}"
      body="${response%$'\n'*}"
    else
      status="000"
      body="$response"
    fi
    if [[ "$status" == "200" ]]; then
      echo "$body"
      echo
      return 0
    fi
    if [[ "$status" == "503" ]] &&
      grep -Eq '"db"[[:space:]]*:[[:space:]]*"ok"' <<<"$body"; then
      echo "Attempt $attempt/$attempts: HTTP 503 with stale or missing Cron heartbeat (expected during the first-tick transition); waiting ${interval}s..." >&2
    else
      echo "Attempt $attempt/$attempts: HTTP $status: $body" >&2
    fi
    if [[ "$attempt" -lt "$attempts" ]]; then
      sleep "$interval"
    fi
    attempt=$((attempt + 1))
  done
  echo "Health check failed after $attempts attempt(s)." >&2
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
  "$WRANGLER_BIN" deployments list --config "$CONFIG"
  if [[ "$ASSUME_YES" -ne 1 ]]; then
    read -r -p "Roll back to version $ROLLBACK_ID? [y/N] " answer
    if [[ ! "$answer" =~ ^[Yy]$ ]]; then
      echo "Rollback cancelled."
      exit 0
    fi
  fi
  echo "Rolling back Worker to version $ROLLBACK_ID..."
  "$WRANGLER_BIN" rollback "$ROLLBACK_ID" --message "$MESSAGE" --yes --config "$CONFIG"
  check_health
  exit 0
fi

echo "Worker deployments (read-only inspection):"
if ! "$WRANGLER_BIN" deployments list --config "$CONFIG"; then
  echo "Could not list deployments (check Cloudflare credentials)." >&2
  exit 1
fi
echo
check_health
echo "Inspection complete. Nothing was changed."
echo "To roll back, run: scripts/worker-rollback.sh --rollback <version-id>"
