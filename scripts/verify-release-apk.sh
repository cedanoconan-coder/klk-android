#!/usr/bin/env bash
set -euo pipefail
apk=android/app/build/outputs/apk/release/app-release.apk
test -s "$apk"
build_tools="$(find "${ANDROID_HOME:?}/build-tools" -name apksigner -type f | sort -V | tail -1)"
test -n "$build_tools"
cert="$(mktemp)"
trap 'rm -f "$cert"' EXIT
keytool -exportcert -keystore android/klk-release.jks -storepass:env KLK_STORE_PASSWORD -alias "$KLK_KEY_ALIAS" -file "$cert"
expected="$(sha256sum "$cert" | cut -d' ' -f1)"
report="$("$build_tools" verify --verbose --print-certs "$apk")"
printf '%s\n' "$report"
actual="$(printf '%s\n' "$report" | sed -n 's/^Signer #1 certificate SHA-256 digest: //p' | tr '[:upper:]' '[:lower:]')"
test "$actual" = "$expected"
badging="$("$(dirname "$build_tools")/aapt" dump badging "$apk")"
printf '%s\n' "$badging" | head -n 12 || true
printf '%s\n' "$badging" | grep -q "^package: name='com.klk.familia' "
python3 - "$apk" <<'PY'
import json,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None, "APK ZIP integrity failed"
    plugins=json.loads(z.read('assets/capacitor.plugins.json'))
    assert any(p.get('classpath')=='com.klk.familia.KlkNfcDemoPlugin' for p in plugins)
    assert any(b'Lcom/klk/familia/KlkNfcDemoPlugin;' in z.read(n) for n in z.namelist() if n.endswith('.dex'))
PY
sha256sum "$apk"
echo "APK verified against persistent signing certificate."
