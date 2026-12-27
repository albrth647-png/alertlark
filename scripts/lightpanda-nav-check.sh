#!/usr/bin/env bash
# Navigation smoke check with Lightpanda (real DOM/JS engine, no Chromium).
# Fetches the public pages (or authenticated dashboard pages with --cookie)
# and checks HTTP 200, navigation errors and a text marker on each page.
#
# Usage:
#   scripts/lightpanda-nav-check.sh [--url http://127.0.0.1:8787]
#   scripts/lightpanda-nav-check.sh --url http://127.0.0.1:8787 \
#     --authenticated --cookie /tmp/cookies.txt \
#     --extra "/app/monitors/mon_x|Monitor name" --extra "/r/token|Report title"
#   scripts/lightpanda-nav-check.sh --url https://alertlark.relvidra.workers.dev --allow-remote
set -euo pipefail

BASE_URL="${ALERTLARK_URL:-http://127.0.0.1:8787}"
COOKIE_FILE=""
AUTHENTICATED=0
ALLOW_REMOTE="${ALERTLARK_ALLOW_NETWORK:-0}"
EXTRAS=()

usage() {
  cat <<'EOF'
Usage: scripts/lightpanda-nav-check.sh [options]

Requires the Lightpanda binary in PATH (`lightpanda version`).

Options:
  --url <base-url>          Base URL to check (default ALERTLARK_URL or http://127.0.0.1:8787).
  --allow-remote            Allow a non-loopback URL (also ALERTLARK_ALLOW_NETWORK=1).
  --authenticated           Also check /app, /app/monitors/new, /app/reports,
                            /app/billing, /app/playbooks, /app/settings and the
                            admin dashboard. Requires --cookie with a session
                            (and admin) cookie file in Netscape or CDP JSON format.
  --cookie <path>           Cookie file passed to Lightpanda (--cookie).
  --extra "<path>|<text>"   Additional path and expected text marker (repeatable).
  --help                    Show this help.

Exit code is non-zero if any route returns a non-200 status, has a navigation
error or misses its expected text marker.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --url)
      BASE_URL="${2:-}"
      shift 2
      ;;
    --allow-remote)
      ALLOW_REMOTE=1
      shift
      ;;
    --authenticated)
      AUTHENTICATED=1
      shift
      ;;
    --cookie)
      COOKIE_FILE="${2:-}"
      shift 2
      ;;
    --extra)
      EXTRAS+=("${2:-}")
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

if ! command -v lightpanda >/dev/null 2>&1; then
  echo "lightpanda is not installed or not in PATH." >&2
  exit 2
fi
if [[ "$AUTHENTICATED" -eq 1 && -z "$COOKIE_FILE" ]]; then
  echo "--authenticated requires --cookie <path>." >&2
  exit 2
fi
if [[ -n "$COOKIE_FILE" && ! -f "$COOKIE_FILE" ]]; then
  echo "Cookie file not found: $COOKIE_FILE" >&2
  exit 2
fi
BASE_URL="${BASE_URL%/}"

if [[ "$ALLOW_REMOTE" != "1" ]]; then
  BASE_HOST="$(node -e 'try { console.log(new URL(process.argv[1]).hostname); } catch { process.exit(1); }' "$BASE_URL" 2>/dev/null || true)"
  case "$BASE_HOST" in
    127.0.0.1 | localhost | ::1 | "[::1]") ;;
    *)
      echo "Refusing non-loopback URL '$BASE_URL'. Use http://127.0.0.1:8787 or pass --allow-remote." >&2
      exit 2
      ;;
  esac
fi

ROUTES_FILE="$(mktemp)"
OUT_FILE="$(mktemp)"
ERR_FILE="$(mktemp)"
trap 'rm -f "$ROUTES_FILE" "$OUT_FILE" "$ERR_FILE"' EXIT

if [[ "$AUTHENTICATED" -eq 1 ]]; then
  cat >>"$ROUTES_FILE" <<'EOF'
