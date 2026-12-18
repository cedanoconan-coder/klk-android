# KLK Firebase Functions

Deploy after configuring Firebase billing, Cloud Functions, and service-account permissions:

```sh
cd functions && npm install && cd ..
firebase deploy --only functions:notifyIncomingCall --project klk-familia
```

The trigger sends a high-priority data push to registered FCM tokens when a new ringing call is created. Verify that the existing client stores valid FCM tokens at `users/{uid}/pushTokens/{deviceId}` with a `token` field. It does not force a native Android ringtone or bypass OS restrictions. Test web/PWA and Android APK separately. Never put server credentials in the client.

Call captions are processed locally by the Android app with Sherpa-ONNX and ML Kit. This feature does not require an OpenAI key or a translation callable in Firebase. Voice synthesis is not part of this phase.

## Eliminación y administración de cuentas

La eliminación propia requiere que la persona vuelva a autenticarse con su contraseña de KLK y escriba `ELIMINAR` para confirmar. El backend exige una autenticación reciente (máximo cinco minutos) y protege la cuenta administradora principal. No se utiliza Resend, OTP por correo ni secretos de correo.

Las operaciones administrativas permiten suspender, reactivar o eliminar cuentas mediante funciones protegidas de Firebase. La eliminación borra los datos personales propiedad de la cuenta y sus medios propios, pero conserva conversaciones y archivos compartidos para los demás participantes. La limpieza de medios en Supabase valida el token de Firebase y vuelve a comprobar la identidad administradora para eliminaciones hechas desde el panel.

El despliegue de `deleteOwnKlkAccount`, `manageKlkAccount` y `listKlkAccounts` se realiza con el flujo manual `.github/workflows/deploy-klk-account-functions.yml`, después de verificar la configuración de Workload Identity Federation y permisos de Firebase en el entorno `firestore-production`.
