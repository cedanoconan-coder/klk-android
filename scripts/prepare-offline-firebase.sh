#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
download() {
  local url="$1" target="$2"
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 3 --connect-timeout 15 --max-time 120 "$url" -o "$target.tmp"
  test -s "$target.tmp"
  node --check < "$target.tmp"
  mv "$target.tmp" "$target"
}
# Match the existing client SDK versions; package instead of fetching on every app start.
for part in app auth firestore messaging; do
  download "https://www.gstatic.com/firebasejs/12.19.0/firebase-${part}-compat.js" "klk-vendor-firebase-${part}.js"
done
for part in app messaging; do
  download "https://www.gstatic.com/firebasejs/10.12.2/firebase-${part}-compat.js" "klk-vendor-sw-${part}.js"
done
download 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2' klk-vendor-supabase.js
download 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js' klk-vendor-qrcode.js