/app|Welcome back.
/app/monitors/new|New monitor
/app/reports|Evidence Reports
/app/billing|Billing
/app/playbooks|Starter playbooks
/app/settings|Delete account
/admin|Orders and diagnostics
EOF
else
  cat >>"$ROUTES_FILE" <<'EOF'
/|Know before your client asks.
/sample-report|Sample Evidence Report
/terms|Terms of Service
/privacy|Privacy Policy
/refund-policy|Refund Policy
/admin|Admin sign in
/health|"db":"ok"
/assets/app.css|
/assets/app.js|
/favicon.svg|
EOF
fi

for extra in "${EXTRAS[@]:-}"; do
  [[ -z "$extra" ]] && continue
  if [[ "$extra" != *"|"* ]]; then
    echo "Invalid --extra value '$extra' (use '<path>|<marker>')." >&2
    exit 2
  fi
  printf '%s\n' "$extra" >>"$ROUTES_FILE"
done

URLS=()
while IFS='|' read -r route_path _marker; do
  [[ -z "$route_path" ]] && continue
  URLS+=("${BASE_URL}${route_path}")
done <"$ROUTES_FILE"

COOKIE_ARGS=()
if [[ -n "$COOKIE_FILE" ]]; then
  COOKIE_ARGS=(--cookie "$COOKIE_FILE")
fi

echo "Lightpanda navigation check: $(lightpanda version 2>/dev/null | head -n 1) (base $BASE_URL)"
echo "Mode: $([[ "$AUTHENTICATED" -eq 1 ]] && echo authenticated || echo public)"
lightpanda fetch --json --dump html --fail-on-http-error "${COOKIE_ARGS[@]}" "${URLS[@]}" \
  >"$OUT_FILE" 2>"$ERR_FILE" || true

node - "$ROUTES_FILE" "$OUT_FILE" "$BASE_URL" <<'NODE'
const fs = require('node:fs');
const [routesFile, outFile, baseUrl] = process.argv.slice(2);
const expected = fs.readFileSync(routesFile, 'utf8')
  .split('\n')
  .filter((line) => line.includes('|'))
  .map((line) => {
    const index = line.indexOf('|');
    return { path: line.slice(0, index), marker: line.slice(index + 1) };
  });
let payload;
try {
  payload = JSON.parse(fs.readFileSync(outFile, 'utf8'));
} catch {
  console.error('Lightpanda did not return JSON output.');
  process.exit(1);
}
const results = Array.isArray(payload.results) ? payload.results : [payload];
const byPath = new Map();
for (const result of results) {
  if (!result || !result.url) continue;
  let path = result.url;
  try {
    path = new URL(result.url).pathname;
  } catch {}
  byPath.set(path, result);
}
let failures = 0;
for (const route of expected) {
  const result = byPath.get(route.path);
  if (!result) {
    failures += 1;
    console.log(`FAIL ${route.path}: no result from Lightpanda`);
    continue;
  }
  const html = result.content || '';
  const statusOk = result.http_status === 200;
  const noError = !result.error;
  const markerOk = html.includes(route.marker);
  const ok = statusOk && noError && markerOk;
  if (!ok) failures += 1;
  const details = [
    statusOk ? '200' : `status=${result.http_status}`,
    noError ? 'nav=ok' : `nav_error=${result.error}`,
    markerOk ? 'marker=ok' : `missing_marker=${JSON.stringify(route.marker)}`,
    result.title ? `title=${JSON.stringify(result.title)}` : '',
  ].filter(Boolean);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${route.path} (${details.join(', ')})`);
}
console.log(`RESULT: ${failures === 0 ? 'OK' : 'FAIL'} (${expected.length - failures}/${expected.length} routes passed)`);
process.exit(failures === 0 ? 0 : 1);
NODE

if [[ -s "$ERR_FILE" ]]; then
  echo "Lightpanda stderr:" >&2
  head -n 20 "$ERR_FILE" >&2
fi
