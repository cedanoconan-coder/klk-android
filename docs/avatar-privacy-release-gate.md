# Avatar privacy release gate

Do not enable the privacy control or advertise complete photo privacy before these checks pass.

## Findings
- Firebase emulator: 62 tests passed, including avatar policy modes, exclusions, blocked members and anonymous access.
- Supabase Chat-media bucket is private. Existing authenticated SELECT policy nevertheless permits direct reads for the bucket, independently of the Firebase avatar policy.
- The current media function uses signed URLs. Previously issued links and downloaded copies cannot be revoked by changing the avatar preference.

## Candidate storage restriction (review and test before applying)
The following restrictive policy is additive and targets avatar objects only. It is not applied by this document. Confirm clients use the Firebase-authenticated media endpoint and verify Storage service-role signed downloads continue working before deployment.

```sql
create policy klk_avatar_server_read_only
on storage.objects
as restrictive
for select
to anon, authenticated
using (
  bucket_id <> 'Chat-media'
  or split_part(name, '/', 1) <> 'avatars'
);
```

Check direct SELECT and download denial under both roles, authorized signed URL success through media, and unchanged non-avatar downloads. Check all avatar URL sources, including legacy public/external URLs and older clients; do not claim external legacy images are protected. No destructive changes to files or user accounts.

## Coordinated rollout
1. Confirm Android PR build and Firestore emulator tests; inspect privacy policy access and media function TypeScript.
2. Apply and verify Storage restriction after compatibility checks. Deploy tested Firestore rules using the protected production workflow. Verify live rules before deploying media.
3. Deploy media with existing Firebase token verification and existing secret configuration. Verify actual authorized and denied downloads with two controlled test accounts, all four privacy modes, both block directions, and expired URLs.
4. Confirm the server capability and client UI; test response/reaction delivery with E2EE, story expiration, scroll retention, and Android 14/15 signed upgrades. Keep stable client available until gates pass.

The code in PR #581 is not a production deployment. The new policy is not active yet.
