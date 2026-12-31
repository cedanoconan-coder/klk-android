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
actual="$(printf '%s\n' "$report" | sed -nE 's/^(Signer #[0-9]+|V[0-9]+(\.[0-9]+)? Signer( #[0-9]+)?):? certificate SHA-256 digest: ([[:xdigit:]]{64})$/\4/p' | tr '[:upper:]' '[:lower:]' | sort -u)"
if [ "$actual" != "$expected" ]; then
  echo "::error::APK certificate missing or does not match the permanent certificate"
  exit 1
fi
echo "APK signing certificate matches permanent certificate."
badging="$("$(dirname "$build_tools")/aapt" dump badging "$apk")"
printf '%s\n' "$badging" | head -n 12 || true
printf '%s\n' "$badging" | grep -q "^package: name='com.klk.familia' "
if grep -q '^application-debuggable' <<< "$badging"; then
  echo "::error::A debuggable APK must never be accepted as a release"
  exit 1
fi
python3 - "$apk" <<'PY'
import json,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    assert z.testzip() is None, "APK ZIP integrity failed"
    plugins=json.loads(z.read('assets/capacitor.plugins.json'))
    assert not any(p.get('classpath')=='com.klk.familia.KlkNfcDemoPlugin' for p in plugins), 'Experimental NFC plugin must not be registered'
    assert not any(b'Lcom/klk/familia/KlkNfcDemoPlugin;' in z.read(n) for n in z.namelist() if n.endswith('.dex')), 'Experimental NFC code must not be packaged'
PY
sha256sum "$apk"
echo "APK verified against persistent signing certificate."
