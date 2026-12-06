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

## Estado mientras exista la restricción

La migración y el código de la función están listos en el repositorio. Supabase rechazó la restauración del proyecto mientras la organización permanezca bajo restricción. No se desplegó nada ni se cambió el plan. Cuando el proyecto vuelva a estar activo, seguir este runbook desde el paso 1; no repetir una migración ya aplicada.
