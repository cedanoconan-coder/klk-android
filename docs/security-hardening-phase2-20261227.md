# KLK Familia — validación de seguridad, fase 2 (2026-12-27)

Candidate only; no production deployment or release. Based on the phase 1 hardening tree.

## Dependencies and build integrity

- Root npm audit: 27 findings (1 critical, 11 high, 15 moderate) before; 7 moderate, 0 high, 0 critical after. Exact lockfile committed. Firebase CLI 16.0.1, Firebase test SDK 13.5.1, rules-unit-testing 6.0.0; targeted Capacitor CLI tar 8.2.2 override. Capacitor remains within major 7. Functions: compatible Admin 14.7.0 / Functions 7.4.1, audit 0 (was 8 moderate); E2EE prototype audit 0.
- Android build workflows require npm audit high threshold and reproducible npm ci; Node 24 for tooling, Java 21 for Android and Java 25 for Firebase emulators. Functions retains its declared Node 22 runtime; its entrypoint was smoke-tested under Node 24 only.
- Seven moderate advisories remain in transitive Firebase CLI tooling (archiver/exegesis/glob/minimatch); npm suggests a breaking downgrade and it was not forced. npm audit does not cover external browser SDKs, Gradle/native dependencies or Deno imports.

## Access and request controls

- Storage rules retain owner-only writes with authenticated reads for profile media, disallow active/non-raster types and retain the existing size restriction. Supabase ticket endpoint rejects declared active web media types; opaque encrypted payloads remain permitted. This checks declared media type, not file contents or antivirus signatures.
- New migration and optional distributed upload ticket budget, 120 requests per 60 seconds per verified UID across instances, with an atomic database operation and service-role-only access. SQL has not been applied remotely; `KLK_DISTRIBUTED_UPLOAD_BUDGET` remains opt-in and must be validated in staging after migration. Existing local request guard remains. Distributed enforcement returns 503 on budget failure, 429 when exceeded.
- Read-only production metadata check: Chat-media is private, with a 50 MiB bucket limit and no bucket-level MIME allowlist. Security Advisor returned five informational RLS-without-policy findings on E2EE tables, no warning/error in the returned report. This is not a penetration test or proof of authorization; do not open policies without validating server-only access design. Reference: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy

## Tests

- 80/80 local Firebase Auth, Firestore and Storage emulator tests passed with disposable demo-klk, Java 25.
- 17 focused security/gallery tests passed. Broad non-emulator suite: 371/375, with four baseline failures (three experimental beard tests and Chromium unavailable for sticker integration); these are not claimed fixed.
- Local PostgreSQL via PGlite: 125 concurrent requests tested; limit, isolation, expiry, pruning and unauthorised role denials passed. E2EE and group UI focused suites passed.
- Capacitor add/sync smoke in isolated dummy-web project passed; identifier com.klk.familia unchanged. This is not an APK build, physical installation, signing or full application performance test.

## Release blockers

Do not publish, deploy or change signing keys, identifiers, session state, encryption formats or user data. Confirm App Check compatibility and staged enforcement, account recovery/revocation and admin MFA, live access rules relative to staging, actual E2EE across devices and encrypted backup restore, offline sessions, message/thumbnail latency, Android native/Gradle dependency review, production-target Node 22 Functions smoke and full browser regression. Verify APK signing certificate against existing official APK, package/version and update-in-place on test phones; build once only after outstanding gates are passed. No claim of malware immunity or complete commercial readiness.
