# Closed group E2EE pilot — device verification prerequisite

This is a **draft prerequisite**, not an enabled group feature. It is stacked on the group attachment test branch, and does not modify UI, Firestore, Supabase, the public APK, or pilot configuration. Legacy group messages/attachments remain unchanged and must not be described as end-to-end encrypted.

## What the engine requires

- All participants compare the group-specific safety code through an independently authenticated channel, then explicitly verify the exact device identities (both identity public keys). Verification is stored separately for the local account, device and group. No automatic trust or plaintext fallback in the group E2EE path.
- A caller must explicitly provide the verified group code with every group encryption. Re-query directory membership and identity keys, reject changes/new devices and rotate the Megolm session for each send; use only locally trusted devices. The final to-device dispatch rejects recipients outside the approved set.
- Decrypt only from identities verified for this group, not just globally trusted devices. Ciphertext and encrypted attachment metadata are authenticated. Existing direct-chat policy remains unchanged.
- The stored verification record is not a secret or protection against a compromised local client. Device keys and codes are not a substitute for an independently authenticated comparison by humans.

## Reproduction

Run the unit and direct-message regressions on Node 24:
```sh
node --test tests/encrypted-media-group-pilot.test.mjs tests/encrypted-media-text-latency.test.mjs tests/e2ee-operation-queue.test.mjs
```

Run the opt-in integration with the existing KLK Matrix SDK WASM (19.1.0), including its generated native entry and WASM dependencies. Use an absolute path to its node.mjs (or prepare the existing repository vendor directory):
```sh
KLK_CRYPTO_NODE_ENTRY=/absolute/path/to/matrix-sdk-crypto-wasm/node.mjs node --test tests/group-e2ee-wasm.integration.mjs
```
The integration uses the real Matrix crypto engine, ephemeral local stores and three simulated accounts sharing an in-memory relay. It does not read any production data or invoke actual Firebase/Supabase. It checks actual AES-GCM attachment bytes and encrypted metadata, device approval, tamper rejection and blocking a newly registered device. The existing unit tests also cover rejection of rogue SDK recipients and scope-specific approval.

## Still required before activation

- Integrate a separate closed-pilot group UI with explicit out-of-band comparison by every member; do not silently accept a displayed code. Enforce existing pilot policy (allowlisted, fixed membership, maximum five participants, disabled by default) with no fallback to legacy plaintext.
- Complete the group encrypted event and attachment upload/download flow; respect existing media authorization, retry, offline behavior and recovery requirements. Ensure pending inbox traffic and cross-room failures cannot affect unrelated chats. Do not enable production or mark legacy history as encrypted.
- Run end-to-end tests using 3+ real test accounts/devices and the authorized pilot backend, including revocation and device replacement, concurrent sends, membership rejection, loss of network, revoked access and no plaintext in any storage/log/cache/preview. Review the security design and failure handling before enabling any pilot. Do not alter official APK/release until separately authorized.
