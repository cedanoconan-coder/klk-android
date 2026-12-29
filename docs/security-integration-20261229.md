# KLK Familia — integración de seguridad 29/12/2026
Working candidate only. Do not publish or deploy.

Base: latest official main c8277c9a018c1064f8dc54f98fcf89cc28be9786 plus the latest private candidate ab3d236a25359969cb250ac093953110c168bc53 (open PR 808, successful APK jobs but not an official release). Merged all three audited security phases without textual conflicts. The latest candidate retains automatic caching, message history/last message, call/profile thumbnails, state gestures, offline sends and contact continuity. The package configuration, Firebase configuration, Firestore rules, native call code, status cache and durable sends are unchanged relative to that private candidate.

The explicit shared-folder export also uses the existing trusted attachment URL and risky-file policies; risky attachments must use individual download with its explicit warning. Normal media export remains unchanged. Versioned web shell bumped so this candidate can invalidate stale client code when eventually deployed.

Validation:
- 380/384 general local tests; same four baseline failures (three removed experimental beard effects tests and a real Chromium integration test with no functioning Chromium binary). This run preceded the shell cache-name-only increment, which was checked separately.
- 56/56 focused tests for calls, status navigation/cache, gallery, attachments and security; 19/19 focused web shell/storage tests after bump.
- 80/80 Auth/Firestore/Storage emulated tests against demo-klk; candidate rules identical to the validated merged rules.
- npm audit exact locked trees: root 0 critical/high, 7 moderate; Functions and E2EE prototype 0. Native SDK/Gradle actual dependency graph not covered; SDK discovery, Gradle configuration and retry unit tests passed.
- No APK generated: no Android SDK or existing signing material available locally, no staging validation of the new server controls (App Check, MFA, live revocation, distributed limits), and no end-to-end physical phone test. Do not activate production flags or migrations. No production changes, key/session/data changes or public release. Before a single private signed build, resolve/confirm remaining test gates and validate current branch/certificate/version update-in-place with the official baseline.
