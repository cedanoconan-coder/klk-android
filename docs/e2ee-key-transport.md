# Transporte de claves E2EE

Este cambio prepara un relay privado de claves y sobres cifrados para web y APK. Usa la autenticación de Firebase existente y guarda el material público/cifrado en tablas privadas de Supabase. El relay no contiene ni recibe claves privadas.

## Operaciones disponibles

La función `supabase/functions/e2ee-key-transport` implementa:

- Registrar y consultar identidades públicas firmadas por dispositivo, solo para participantes del mismo chat/grupo.
- Publicar lotes de claves Olm firmadas de un solo uso (máximo 500 pendientes por dispositivo) y una clave alternativa.
- Limitar solicitudes de reclamación por usuario y comprobar que tanto el dispositivo solicitante como el destinatario estén activos.
- Reclamar una clave de un solo uso de forma atómica; si se agotan, devolver la clave alternativa e indicar que fue usada.
- Enviar, consultar y confirmar sobres `m.room.encrypted` cifrados para dispositivos miembros del mismo chat/grupo.
- Revocar un dispositivo; se eliminan sus claves pendientes y su bandeja.
- Expirar sobres no confirmados a los 30 días y retirar sobres confirmados tras 30 días.

La función verifica el token Firebase y consulta Firestore usando el mismo token del usuario para comprobar pertenencia a la conversación/grupo. Al recibir sobres vuelve a comprobar esa pertenencia y elimina los mensajes en cola que ya no correspondan a un chat/grupo accesible. No acepta eventos de bandeja en texto claro. Las tablas tienen RLS habilitado, carecen de políticas para clientes directos y solo la función con service role puede leerlas o escribirlas.

## Cliente web/APK

`e2ee-key-transport.js` exporta `createE2EEKeyTransport`; `e2ee-crypto-engine.js` abre el `OlmMachine` de Matrix Rust Crypto y adapta operaciones `KeysUpload`, `KeysQuery`, `KeysClaim` y `ToDevice` al relay. La app expone `window.klkGetE2EEKeyTransport()` y `window.klkCreateE2EECryptoEngine()` después de iniciar sesión. El motor exige una clave local de almacén de 12 o más caracteres, nunca derivada de la contraseña/token de Firebase ni enviada al servidor.

El adaptador puede publicar claves iniciales, consultar dispositivos actuales, reclamar claves, procesar la bandeja de sobres Olm con `receiveSyncChangesMsc4186`, preparar sesiones de sala Megolm y cifrar/descifrar un objeto de contenido. Antes de distribuir una clave de sala exige que todos los dispositivos activos estén verificados, y vuelve a comprobar que la lista local de participantes coincide exactamente con la del chat/grupo en Firestore. Si el motor produce una operación no implementada, se detiene sin marcarla como enviada.

Los chats directos web/APK ya llaman al motor para texto, stickers, ubicaciones y adjuntos. Antes de cifrar, el usuario desbloquea el almacén, compara un código de seguridad y acepta el conjunto de dispositivos; ambos participantes deben aceptar el mismo código. Si cambia el conjunto, el chat se bloquea hasta verificar de nuevo. La interfaz también permite retirar el consentimiento; esto bloquea el chat cifrado y nunca lo degrada a texto claro.

## Estado del despliegue (7 de diciembre de 2026)

La migración `20261206_e2ee_key_transport.sql` está aplicada en el proyecto `nrnqzzhhvjramxkahkqs`. La Edge Function `e2ee-key-transport` está activa en versión 1 con `verify_jwt=false`; el handler verifica por sí mismo el JWT de Firebase y usa los secretos de Supabase disponibles en el entorno del servidor. `FIREBASE_PROJECT_ID` coincide con `klk-familia`. Las tablas E2EE tienen RLS habilitado y no conceden lectura a `anon` ni a `authenticated`; solo el rol de servicio puede leerlas.

El transporte aún necesita una llamada autenticada con un token Firebase válido y una prueba con dos teléfonos. La aplicación sigue en el PR #488; la publicación de reglas de Firestore es un flujo manual separado y debe realizarse antes de activar clientes E2EE. No se ha hecho una publicación de la app.


## Límites

- La confianza del SDK es local a cada dispositivo. El código de seguridad lo comparan los usuarios por un canal independiente; el relay no puede garantizar que la comparación se hizo correctamente.
- La lista de cifrado actual cubre mensajes directos. Reenvíos y grupos cifrados siguen pendientes.
- Se puede descargar/importar una copia offline de claves de sala ya recibidas, cifrada con AES-256-GCM y PBKDF2-SHA-256 (600 000 iteraciones). No incluye la identidad privada del teléfono ni sustituye un backup automático de cuenta; el nuevo teléfono crea otra identidad y debe verificarse. Esta ruta necesita prueba real de exportación/restauración antes de considerarse recuperación garantizada.
- Retirar el consentimiento deja el chat bloqueado. No se permite volver a enviar en claro en esa conversación.
- La migración y el relay están desplegados. Las alertas informativas del asesor sobre tablas RLS sin políticas son intencionales: las tablas no aceptan acceso directo de clientes. Falta validar el flujo con un token Firebase real y dos teléfonos.
- E2EE sigue apagado para usuarios hasta publicar las reglas de Firestore, desplegar el cliente web/APK y completar la verificación en dos teléfonos. Grupos cifrados y reenvíos siguen pendientes.
