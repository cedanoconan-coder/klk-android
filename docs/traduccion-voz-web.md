# Traducción de voz en tiempo real para KLK Familia

## Proveedor y arquitectura

La primera fase usa OpenAI Realtime Translation, modelo `gpt-realtime-translate`. El endpoint dedicado produce audio traducido y deltas de transcripción mientras sigue llegando el audio. Para esta compilación se muestran subtítulos; el audio traducido queda sin reproducir hasta la siguiente fase.

En una llamada individual, cada dispositivo puede crear una sesión WebRTC aparte para traducir la pista remota a su idioma. La llamada normal sigue usando su conexión WebRTC existente y el audio original sigue sonando. Una sesión se crea únicamente cuando el usuario pulsa “Iniciar subtítulos”.

## Privacidad y consentimiento

- Cada participante debe aceptar de forma explícita; si cualquiera retira el consentimiento, la sesión se cierra.
- Antes de llamar a OpenAI, Firebase verifica que la llamada esté activa y que ambos documentos de consentimiento indiquen `accepted`.
- Firebase entrega al navegador un secreto de cliente de vida corta (10 minutos); la clave principal de OpenAI permanece en Firebase Secret Manager.
- El audio de la llamada se procesa por OpenAI para producir traducción. No se guardan grabaciones ni transcripciones en KLK; el texto de los subtítulos vive solo durante la llamada en el dispositivo.
- La ruta de traducción es externa al transporte de la llamada. No debe describirse como cifrado de extremo a extremo.
- La función no solicita credenciales ni crea una cuenta o clave de OpenAI.

## Idiomas iniciales

- Español: `es`
- Inglés: `en`
- Francés: `fr`

OpenAI indica 13 idiomas de salida y más de 70 idiomas de entrada para el modelo. Confirmar calidad con audio real, especialmente acento dominicano, nombres, cifras y cambios de idioma.

## Seguridad y costos

- Configurar el secreto de Firebase: `firebase functions:secrets:set OPENAI_API_KEY`.
- Desplegar Functions y reglas de Firestore mediante Firebase CLI.
- El precio oficial consultado para `gpt-realtime-translate` es US$0.034 por minuto de audio. Una sesión está activa solo cuando el usuario la inicia y ambos consienten; las dos direcciones de traducción suman dos sesiones/minuto.
- No cargar una clave del proveedor en HTML, JavaScript, APK, parámetros de URL ni logs.

## Estado de esta rama

- Incluye consentimiento bilateral, elección de idioma, subtítulos en llamadas individuales y cierre de sesión al terminar la llamada o retirar el consentimiento.
- No incluye aún traducción de mensajes de voz, audio doblado, llamadas grupales ni despliegue de la función/secretos.
- La web de KLK es estática; el paquete de prueba se genera mediante GitHub Actions. La integración real requiere desplegar la función y configurar `OPENAI_API_KEY` en Firebase.
- No se ha consumido la API ni se ha configurado una clave.

## Prueba antes del lanzamiento

Usar dos dispositivos y probar llamadas en español dominicano, inglés y francés en ambas direcciones; ruido y voz rápida; permisos; auriculares/Bluetooth; desconexión/reconexión; que el audio original continúe; que no salga audio sin consentimiento; y que revocar detenga la transmisión inmediatamente. Medir demora y costo real.

## Referencias oficiales

- [OpenAI Realtime Translation](https://developers.openai.com/api/docs/guides/realtime-translation)
- [Modelo GPT-Realtime-Translate](https://developers.openai.com/api/docs/models/gpt-realtime-translate)
- [Credenciales temporales de traducción](https://developers.openai.com/api/reference/resources/realtime/subresources/translations/subresources/client_secrets/methods/create)
- [Precios de la API](https://platform.openai.com/pricing/)
