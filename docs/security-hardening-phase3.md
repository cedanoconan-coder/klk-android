# KLK Familia — phase 3: account protection
Candidate on the isolated security branch; no production change.

- Firebase callables for account deletion, account administration, listing and phone contacts now verify the live ID token with Admin SDK revocation checking. The identity must match callable authentication; destructive actions also require an authentication time within five minutes. Network errors fail closed. Normal messaging and offline session startup are unchanged.
- Optional callable App Check enforcement and administrator MFA enforcement are disabled by default. Enable only in staging with working Android/web attestation and an enrolled test administrator; verify recovery and factor enrollment before any production decision. MFA must be enabled consistently on the Firebase and media servers.
- Supabase destructive account-media operations additionally check the existing Firebase identity against Identity Toolkit (same project, explicit FIREBASE_WEB_API_KEY required). Missing configuration, missing revocation watermark or upstream failures deny deletion safely. The protected primary administrator cannot delete their own account media through the endpoint. Real staging REST response and account deletion lifecycle are release gates.
- Local targeted security and gallery tests: 20/20; backup/recovery: 54/54. Firebase Functions entrypoint imported under Node 24. Node 22 target execution was not confirmed; tests simulate revoked/disabled accounts and Identity Toolkit responses, not a live project. No real user was revoked, deleted or modified.
- Prior phase's 80 emulator tests and dependency audit remain historical results; rerun after integration with current main. Existing security branch predates recent official client changes, so reconcile with the latest main in a separate candidate before building.
- Remaining gates: staging App Check and MFA, actual revocation including non-sensitive edge APIs/Firestore, distributed quotas, native Gradle dependency review, web browser/physical-device tests including offline media and message latency, certificate and update-in-place verification. No official publish, deployment, release key change or APK build.

References:
- https://firebase.google.com/docs/auth/admin/manage-sessions
- https://firebase.google.com/docs/app-check/cloud-functions
- https://docs.cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/lookup
