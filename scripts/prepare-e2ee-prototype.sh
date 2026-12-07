#!/usr/bin/env bash
set -euo pipefail

PACKAGE_DIR="e2ee-prototype"
PACKAGE_NAME="@matrix-org/matrix-sdk-crypto-wasm"
PACKAGE_VERSION="19.1.0"
SOURCE_DIR="$PACKAGE_DIR/node_modules/$PACKAGE_NAME"
VENDOR_DIR="$PACKAGE_DIR/matrix-sdk-crypto-wasm"

npm --prefix "$PACKAGE_DIR" install \
  --no-save --no-package-lock --ignore-scripts --no-audit --no-fund

test -s "$SOURCE_DIR/package.json"
test -s "$SOURCE_DIR/index.mjs"
test -s "$SOURCE_DIR/pkg/matrix_sdk_crypto_wasm_bg.js"
test -s "$SOURCE_DIR/pkg/matrix_sdk_crypto_wasm_bg.wasm"

rm -rf "$VENDOR_DIR"
mkdir -p "$VENDOR_DIR"
cp -R "$SOURCE_DIR/." "$VENDOR_DIR/"
# Keep browser runtime assets at the Pages root: nested prototype paths are not served reliably.
sed \
  -e 's#"\./pkg/matrix_sdk_crypto_wasm_bg\.js"#"./e2ee-crypto-wasm-bindings.js"#g' \
  -e 's#"\./pkg/matrix_sdk_crypto_wasm_bg\.wasm"#"./e2ee-crypto-wasm-bg.wasm"#g' \
  "$VENDOR_DIR/index.mjs" > e2ee-crypto-wasm-index.js
cp "$VENDOR_DIR/pkg/matrix_sdk_crypto_wasm_bg.js" e2ee-crypto-wasm-bindings.js
cp "$VENDOR_DIR/pkg/matrix_sdk_crypto_wasm_bg.wasm" e2ee-crypto-wasm-bg.wasm
rm -rf "$PACKAGE_DIR/node_modules"

printf 'Preparado %s@%s para el prototipo aislado.\n' "$PACKAGE_NAME" "$PACKAGE_VERSION"
