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

## Version 2 attachment pilot integration (follow-up)

This branch also introduces a newly provisioned **version 2 group**, independent of version 1's text-only pilot. Neither legacy nor version 1 groups are migrated. The client cannot create version 2 groups. To test in an isolated backend, an authorized administrator must provision a fixed 2–5-member group with `encryptionVersion: 2`, the independent private allowlist configuration `securityConfig/groupE2EEAttachmentsV2` (leave `securityConfig/groupE2EE` disabled), and the group's `pilotAccess/ready` marker. Do **not** configure these in production yet.

Each member explicitly compares the group code independently and consents on their one active test device. The marker read requires matching consent from every member, active allowlist and current membership; the message write also checks the sender's device and prevents a same-batch consent revocation. The marker is never client-writable. Ciphertext uses a separate fixed `group-e2ee/<group>/<sender>/<message>.bin` namespace. The only visible metadata in the message document is the encrypted envelope, participant/device identifiers, timestamp and opaque storage path; the file size is observable from storage. Neutral uploads are non-overwriting; downloads require an authorized, published encrypted message and a live marker. The media endpoint never accepts a caller-supplied storage path. The UI opens/decrypts on explicit request, only with local approval, and never previews legacy/plaintext data in a versioned group. No pilot pushes, group calling, offline queue, or migration are enabled. Revocation and disabled readiness block new access; already read/downloaded content cannot be recalled.

Local Node tests cover the legacy group UI, media endpoint, direct chat regressions, and isolated pilot controller. A Firestore emulator suite is provided to check all five consents, disabled configuration, cross-account access, metadata leakage, path mismatch, same-batch revocation and client provisioning denial. It must pass with Java 25/Firebase CLI in CI; the local environment only has Java 21. Until the emulator, RLS/private storage, actual relay, independent cryptographic review, physical Android tests and cleanup of abandoned ciphertext uploads have passed, **do not deploy or activate this pilot**.
