#!/usr/bin/env bash
set -euo pipefail
old="${1:?APK anterior requerida}"
new="${2:?APK nueva requerida}"
signer="$(find "${ANDROID_HOME:?}/build-tools" -name apksigner -type f | sort -V | tail -1)"
test -x "$signer"
tools="$(dirname "$signer")"
for apk in "$old" "$new"; do
  test -s "$apk"
  "$tools/zipalign" -c 4 "$apk"
  for api in 34 35; do
    "$signer" verify --min-sdk-version "$api" --max-sdk-version "$api" --verbose --print-certs "$apk"
  done
done
cert() {
  "$signer" verify --print-certs "$1" | sed -nE 's/^(Signer #[0-9]+|V[0-9]+(\.[0-9]+)? Signer( #[0-9]+)?):? certificate SHA-256 digest: ([[:xdigit:]]{64})$/\4/p' | tr '[:upper:]' '[:lower:]' | sort -u
}
old_cert="$(cert "$old")"
new_cert="$(cert "$new")"
[[ "$old_cert" =~ ^[0-9a-f]{64}$ && "$old_cert" = "$new_cert" ]]
package_info() { "$tools/aapt" dump badging "$1" | sed -n '/^package: /p'; }
old_info="$(package_info "$old")"
new_info="$(package_info "$new")"
[[ "$old_info" == "package: name='com.klk.familia' "* && "$new_info" == "package: name='com.klk.familia' "* ]]
version() { sed -nE "s/.* versionCode='([0-9]+)'.*/\1/p" <<< "$1"; }
old_version="$(version "$old_info")"
new_version="$(version "$new_info")"
[[ "$old_version" =~ ^[0-9]+$ && "$new_version" =~ ^[0-9]+$ ]]
(( new_version > old_version ))
echo "Firma y paquete coinciden. Actualización real: $old_version -> $new_version"
