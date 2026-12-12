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
if bash scripts/run-android-upgrade-emulator.sh 34 --check-tools; then
  echo "Unexpected success with missing SDK tool"
  exit 1
fi
echo "SDK discovery regression test passed"
