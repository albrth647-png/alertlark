#!/usr/bin/env bash
# Enforces private permissions on local D1 backups and applies optional retention.
# Default is a dry run; --apply deletes matching backups older than the retention window.
set -euo pipefail
umask 077

DIR="backups"
RETENTION_DAYS=30
APPLY=0

usage() {
  cat <<'EOF'
Usage: scripts/backup-hygiene.sh [--dir backups] [--retention-days 30] [--apply]

Always sets the backup directory to 0700 and *.sql files to 0600.
Without --apply, only prints the backups older than the retention window.
With --apply, securely removes those files, always keeping the newest backup.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dir)
      DIR="${2:-}"
      shift 2
      ;;
    --retention-days)
      RETENTION_DAYS="${2:-}"
      shift 2
      ;;
    --apply)
      APPLY=1
      shift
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

if [[ -z "$DIR" || ! -d "$DIR" ]]; then
  echo "Backup directory not found: $DIR" >&2
  exit 2
fi
if ! [[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || [[ "$RETENTION_DAYS" -lt 1 ]]; then
  echo "Invalid retention days: $RETENTION_DAYS" >&2
  exit 2
fi

chmod 700 "$DIR"
find "$DIR" -maxdepth 1 -type f -name '*.sql' -exec chmod 600 {} +

mapfile -t files < <(
  find "$DIR" -maxdepth 1 -type f -name '*.sql' -printf '%T@ %p\n' |
    sort -rn |
    cut -d' ' -f2-
)
if [[ ${#files[@]} -eq 0 ]]; then
  echo "No backups in $DIR."
  exit 0
fi

# Always keep the newest backup.
cutoff=$(( $(date +%s) - RETENTION_DAYS * 86400 ))
removed=0
would_remove=0
for file in "${files[@]:1}"; do
  mtime="$(stat -c %Y "$file")"
  if [[ "$mtime" -lt "$cutoff" ]]; then
    if [[ "$APPLY" -eq 1 ]]; then
      if command -v shred >/dev/null 2>&1; then
        shred -u "$file"
      else
        rm -f "$file"
      fi
      removed=$((removed + 1))
      echo "Removed: $file"
    else
      echo "Would remove: $file"
      would_remove=$((would_remove + 1))
    fi
  fi
done

if [[ "$APPLY" -eq 1 ]]; then
  echo "Retention applied: removed=$removed kept=$((${#files[@]} - removed))"
else
  echo "Dry run: would remove=$would_remove kept=${#files[@]} (use --apply to delete)."
fi
