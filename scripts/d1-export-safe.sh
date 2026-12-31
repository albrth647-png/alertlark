#!/usr/bin/env bash
# Safe remote D1 export for CI: never prints signed download URLs.
set -euo pipefail
umask 077

usage() {
  cat <<'EOF'
Usage: scripts/d1-export-safe.sh <output.sql>

Exports the remote D1 database to <output.sql> with umask 077.
The Wrangler output is captured; if it contains a URL or signed link the
command fails and the output is not printed. On failure, URLs are redacted.
EOF
}

OUTPUT="${1:-}"
if [[ "$OUTPUT" == "--help" || "$OUTPUT" == "-h" ]]; then
  usage
  exit 0
fi
if [[ $# -ne 1 || -z "$OUTPUT" ]]; then
  usage >&2
  exit 2
fi
if [[ "$OUTPUT" == --* ]]; then
  echo "Refusing flag '$OUTPUT'." >&2
  exit 2
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER_BIN="${ALERTLARK_WRANGLER_BIN:-$REPO_ROOT/node_modules/.bin/wrangler}"
DB_NAME="${ALERTLARK_D1_NAME:-alertlark-db}"

if [[ ! -x "$WRANGLER_BIN" ]]; then
  echo "wrangler not found at $WRANGLER_BIN; run npm ci once." >&2
  exit 1
fi

mkdir -p "$(dirname "$OUTPUT")"
umask 077

LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT

if ! "$WRANGLER_BIN" d1 export "$DB_NAME" --remote --output "$OUTPUT" >"$LOG" 2>&1; then
  sed -E 's#https?://[^[:space:]]+#<redacted-url>#g' "$LOG" >&2
  exit 1
fi

if grep -qE 'https?://|valid for one hour|X-Amz-Signature|X-Amz-Credential' "$LOG"; then
  echo "Export output contained a URL or signed link; output suppressed." >&2
  rm -f "$OUTPUT"
  exit 1
fi

if [[ ! -s "$OUTPUT" ]]; then
  echo "Export file is missing or empty: $OUTPUT" >&2
  exit 1
fi

chmod 600 "$OUTPUT" 2>/dev/null || true
echo "D1 export written to $OUTPUT ($(wc -c <"$OUTPUT" | tr -d ' ') bytes)."
