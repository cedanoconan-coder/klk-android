#!/usr/bin/env bash
set -euo pipefail
old="${KLK_BASELINE_APK:?APK anterior no disponible}"
new=android/app/build/outputs/apk/release/app-release.apk
package=com.klk.familia
echo "Android API: $(adb shell getprop ro.build.version.sdk)"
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
