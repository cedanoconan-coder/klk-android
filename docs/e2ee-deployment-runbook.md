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

## Segunda fase: exigir cifrado en nuevas escrituras directas (13 de diciembre de 2026)

El cliente actual cifra automáticamente los mensajes directos compatibles. La comparación manual del código autentica al contacto y sigue siendo opcional. La regla anterior admite escrituras en claro de clientes antiguos si no hay consentimiento previo. Este cambio prepara un interruptor de servidor, sin activarlo.

- Ruta administrativa de Firestore: `securityConfig/dmE2EE`, campo booleano `enforced`. Documento ausente o campo falso: comportamiento anterior. Verdadero: solo se admiten nuevos sobres E2EE válidos en chats individuales. El acceso al historial existente no cambia. Los clientes no pueden consultar ni modificar el interruptor.
- Antes de activar: CI verde; confirmar reglas activas, versión oficial instalada, envío y recepción real entre cuentas con Android y web, adjuntos, ubicación, stickers, reenvío, reconexión, modo temporal y recuperación. Verificar que el backend media desplegado rechaza cargas directas en claro. No activar mientras existan clientes incompatibles sin una ruta de actualización.
- Activación administrativa explícita tras aprobación de las pruebas; observar rechazos de escritura y entregas. En una emergencia, restaurar el valor falso solo con autorización y advertencia de que se vuelve a permitir el protocolo legado en chats sin consentimiento. No borrar ni rotar claves o documentos para aplicar este cambio.
- Los grupos, estados y llamadas no quedan cubiertos por este interruptor. El cifrado de grupos requiere su propio diseño, reglas y pruebas; no anunciar cobertura global.
