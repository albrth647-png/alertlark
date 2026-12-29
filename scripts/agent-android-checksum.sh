#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <path-to-apk>" >&2
  exit 2
fi

apk="$1"
if [ ! -f "$apk" ]; then
  echo "error: APK not found: $apk" >&2
  exit 1
fi

if command -v sha256sum >/dev/null 2>&1; then
  sha256sum "$apk"
elif command -v shasum >/dev/null 2>&1; then
  shasum -a 256 "$apk"
else
  echo "error: sha256sum or shasum is required" >&2
  exit 1
fi
