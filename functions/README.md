# KLK incoming-call notifications

Deploy after configuring Firebase billing, Cloud Functions, and service-account permissions:

```sh
cd functions && npm install && cd ..
firebase deploy --only functions:notifyIncomingCall --project klk-familia
```

The trigger sends a high-priority data push to registered FCM tokens when a new ringing call is created. Verify that the existing client stores valid FCM tokens at `users/{uid}/pushTokens/{deviceId}` with a `token` field. It does not force a native Android ringtone or bypass OS restrictions. Test web/PWA and Android APK separately. Never put server credentials in the client.


## Safety and account-deletion functions

Deploy the report intake and deletion-request queue with:

```sh
cd functions
npm install
cd ..
firebase deploy --only functions:submitAbuseReport,functions:requestAccountDeletion,functions:createInvitation --project klk-familia
```

All three callables require a signed-in Firebase user. Report submissions and invitation creation are each limited to five per account in a rolling 24-hour window. Reports are visible only to project administrators in Firestore Console; review them promptly and do not treat a report alone as proof. Invitation codes expire after seven days and remain single-use. Deletion requests require recent reauthentication and are queued for an administrator. **The callable does not erase data or close the Firebase account.** An administrator must follow the published retention/deletion procedure and record completion before this can be advertised as self-service deletion. Enable Firebase App Check before opening registration beyond a closed beta.


Deploy Functions before publishing the new client and Firestore rules. The current client creates invitations directly; once the new rules deny direct creation, older clients will no longer be able to issue codes. Then publish the Pages/PWA update, deploy the Android build, and publish the rules. Do not distribute until the callable and the invitation redemption flow are both verified.
