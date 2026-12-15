#!/usr/bin/env bash
# Reuse the installed emulator; retry SDK package downloads, not APK test failures.
set -euo pipefail
api="${1:?Android API required}"
[[ "$api" == 34 || "$api" == 35 || "$api" == 36 ]] || { echo "::error::Unsupported Android API $api"; exit 1; }
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
[[ -n "$sdk" && -d "$sdk" ]] || { echo "::error::Android SDK root not found"; exit 1; }
export ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk"
# Hosted runners do not always expose command-line tools in PATH.
sdkmanager=""
for candidate in "$sdk/cmdline-tools/latest/bin/sdkmanager" "$sdk"/cmdline-tools/*/bin/sdkmanager "$sdk/tools/bin/sdkmanager"; do
  if [[ -x "$candidate" && -x "$(dirname "$candidate")/avdmanager" ]]; then sdkmanager="$candidate"; break; fi
done
if [[ -z "$sdkmanager" ]]; then
  echo "::error::No SDK command-line tools found under $sdk/cmdline-tools or $sdk/tools"
  exit 1
fi
avdmanager="$(dirname "$sdkmanager")/avdmanager"
[[ -x "$sdk/platform-tools/adb" ]] || { echo "::error::Android platform-tools/adb missing"; exit 1; }
export PATH="$(dirname "$sdkmanager"):$sdk/platform-tools:$sdk/emulator:$PATH"
echo "Android SDK root: $sdk"
echo "SDK manager: $sdkmanager"
echo "AVD manager: $avdmanager"
if [[ "${2:-}" == --check-tools ]]; then exit 0; fi
image="system-images;android-$api;google_apis;x86_64"
avd="klk-upgrade-$api"
serial="emulator-5554"
log="${RUNNER_TEMP:-/tmp}/klk-emulator-$api.log"
export ANDROID_SERIAL="$serial"
retry_sdk() {
  local attempt
  for attempt in 1 2 3; do
    if "$sdkmanager" --sdk_root="$sdk" --install "$@"; then return 0; fi
    if (( attempt < 3 )); then
      echo "::warning::SDK download failed; retry $attempt/3"
      sleep "$((attempt*20))"
    fi
  done
  return 1
}
if ! ldconfig -p | grep 'libpulse.so.0' >/dev/null; then
  echo "::error::Linux emulator dependency libpulse.so.0 missing; install libpulse0 before SDK setup."
  exit 1
fi
if ! test -x "$sdk/emulator/emulator"; then
  retry_sdk emulator
fi
# Do not redownload an installed emulator simply because host runtime libraries are missing.
if ! "$sdk/emulator/emulator" -version; then
  echo "::error::Android emulator runtime failed; inspecting host dependencies"
  qemu="$sdk/emulator/qemu/linux-x86_64/qemu-system-x86_64"
  if test -f "$qemu"; then
    LD_LIBRARY_PATH="$sdk/emulator/lib64:$sdk/emulator/lib64/qt/lib:${LD_LIBRARY_PATH:-}" ldd "$qemu" || true
  fi
  exit 1
fi
if ! test -s "$sdk/system-images/android-$api/google_apis/x86_64/system.img"; then
  retry_sdk "$image"
fi
test -s "$sdk/system-images/android-$api/google_apis/x86_64/system.img"
# Keep the emulator and avdmanager on the same isolated AVD registry.
avd_root="$(mktemp -d "${RUNNER_TEMP:-/tmp}/klk-avd-$api.XXXXXX")"
export ANDROID_SDK_HOME="$avd_root"
export ANDROID_USER_HOME="$avd_root/.android"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
avd_dir="$ANDROID_AVD_HOME/$avd.avd"
echo "AVD home: $ANDROID_AVD_HOME"
"$avdmanager" create avd --force --name "$avd" --package "$image" --path "$avd_dir" <<< 'no'
# avdmanager can return without producing a usable registry entry.
if [[ ! -s "$ANDROID_AVD_HOME/$avd.ini" || ! -s "$avd_dir/config.ini" ]]; then
  echo "::error::AVD creation did not produce $avd.ini and config.ini in $ANDROID_AVD_HOME"
  ls -la "$ANDROID_AVD_HOME" "$avd_dir" 2>/dev/null || true
  "$avdmanager" list avd || true
  exit 1
fi
avds="$("$sdk/emulator/emulator" -list-avds)"
printf '%s\n' "$avds"
if ! grep -Fxq "$avd" <<< "$avds"; then
  echo "::error::Emulator cannot resolve AVD $avd in $ANDROID_AVD_HOME"
  exit 1
fi
adb start-server
pid=""
cleanup() {
  local code=$? stop_deadline
  trap - EXIT
  set +e
  echo "Emulator cleanup: API $api; test exit status $code"
  if [[ -n "$pid" ]]; then
    # adb emu kill can block on the console even after a successful test.
    timeout -k 2s 8s adb -s "$serial" emu kill >/dev/null 2>&1 || true
    kill -TERM "$pid" 2>/dev/null || true
    stop_deadline=$((SECONDS+10))
    while kill -0 "$pid" 2>/dev/null && (( SECONDS < stop_deadline )); do sleep 1; done
    if kill -0 "$pid" 2>/dev/null; then
      echo "::warning::Emulator did not exit gracefully; forcing shutdown"
      kill -KILL "$pid" 2>/dev/null || true
      stop_deadline=$((SECONDS+5))
      while kill -0 "$pid" 2>/dev/null && (( SECONDS < stop_deadline )); do sleep 1; done
    fi
    if kill -0 "$pid" 2>/dev/null; then
      echo "::error::Emulator still running after bounded shutdown"
      (( code != 0 )) || code=1
    else
      wait "$pid" 2>/dev/null || true
    fi
  fi
  if (( code != 0 )); then tail -n 100 "$log" 2>/dev/null || true; fi
  if [[ -z "$pid" ]] || ! kill -0 "$pid" 2>/dev/null; then
    # The AVD registry is isolated in a temporary directory. Deleting it
    # cannot affect the SDK or the next emulator; avoid a blocking Java tool.
    if ! timeout -k 2s 15s rm -rf -- "$avd_root"; then
      echo "::warning::Unable to remove isolated AVD directory; runner will discard it"
    fi
  fi
  echo "Emulator cleanup complete: API $api; exit status $code"
  exit "$code"
}
trap cleanup EXIT
"$sdk/emulator/emulator" -avd "$avd" -port 5554 -no-window -gpu swiftshader_indirect -no-snapshot -noaudio -no-boot-anim -cores 2 >"$log" 2>&1 &
pid=$!
deadline=$((SECONDS+600))
while :; do
  kill -0 "$pid" 2>/dev/null || { echo "::error::Emulator exited before boot"; exit 1; }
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
