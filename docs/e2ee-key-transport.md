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

`e2ee-key-transport.js` exporta `createE2EEKeyTransport`. La app expone `window.klkGetE2EEKeyTransport()` después de iniciar sesión. El wrapper usa solo la URL y la clave publicable de Supabase, solicita un ID token Firebase nuevo para cada operación y limita los sobres cifrados.

Las acciones del relay son primitivas de transporte; aún falta un adaptador que traduzca la cola `OlmMachine.outgoingRequests()` y sus respuestas al formato del relay, procese la bandeja con `receiveSyncChanges` y llame `markRequestAsSent`. El relay no reemplaza ese adaptador ni el cifrado Megolm de los mensajes de grupo.

## Despliegue requerido

El código de este PR no modifica el proyecto alojado. Para habilitar el transporte en Supabase se deben aplicar `supabase/migrations/20261206_e2ee_key_transport.sql`, desplegar la función y configurar `FIREBASE_PROJECT_ID` y `SUPABASE_SERVICE_ROLE_KEY` en el runtime de Edge Functions. La función requiere `verify_jwt = false` porque valida directamente el JWT Firebase; no se debe eliminar esa validación ni enviar el service role al cliente.

## Límites

- El servidor valida la forma de los documentos firmados, pero no comprueba matemáticamente sus firmas ni establece la confianza de identidad: el motor criptográfico del cliente debe verificar ambas antes de usar claves.
- Este relay no cifra los mensajes directos/grupales guardados en Firestore ni los adjuntos en Supabase Storage.
- La app expone el cliente de transporte autenticado para web y APK, pero todavía no lo llama desde los chats; además, la función/migración no están desplegadas.
- E2EE permanece apagado hasta integrar la máquina de cifrado, el transporte de solicitudes y respuestas, el cifrado de archivos y todos los flujos en web/APK.
