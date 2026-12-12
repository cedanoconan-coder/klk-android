#!/usr/bin/env bash
set -euo pipefail
old="${KLK_BASELINE_APK:?APK anterior no disponible}"
new=android/app/build/outputs/apk/release/app-release.apk
package=com.klk.familia
echo "Android API: $(adb shell getprop ro.build.version.sdk)"
# Resolve launcher activities as the active Android user, without MATCH_DEFAULT_ONLY.
# Launcher filters need not declare CATEGORY_DEFAULT, so a package-only am start
# can fail even when installation succeeded. API 34 can report that failure with
# a zero shell exit status; require positive evidence of a completed launch.
user="$(adb shell am get-current-user | tr -d '\r')"
[[ "$user" =~ ^[0-9]+$ ]] || { echo "::error::Cannot determine active Android user: $user"; exit 1; }
launch_app() {
  local stage="$1" resolved component="" output attempt
  for ((attempt=1; attempt<=30; attempt++)); do
    resolved="$(adb shell cmd package resolve-activity --brief --user "$user" -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -p "$package" 2>&1 | tr -d '\r' || true)"
    component="$(printf '%s\n' "$resolved" | awk -v prefix="$package/" 'index($0,prefix)==1 && NF==1 { print; exit }')"
    if [[ "$component" == "$package/"?* ]]; then break; fi
    sleep 2
  done
  if [[ "$component" != "$package/"?* ]]; then
    printf '%s\n' "$resolved"
    echo "::error::$stage: no launcher activity resolved for $package (user $user)"
    adb shell dumpsys package "$package" || true
    return 1
  fi
  echo "$stage: resolved launcher $component"
  if ! output="$(adb shell am start -W --user "$user" -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n "$component" 2>&1)"; then
    printf '%s\n' "$output"
    echo "::error::$stage: Android failed to start $component"
    return 1
  fi
  output="$(printf '%s\n' "$output" | tr -d '\r')"
  printf '%s\n' "$output"
  if ! grep -Eq '^Status: ok[[:space:]]*
# Clean installation of old release, then upgrade without uninstall or data clear.
adb install "$old"
before="$(adb shell dumpsys package "$package" | tr -d '\r')"
first_before="$(sed -n 's/^[[:space:]]*firstInstallTime=//p' <<< "$before" | head -1)"
version_before="$(sed -nE 's/^[[:space:]]*versionCode=([0-9]+).*/\1/p' <<< "$before" | head -1)"
test -n "$first_before"
[[ "$version_before" =~ ^[0-9]+$ ]]
launch_app "APK anterior"
adb install -r "$new"
after="$(adb shell dumpsys package "$package" | tr -d '\r')"
first_after="$(sed -n 's/^[[:space:]]*firstInstallTime=//p' <<< "$after" | head -1)"
version_after="$(sed -nE 's/^[[:space:]]*versionCode=([0-9]+).*/\1/p' <<< "$after" | head -1)"
[[ "$first_before" = "$first_after" && "$version_after" =~ ^[0-9]+$ ]]
(( version_after > version_before ))
adb shell pm path "$package"
launch_app "APK actualizada"
echo "Actualización aceptada: $version_before -> $version_after; firstInstallTime conservado."
 <<< "$output" || grep -Eiq '(^|[[:space:]])(error:|exception|unable to resolve|activity not started)' <<< "$output"; then
    echo "::error::$stage: launch did not report success for $component"
    return 1
  fi
  echo "$stage: launcher opened successfully"
}

# Clean installation of old release, then upgrade without uninstall or data clear.
adb install "$old"
before="$(adb shell dumpsys package "$package" | tr -d '\r')"
first_before="$(sed -n 's/^[[:space:]]*firstInstallTime=//p' <<< "$before" | head -1)"
version_before="$(sed -nE 's/^[[:space:]]*versionCode=([0-9]+).*/\1/p' <<< "$before" | head -1)"
test -n "$first_before"
[[ "$version_before" =~ ^[0-9]+$ ]]
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$package"
adb install -r "$new"
after="$(adb shell dumpsys package "$package" | tr -d '\r')"
first_after="$(sed -n 's/^[[:space:]]*firstInstallTime=//p' <<< "$after" | head -1)"
version_after="$(sed -nE 's/^[[:space:]]*versionCode=([0-9]+).*/\1/p' <<< "$after" | head -1)"
[[ "$first_before" = "$first_after" && "$version_after" =~ ^[0-9]+$ ]]
(( version_after > version_before ))
adb shell pm path "$package"
adb shell am start -W -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$package"
echo "Actualización aceptada: $version_before -> $version_after; firstInstallTime conservado."
