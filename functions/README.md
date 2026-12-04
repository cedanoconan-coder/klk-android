# KLK Firebase Functions

Deploy after configuring Firebase billing, Cloud Functions, and service-account permissions:

```sh
cd functions && npm install && cd ..
firebase deploy --only functions:notifyIncomingCall --project klk-familia
```

The trigger sends a high-priority data push to registered FCM tokens when a new ringing call is created. Verify that the existing client stores valid FCM tokens at `users/{uid}/pushTokens/{deviceId}` with a `token` field. It does not force a native Android ringtone or bypass OS restrictions. Test web/PWA and Android APK separately. Never put server credentials in the client.

Call captions are processed locally by the Android app with Sherpa-ONNX and ML Kit. This feature does not require an OpenAI key or a translation callable in Firebase. Voice synthesis is not part of this phase.
