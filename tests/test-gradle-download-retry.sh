#!/usr/bin/env bash
set -euo pipefail
script="$(cd "$(dirname "$0")/../scripts" && pwd)/gradle-download-retry.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
mkdir bin
cat > bin/sleep <<'SH'
#!/bin/bash
printf '%s\n' "$*" >> delays
SH
cat > gradlew <<'SH'
#!/bin/bash
printf '%s\n' "$*" >> calls
if [[ $(wc -l < calls) -gt 1 ]]; then exit 0; fi
case "$SCENARIO" in
  rate) echo 'Could not GET dependency. Received status code 429 from server: Too Many Requests';;
  stale) printf '%s\n' 'Could not resolve all files' 'Could not find org.jetbrains.kotlin:kotlin-stdlib-jdk8:1.9.20.' 'Could not find org.ow2.asm:asm:9.6.';;
  signing) echo 'Signing error: invalid keystore';;
esac
exit 1
SH
chmod +x gradlew bin/sleep
export PATH="$tmp/bin:$PATH"
export SCENARIO=rate
bash "$script" assembleRelease
[[ $(wc -l < calls) -eq 2 ]]
if grep -q -- '--refresh-dependencies' calls; then echo 'Rate limit triggered unnecessary refresh'; exit 1; fi
[[ $(cat delays) == 60 ]]
rm calls delays
export SCENARIO=stale
bash "$script" assembleDebug
[[ $(wc -l < calls) -eq 2 ]]
[[ $(tail -n 1 calls) == *--refresh-dependencies* ]]
rm calls delays
export SCENARIO=signing
if bash "$script" assembleRelease; then echo "Signing failure was incorrectly accepted"; exit 1; fi
[[ $(wc -l < calls) -eq 1 ]]
[[ ! -e delays ]]
echo "Gradle retry policy passed"
