#!/usr/bin/env bash
set -euo pipefail
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/sdk/cmdline-tools/19.0/bin" "$tmp/sdk/platform-tools"
for tool in "$tmp/sdk/cmdline-tools/19.0/bin/sdkmanager" "$tmp/sdk/cmdline-tools/19.0/bin/avdmanager" "$tmp/sdk/platform-tools/adb"; do
  printf '#!/bin/sh\nexit 0\n' > "$tool"
  chmod +x "$tool"
done
export ANDROID_HOME="$tmp/sdk"
export ANDROID_SDK_ROOT="$tmp/sdk"
bash scripts/run-android-upgrade-emulator.sh 34 --check-tools | grep -F "$tmp/sdk/cmdline-tools/19.0/bin/sdkmanager"
rm "$tmp/sdk/cmdline-tools/19.0/bin/avdmanager"
# Capture the deliberately failing check rather than emitting a false GitHub
# Actions error annotation. Verify the exact failure, not just any nonzero exit.
if failure_output="$(bash scripts/run-android-upgrade-emulator.sh 34 --check-tools 2>&1)"; then
  echo "Unexpected success with missing SDK tool"
  exit 1
else
  failure_status=$?
fi
if [[ "$failure_status" -ne 1 ]] || ! grep -Fq "No SDK command-line tools found under $tmp/sdk/cmdline-tools or $tmp/sdk/tools" <<< "$failure_output"; then
  printf '%s\n' "Unexpected SDK discovery failure (exit $failure_status):" "$failure_output" >&2
  exit 1
fi
echo "Missing SDK command-line tool correctly rejected (expected negative test)"
echo "SDK discovery regression test passed"
