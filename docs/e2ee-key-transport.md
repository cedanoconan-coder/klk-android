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

Estos métodos todavía no están conectados a los manejadores de chat; no cambian el formato de mensajes Firestore ni cifran/descifran mensajes mostrados por la aplicación. El cifrado de adjuntos no está implementado. La interfaz para verificación interactiva y administración de la clave local tampoco está terminada.

## Despliegue requerido

El código de este PR no modifica el proyecto alojado. Para habilitar el transporte en Supabase se deben aplicar `supabase/migrations/20261206_e2ee_key_transport.sql`, desplegar la función y configurar `FIREBASE_PROJECT_ID` y `SUPABASE_SERVICE_ROLE_KEY` en el runtime de Edge Functions. La función requiere `verify_jwt = false` porque valida directamente el JWT Firebase; no se debe eliminar esa validación ni enviar el service role al cliente.

## Límites

- El servidor valida la forma de los documentos firmados, pero no comprueba matemáticamente sus firmas ni establece la confianza de identidad. La integración de verificación y aprobación de cada dispositivo queda pendiente antes de compartir claves de sala.
- Este relay no cifra los mensajes directos/grupales guardados en Firestore ni los adjuntos en Supabase Storage.
- El módulo cliente de transporte y el adaptador Olm están preparados para web/APK, pero los chats todavía no los invocan; la función/migración tampoco están desplegadas.
- E2EE permanece apagado hasta completar verificación de identidades/dispositivos, sesiones Olm/Megolm de sala, escrituras y lecturas cifradas en las rutas reales, adjuntos cifrados, gestión segura de la clave local, soporte de operaciones criptográficas restantes y pruebas entre web y APK.
