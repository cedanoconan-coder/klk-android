# KLK Firebase Functions

Deploy after configuring Firebase billing, Cloud Functions, and service-account permissions:

```sh
cd functions && npm install && cd ..
firebase deploy --only functions:notifyIncomingCall --project klk-familia
```

The trigger sends a high-priority data push to registered FCM tokens when a new ringing call is created. Verify that the existing client stores valid FCM tokens at `users/{uid}/pushTokens/{deviceId}` with a `token` field. It does not force a native Android ringtone or bypass OS restrictions. Test web/PWA and Android APK separately. Never put server credentials in the client.

Call captions are processed locally by the Android app with Sherpa-ONNX and ML Kit. This feature does not require an OpenAI key or a translation callable in Firebase. Voice synthesis is not part of this phase.

## Verificación por correo al eliminar una cuenta

La eliminación propia exige contraseña reciente, un código de seis dígitos de un solo uso enviado al correo y la confirmación escrita. El código caduca en 10 minutos, se permiten hasta cinco intentos y se limita el envío a tres códigos por hora, con al menos un minuto entre solicitudes.

Antes del despliegue, configura en el proyecto Firebase `klk-familia` los secretos:

```sh
firebase functions:secrets:set KLK_RESEND_API_KEY --project klk-familia
firebase functions:secrets:set KLK_MAIL_FROM --project klk-familia
firebase functions:secrets:set KLK_OTP_HMAC_SECRET --project klk-familia
```

`KLK_RESEND_API_KEY` debe ser una clave válida de Resend, `KLK_MAIL_FROM` una dirección remitente de un dominio verificado y `KLK_OTP_HMAC_SECRET` un secreto aleatorio largo (32 bytes o más), generado localmente y nunca compartido ni guardado en GitHub (por ejemplo, una dirección del dominio oficial de KLK que ya esté verificado). No guardes estas credenciales en el repositorio ni en el cliente.

Después configura el proveedor de identidad de GitHub Actions para que pueda desplegar las funciones y ejecuta el flujo manual `.github/workflows/deploy-klk-account-functions.yml`. Sin ambos secretos y un remitente verificado, el envío no funcionará y la eliminación permanecerá bloqueada de forma segura.
