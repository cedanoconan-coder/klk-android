#!/usr/bin/env bash
# Read-only scan: resolves dependencies in temporary directories, does not
# install packages or run lifecycle scripts in the working tree.
set -euo pipefail
cd "$(dirname "$0")/.."
temp="$(mktemp -d)"
trap 'rm -rf "$temp"' EXIT
status=0
for part in . functions e2ee-prototype; do
  label="${part//./root}"
  mkdir -p "$temp/$label"
  cp "$part/package.json" "$temp/$label/"
  if [[ -f "$part/package-lock.json" ]]; then cp "$part/package-lock.json" "$temp/$label/"; fi
  echo "=== Dependency audit: $part ==="
  if ! (cd "$temp/$label" && { test -f package-lock.json || npm install --package-lock-only --ignore-scripts --no-fund --no-audit; } && npm audit --audit-level=high --ignore-scripts); then
    status=1
  fi
done
exit "$status"
