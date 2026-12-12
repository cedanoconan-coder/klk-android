#!/usr/bin/env bash
# Retry only transient repository transport failures, never compilation or signing errors.
set -euo pipefail
case "${1:-}" in assembleDebug|assembleRelease) ;; *) echo "Unsupported Gradle task" >&2; exit 2;; esac
log="$(mktemp)"
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  set +e
  ./gradlew "$1" --no-daemon 2>&1 | tee "$log"
  codes=("${PIPESTATUS[@]}")
  set -e
  if (( codes[1] != 0 )); then exit "${codes[1]}"; fi
  if (( codes[0] == 0 )); then exit 0; fi
  if (( attempt == 3 )) || ! grep -Eiq 'Received status code (429|502|503|504)|Too Many Requests|Read timed out|Connection reset' "$log"; then
    exit "${codes[0]}"
  fi
  # Retry only dependency downloads; never disguise a source, signing or test error.
  if ! grep -Eiq 'Could not (resolve|GET|HEAD|get resource|download)|Could not resolve all (files|artifacts)' "$log"; then
    exit "${codes[0]}"
  fi
  echo "::warning::Transient dependency download failure (attempt $attempt); retrying."
  sleep "$((attempt * 30))"
done
