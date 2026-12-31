#!/usr/bin/env bash
# Local-only D1 restore drill (PR-3E).
# Restores a backup export from backups/ into a throwaway local D1 state,
# compares table row counts and SHA-256 hashes of critical tables against the
# export loaded into an in-memory SQLite database, and prints timings.
# It never calls Cloudflare and never touches the production database.
set -euo pipefail

umask 077
export DO_NOT_TRACK=1
export WRANGLER_SEND_METRICS=false

DB_NAME="${ALERTLARK_D1_NAME:-alertlark-db}"
EXPORT="${1:-}"

usage() {
  cat <<'EOF'
Usage: scripts/d1-restore-drill.sh [path/to/export.sql]

Without an argument, the most recent backups/*.sql file is used.
The drill restores only into a temporary --local --persist-to directory.
It rejects --remote and any unknown flag.
EOF
}

if [[ "${EXPORT}" == "--help" || "${EXPORT}" == "-h" ]]; then
  usage
  exit 0
fi
if [[ "${EXPORT}" == --* ]]; then
  echo "Refusing flag '$EXPORT': this drill is local only." >&2
  usage >&2
  exit 2
fi
if [[ $# -gt 1 ]]; then
  usage >&2
  exit 2
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WRANGLER_BIN="$REPO_ROOT/node_modules/.bin/wrangler"
cd "$REPO_ROOT"
if [[ ! -x "$WRANGLER_BIN" ]]; then
  echo "wrangler not found at $WRANGLER_BIN; run npm ci once." >&2
  exit 1
fi

if [[ -z "$EXPORT" ]]; then
  EXPORT="$(find backups -maxdepth 1 -type f -name '*.sql' -printf '%T@ %p\n' 2>/dev/null | sort -rn | head -n 1 | cut -d' ' -f2- || true)"
fi
if [[ -z "$EXPORT" || ! -f "$EXPORT" ]]; then
  echo "No backup export found. Pass a file path or create one with:" >&2
  echo "  mkdir -p backups && ./node_modules/.bin/wrangler d1 export alertlark-db --remote --output backups/<name>.sql" >&2
  exit 2
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 is required to compute reference counts and hashes." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

START_MS="$(date +%s%3N)"
echo "D1 restore drill (local only, no production access)"
echo "  Export: $EXPORT"
echo "  Temp D1 state: $TMP_DIR"
echo "  Database name (local emulation): $DB_NAME"

python3 - "$EXPORT" "$TMP_DIR/reference.json" "$TMP_DIR/query.sql" <<'PY'
import hashlib
import json
import sqlite3
import sys

export_path, reference_path, query_path = sys.argv[1:4]
with open(export_path, "r", encoding="utf-8") as handle:
    export_sql = handle.read()

reference = sqlite3.connect(":memory:")
reference.executescript(export_sql)

tables = [
    row[0]
    for row in reference.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
    )
]

critical = {
    "users": "id, github_login, email, plan, plan_expires_at, updated_at",
    "monitors": "id, user_id, name, url, selector, webhook_url, last_hash, baseline_snapshot_id, active, health_status",
    "orders": "id, user_id, plan, amount_usd_cents, status, provider_order_id, tx_hash, paid_at, expires_at",
    "snapshots": "id, monitor_id, kind, content_hash, raw_content_hash, captured_at",
    "evidence_reports": "id, user_id, title, token_hash, expires_at, revoked_at",
    "waitlist": "id, email, created_at",
}

expected = {"counts": {}, "hashes": {}}
select_parts = []
for table in tables:
    escaped = table.replace('"', '""')
    expected["counts"][table] = reference.execute(f'SELECT COUNT(*) FROM "{escaped}"').fetchone()[0]
    select_parts.append(f'(SELECT COUNT(*) FROM "{escaped}") AS "count__{escaped}"')

for table, columns in critical.items():
    if table not in tables:
        continue
    escaped = table.replace('"', '""')
    query = f'SELECT json_group_array(json_array({columns})) FROM (SELECT {columns} FROM "{escaped}" ORDER BY id)'
    value = reference.execute(query).fetchone()[0]
    if value is None:
        value = "[]"
    expected["hashes"][table] = hashlib.sha256(value.encode("utf-8")).hexdigest()
    select_parts.append(f'({query}) AS "hash__{escaped}"')

with open(reference_path, "w", encoding="utf-8") as handle:
    json.dump(expected, handle, sort_keys=True)
with open(query_path, "w", encoding="utf-8") as handle:
    handle.write("SELECT " + ", ".join(select_parts))
PY

RESTORE_START_MS="$(date +%s%3N)"
if ! "$WRANGLER_BIN" d1 execute "$DB_NAME" --local --persist-to "$TMP_DIR" --file "$EXPORT" \
  >"$TMP_DIR/restore.log" 2>&1; then
  echo "Restore failed:" >&2
  cat "$TMP_DIR/restore.log" >&2
  exit 1
fi
RESTORE_MS=$(( $(date +%s%3N) - RESTORE_START_MS ))
echo "  Restore time: ${RESTORE_MS} ms"

SQL="$(cat "$TMP_DIR/query.sql")"
if ! "$WRANGLER_BIN" d1 execute "$DB_NAME" --local --persist-to "$TMP_DIR" --json --command "$SQL" \
  >"$TMP_DIR/d1.json" 2>"$TMP_DIR/d1.err"; then
  echo "Verification query failed:" >&2
  cat "$TMP_DIR/d1.err" >&2
  cat "$TMP_DIR/d1.json" >&2
  exit 1
fi

python3 - "$TMP_DIR/reference.json" "$TMP_DIR/d1.json" <<'PY'
import hashlib
import json
import sys

reference = json.load(open(sys.argv[1], "r", encoding="utf-8"))
d1_output = json.load(open(sys.argv[2], "r", encoding="utf-8"))
row = d1_output[0]["results"][0]

failures = 0
print("Table counts:")
for table in sorted(reference["counts"]):
    expected = reference["counts"][table]
    value = row.get(f"count__{table}")
    actual = int(value) if value is not None else -1
    ok = expected == actual
    failures += 0 if ok else 1
    print(f"  {'OK      ' if ok else 'MISMATCH'} {table}: export={expected} restored={actual}")

print("Critical row hashes (SHA-256):")
for table in sorted(reference["hashes"]):
    value = row.get(f"hash__{table}")
    if value is None:
        failures += 1
        print(f"  MISMATCH {table}: missing from restored database")
        continue
    actual_hash = hashlib.sha256((value or "[]").encode("utf-8")).hexdigest()
    expected_hash = reference["hashes"][table]
    ok = actual_hash == expected_hash
    failures += 0 if ok else 1
    print(f"  {'OK      ' if ok else 'MISMATCH'} {table}: {actual_hash[:16]}...")

if failures > 0:
    print(f"RESULT: FAIL ({failures} mismatch(es))")
    sys.exit(1)
print(
    f"RESULT: OK ({len(reference['counts'])} tables and {len(reference['hashes'])} critical hashes match)"
)
PY

TOTAL_MS=$(( $(date +%s%3N) - START_MS ))
echo "Total drill time: ${TOTAL_MS} ms (restore ${RESTORE_MS} ms)"
echo "No production database was contacted (--local only)."
