# Runbook de activación del transporte E2EE

Este runbook prepara el despliegue del relay cuando Supabase permita restaurar el proyecto. No contiene claves ni tokens.

## Proyecto y artefactos

- Proyecto: `Klk-familia`
- Ref: `nrnqzzhhvjramxkahkqs`
- Firebase project ID: `klk-familia`
- Migración: `supabase/migrations/20261206_e2ee_key_transport.sql`
- Edge Function: `supabase/functions/e2ee-key-transport/index.ts`
- Configuración: `supabase/config.toml` declara `verify_jwt = false` para esta función. El handler verifica el JWT de Firebase, su emisor y audiencia; no debe omitirse esa verificación.

## Orden de activación

1. Confirmar que Supabase reporta el proyecto como `ACTIVE_HEALTHY` y que la restricción de servicio ya fue levantada. Si sigue inactivo, detenerse. No actualizar el plan automáticamente.
2. Consultar el historial de migraciones y el esquema. Aplicar `20261206_e2ee_key_transport.sql` solo después de verificar que no está aplicado. La migración crea tablas privadas con RLS, quita permisos directos de los roles públicos y reserva las operaciones para la función.
3. Desplegar `e2ee-key-transport` con `verify_jwt=false`, incluyendo el entrypoint y dependencias declaradas. La función debe recibir `FIREBASE_PROJECT_ID=klk-familia` y el secreto `SUPABASE_SERVICE_ROLE_KEY` en el entorno de Edge Functions. Nunca poner este secreto en el cliente, en GitHub, ni en registros.
4. Verificar la versión activa de la función, ejecutar los asesores de seguridad de Supabase y confirmar que las tablas E2EE no tienen permisos ni políticas para `anon` o `authenticated`.
5. Publicar las reglas de Firestore de esta rama después de revisar el estado del PR y confirmar que sus pruebas automáticas pasan.
6. Probar en entorno controlado: petición sin token rechazada; token Firebase inválido rechazado; usuario no miembro rechazado; miembros pueden publicar/consultar claves; clave de un solo uso se reclama una sola vez; dispositivo revocado no puede reclamar/publicar; los eventos de la bandeja solo contienen ciphertext.
7. Probar web↔web, web↔APK y APK↔APK con dos teléfonos. Confirmar mensajes, adjuntos, restauración de backup, cambio/revocación de dispositivos y reconexión. No activar E2EE para todos ni publicar una APK de actualización antes de que estas pruebas terminen.

## Estado de activación (7 de diciembre de 2026)

Supabase ya reporta el proyecto como `ACTIVE_HEALTHY`; no se cambió el plan. Pasos 1–4 completados:

- Se aplicó la migración `e2ee_key_transport_20261206` (versión registrada `20261207163400`).
- La función `e2ee-key-transport` está activa en versión 1, con `verify_jwt=false`; el handler valida el token Firebase, y usa el proyecto `klk-familia`.
- Las cinco tablas E2EE tienen RLS. La consulta de privilegios confirmó que `anon` y `authenticated` no tienen acceso de lectura; solo `service_role`.
- Los asesores muestran avisos informativos de RLS sin políticas en esas tablas. Es intencional: el acceso se canaliza exclusivamente por la Edge Function.

Quedan los pasos 5–7: publicar las reglas Firestore mediante el flujo manual `firestore-deploy.yml`, obtener una llamada autenticada con token Firebase válido, y probar los flujos entre web y APK en dos teléfonos. E2EE todavía permanece apagado para usuarios hasta completar esas verificaciones. No desplegar clientes E2EE a producción antes de confirmarlas.
