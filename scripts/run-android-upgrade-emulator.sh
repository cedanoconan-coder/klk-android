#!/usr/bin/env bash
# Reuse the installed emulator; retry SDK package downloads, not APK test failures.
set -euo pipefail
api="${1:?Android API required}"
[[ "$api" == 34 || "$api" == 35 ]]
sdk="${ANDROID_HOME:?}"
image="system-images;android-$api;google_apis;x86_64"
avd="klk-upgrade-$api"
serial="emulator-5554"
log="${RUNNER_TEMP:-/tmp}/klk-emulator-$api.log"
export ANDROID_SERIAL="$serial"
retry_sdk() {
  local attempt
  for attempt in 1 2 3; do
    if sdkmanager --install "$@"; then return 0; fi
    if (( attempt < 3 )); then
      echo "::warning::SDK download failed; retry $attempt/3"
      sleep "$((attempt*20))"
    fi
  done
  return 1
}
if ! test -x "$sdk/emulator/emulator" || ! "$sdk/emulator/emulator" -version; then
  retry_sdk emulator
fi
"$sdk/emulator/emulator" -version
if ! test -s "$sdk/system-images/android-$api/google_apis/x86_64/system.img"; then
  retry_sdk "$image"
fi
test -s "$sdk/system-images/android-$api/google_apis/x86_64/system.img"
printf 'no\n' | avdmanager create avd --force --name "$avd" --package "$image"
adb start-server
pid=""
cleanup() {
  local code=$?
  trap - EXIT
  if [[ -n "$pid" ]]; then
    adb -s "$serial" emu kill >/dev/null 2>&1 || true
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  if (( code != 0 )); then tail -n 100 "$log" 2>/dev/null || true; fi
  avdmanager delete avd --name "$avd" >/dev/null 2>&1 || true
  exit "$code"
}
trap cleanup EXIT
"$sdk/emulator/emulator" -avd "$avd" -port 5554 -no-window -gpu swiftshader_indirect -no-snapshot -noaudio -no-boot-anim -cores 2 >"$log" 2>&1 &
pid=$!
deadline=$((SECONDS+600))
while :; do
  kill -0 "$pid" || { echo "::error::Emulator exited before boot"; exit 1; }
  boot="$(adb -s "$serial" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r' || true)"
  if [[ "$boot" == 1 ]] && adb -s "$serial" shell pm path android >/dev/null 2>&1; then break; fi
  (( SECONDS < deadline )) || { echo "::error::Emulator boot timed out"; exit 1; }
  sleep 5
done
actual="$(adb shell getprop ro.build.version.sdk | tr -d '\r')"
[[ "$actual" == "$api" ]] || { echo "::error::Unexpected Android API $actual"; exit 1; }
adb shell settings put global window_animation_scale 0
adb shell settings put global transition_animation_scale 0
adb shell settings put global animator_duration_scale 0
bash scripts/test-android-upgrade.sh
